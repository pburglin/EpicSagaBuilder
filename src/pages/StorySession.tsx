import { cloud } from '../lib/cloud';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Volume2,
  VolumeX,
  Users,
  X,
  Send,
  RotateCw,
  Award,
  ThumbsUp,
  ThumbsDown,
  CheckCircle2,
  Lock,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { FallbackImage } from '../components/FallbackImage';
import { api, ApiError, getSessionToken } from '../lib/api';
import { getStoryArtUrl } from '../lib/artwork';
import {
  createClientActionId,
  getPendingActions,
  removePendingAction,
  upsertPendingAction,
} from '../lib/pendingQueue';
import { isSpeechSupported, speakText, stopSpeaking } from '../lib/speech';
import { createStreamScroller, type StreamScroller } from '../lib/streamScroll';
import { useAuth } from '../contexts/AuthContext';
import type { Character, PendingActionRecord, Story, StoryMessage } from '../types';

const QUICK_INTENTS = [
  'Check the doorway for fresh marks before stepping in.',
  'Call softly into the dark to ask who is there.',
  'Step back into the shadow and listen closely.',
];

export default function StorySession() {
  const { id } = useParams<{ id: string }>();
  const { user, openAuthModal, updatePreferences, refreshUser } = useAuth();

  const [story, setStory] = useState<Story | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [messages, setMessages] = useState<StoryMessage[]>([]);
  const [pending, setPending] = useState<PendingActionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [privateLocked, setPrivateLocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [liveNarration, setLiveNarration] = useState<{ storyId: string; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<StreamScroller | null>(null);
  const activeInFlightIds = useRef<Set<string>>(new Set());
  const currentStoryIdRef = useRef<string | undefined>(id);
  const currentUserIdRef = useRef<string | undefined>(user?.id);
  currentStoryIdRef.current = id;
  currentUserIdRef.current = user?.id;

  useEffect(() => {
    const scroller = createStreamScroller({
      getEndEl: () => endRef.current,
      getComposerEl: () => composerRef.current,
    });
    scrollerRef.current = scroller;
    return () => {
      scroller.destroy();
      scrollerRef.current = null;
    };
  }, [id, user?.id]);

  useEffect(() => {
    const hasCooldown = pending.some((p) => p.retryAt && p.retryAt > Date.now());
    if (!hasCooldown) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [pending]);

  const loadSession = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    setPrivateLocked(false);
    setPending([]);
    try {
      const res = await api.getStory(id);
      setStory(res.story);
      setCharacters(res.characters);
      setMessages(res.messages);

      const localPending = getPendingActions(user?.id, id);
      const confirmedIds = new Set(
        res.messages
          .filter((m) => m.role === 'action' && m.status === 'confirmed' && (!user?.id || m.userId === user.id))
          .map((m) => m.clientActionId)
          .filter(Boolean)
      );
      const merged: PendingActionRecord[] = [];
      for (const item of localPending) {
        if (confirmedIds.has(item.clientActionId)) {
          removePendingAction(user?.id, id, item.clientActionId);
        } else if (item.status === 'pending' && !activeInFlightIds.current.has(item.clientActionId)) {
          const recoverable: PendingActionRecord = {
            ...item,
            status: 'failed',
            error: item.error || 'This move did not finish before reload. Try again.',
          };
          upsertPendingAction(user?.id, recoverable);
          merged.push(recoverable);
        } else {
          merged.push(item);
        }
      }
      if (user?.id) {
        for (const sp of res.pendingActions || []) {
          if (sp.userId && sp.userId !== user.id) continue;
          if (!confirmedIds.has(sp.clientActionId) && !merged.some((m) => m.clientActionId === sp.clientActionId)) {
            const recoverable: PendingActionRecord =
              sp.status === 'pending' && !activeInFlightIds.current.has(sp.clientActionId)
                ? {
                    ...sp,
                    userId: user.id,
                    status: 'failed',
                    error: sp.error || 'This move is waiting to finish. Try again.',
                  }
                : { ...sp, userId: user.id };
            merged.push(recoverable);
          }
        }
      }
      setPending(merged);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === 'PRIVATE_STORY') {
        setPrivateLocked(true);
      } else {
        setError(err instanceof Error ? err.message : 'Could not load this chapter.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, user?.id]);

  useEffect(() => {
    setLiveNarration(null);
    setSubmitting(false);
    void loadSession();
    return () => {
      stopSpeaking();
      setLiveNarration(null);
    };
  }, [loadSession, user]);

  useEffect(() => {
    if (!id || privateLocked || loading) return;
    let disposed = false;
    if (cloud) {
      const db=cloud;
      let version=0;
      const sync=async()=>{
        const current=++version;
        try {
          const next=await api.getStory(id);
          if(disposed || current!==version) return;
          setStory(next.story);
          setCharacters(next.characters);
          setMessages(next.messages);
        } catch {
          if(!disposed) setLiveStatus('offline');
        }
      };
      const channel=db.channel('story-'+id+'-'+crypto.randomUUID())
        .on('postgres_changes',{event:'UPDATE',schema:'public',table:'stories',filter:'id=eq.'+id},()=>void sync())
        .subscribe(status=>{
          if(disposed) return;
          setLiveStatus(status==='SUBSCRIBED'?'live':'offline');
          if(status==='SUBSCRIBED') void sync();
        });
      return ()=>{disposed=true;void db.removeChannel(channel);};
    }
    const token = getSessionToken();
    const qs = token ? `?session=${encodeURIComponent(token)}` : '';
    const es = new EventSource(`/api/stories/${encodeURIComponent(id)}/events${qs}`);

    es.addEventListener('connected', () => {
      if (!disposed) setLiveStatus('live');
    });
    es.onerror = () => {
      if (!disposed) setLiveStatus('offline');
    };

    es.addEventListener('message_created', (ev) => {
      if (disposed) return;
      try {
        const { message } = JSON.parse((ev as MessageEvent).data) as { message: StoryMessage };
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
        if (message.clientActionId && user?.id && message.userId === user.id && message.status === 'confirmed') {
          removePendingAction(user.id, id, message.clientActionId);
          setPending((prev) => prev.filter((p) => p.clientActionId !== message.clientActionId));
        }
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener('story_updated', (ev) => {
      if (disposed) return;
      try {
        const { story: nextStory } = JSON.parse((ev as MessageEvent).data) as { story: Story };
        setStory((prev) =>
          prev
            ? {
                ...prev,
                ...nextStory,
                isHost: prev.isHost,
                isJoined: prev.isJoined,
                myCharacterId: prev.myCharacterId,
                myCharacterName: prev.myCharacterName,
              }
            : nextStory
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('character_joined', (ev) => {
      if (disposed) return;
      try {
        const { character } = JSON.parse((ev as MessageEvent).data) as { character: Character };
        setCharacters((prev) => (prev.some((c) => c.id === character.id) ? prev : [...prev, character]));
      } catch {
        // ignore
      }
    });

    es.addEventListener('karma_updated', (ev) => {
      if (disposed) return;
      try {
        const { messageId, karmaCount } = JSON.parse((ev as MessageEvent).data) as { messageId: string; karmaCount: number };
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, karmaCount } : m)));
      } catch {
        // ignore
      }
    });

    es.addEventListener('story_restarted', () => {
      if (!disposed) void loadSession();
    });

    return () => {
      disposed = true;
      es.close();
      setLiveStatus('offline');
    };
  }, [id, privateLocked, loading, loadSession, user?.id]);

  const sendActionRecord = async (record: PendingActionRecord) => {
    if (!id || !user?.id) return;
    setSubmitting(true);
    setError(null);
    activeInFlightIds.current.add(record.clientActionId);
    const activeRec: PendingActionRecord = { ...record, userId: user.id, status: 'pending', error: undefined };
    upsertPendingAction(user.id, activeRec);
    setPending((prev) => {
      const idx = prev.findIndex((p) => p.clientActionId === activeRec.clientActionId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = activeRec;
        return next;
      }
      return [...prev, activeRec];
    });

    const targetStoryId = id;
    const targetUserId = user.id;
    const isSameView = () =>
      currentStoryIdRef.current === targetStoryId && currentUserIdRef.current === targetUserId;

    scrollerRef.current?.beginTurn();

    try {
      const res = await api.submitAction(
        targetStoryId,
        {
          clientActionId: activeRec.clientActionId,
          content: activeRec.content,
        },
        {
          onDelta: (chunk) => {
            if (!isSameView()) return;
            setLiveNarration((prev) => ({
              storyId: targetStoryId,
              text: (prev?.storyId === targetStoryId ? prev.text : '') + chunk,
            }));
            scrollerRef.current?.onContentUpdate();
          },
          onReset: () => {
            if (isSameView()) {
              scrollerRef.current?.finishTurn();
              setLiveNarration(null);
            }
          },
        }
      );
      removePendingAction(targetUserId, targetStoryId, activeRec.clientActionId);
      if (!isSameView()) return;
      setLiveNarration(null);
      setPending((prev) => prev.filter((p) => p.clientActionId !== activeRec.clientActionId));
      setMessages((prev) => {
        const next = [...prev];
        if (!next.some((m) => m.id === res.actionMessage.id)) next.push(res.actionMessage);
        if (res.narrationMessage && !next.some((m) => m.id === res.narrationMessage!.id)) {
          next.push(res.narrationMessage);
        }
        return next;
      });
      setStory(res.story);
      // Clean stop with NO final snap or timeout jump.
      scrollerRef.current?.finishTurn();
    } catch (err) {
      const is429 = err instanceof ApiError && err.status === 429;
      const waitSecs = is429 ? err.retryAfterSeconds || 2 : undefined;
      const failedRec: PendingActionRecord = {
        ...activeRec,
        status: is429 ? 'rate_limited' : 'failed',
        retryAfterSeconds: waitSecs,
        retryAt: waitSecs ? Date.now() + waitSecs * 1000 : undefined,
        error: err instanceof Error ? err.message : 'Could not send this move. Try again.',
      };
      upsertPendingAction(targetUserId, failedRec);
      if (!isSameView()) return;
      scrollerRef.current?.finishTurn();
      setLiveNarration(null);
      setNowTick(Date.now());
      setPending((prev) => prev.map((p) => (p.clientActionId === failedRec.clientActionId ? failedRec : p)));
    } finally {
      activeInFlightIds.current.delete(record.clientActionId);
      if (isSameView()) setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !story || !draft.trim()) return;
    if (!user) {
      openAuthModal();
      return;
    }
    const content = draft.trim();
    const record: PendingActionRecord = {
      clientActionId: createClientActionId(),
      storyId: id,
      userId: user.id,
      characterName: story.myCharacterName || user.displayName,
      content,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setDraft('');
    await sendActionRecord(record);
  };

  const handleKarma = async (msgId: string, direction: 'up' | 'down') => {
    if (!user) {
      openAuthModal();
      return;
    }
    try {
      const res = await api.toggleKarma(msgId, direction);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      void refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update vote.');
    }
  };

  const handleExport = async (mode: 'full' | 'narration') => {
    if (!id) return;
    setExportBusy(true);
    setExportOpen(false);
    try {
      const [data, pdfMod] = await Promise.all([
        api.exportStory(id, mode),
        import('../components/StoryPDF'),
      ]);
      await pdfMod.downloadStoryPdf(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const toggleSpeak = (msg: StoryMessage) => {
    if (speakingId === msg.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    const started = speakText(msg.content, () => setSpeakingId(null));
    if (started) setSpeakingId(msg.id);
  };

  const toggleShowImages = () => {
    if (!user) return;
    void updatePreferences({ showImages: !user.showImages });
  };

  if (loading) {
    return (
      <Layout hideFooter>
        <div className="max-w-reading mx-auto px-4 py-16 space-y-4">
          <div className="h-8 w-2/3 bg-night-850 animate-pulse" />
          <div className="h-44 bg-night-900 animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center space-y-5">
          <div className="mx-auto w-12 h-12 rounded-full border border-gold-500/50 bg-night-900 text-gold-400 flex items-center justify-center">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl text-parchment-50">By invitation only</h1>
          <p className="text-sm text-steel-300">Enter your invite code on the adventure page to read this chapter.</p>
          <Link to={`/stories/${id}`} className="btn-amber">Enter invite code</Link>
        </div>
      </Layout>
    );
  }

  if (!story) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
          <h1 className="font-display text-2xl text-parchment-50">Adventure not found</h1>
          <p className="text-sm text-steel-400">{error}</p>
          <Link to="/stories" className="btn-watch">Back to adventures</Link>
        </div>
      </Layout>
    );
  }

  const isClosed = story.status === 'completed' || story.status === 'archived';
  const showSceneArt = user ? user.showImages : true;
  let lastChapter = 0;

  return (
    <Layout hideFooter>
      <div className="min-h-[calc(100vh-4rem)] flex flex-col bg-night-950">
        {/* Slim session command bar */}
        <div className="sticky top-16 z-30 bg-night-950/92 backdrop-blur-md border-b border-night-600/80">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                to={`/stories/${story.id}`}
                aria-label="Back to adventure details"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-steel-300 hover:text-gold-300 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <h1 className="font-display text-sm sm:text-base tracking-wide text-parchment-50 truncate">
                {story.title}
              </h1>
              <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-steel-400 border-l border-night-600 pl-2.5 ml-1 shrink-0">
                <span className={`h-1.5 w-1.5 rounded-full ${liveStatus === 'live' ? 'bg-gold-400' : 'bg-steel-500'}`} />
                {liveStatus === 'live' ? 'Live' : 'Syncing'}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {user && (
                <button
                  type="button"
                  onClick={toggleShowImages}
                  aria-label={user.showImages ? 'Hide artwork' : 'Show artwork'}
                  title={user.showImages ? 'Hide artwork' : 'Show artwork'}
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-steel-300 hover:text-gold-300"
                >
                  <ImageIcon className={`h-4 w-4 ${user.showImages ? 'text-gold-400' : 'opacity-45'}`} />
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  disabled={exportBusy}
                  aria-label="Export story"
                  onClick={() => setExportOpen((v) => !v)}
                  className="min-h-[44px] px-2.5 sm:px-3 inline-flex items-center gap-1.5 text-xs tracking-wide text-parchment-200 hover:text-gold-300 border border-night-600 hover:border-gold-500/60 bg-night-900/70"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{exportBusy ? 'Preparing…' : 'Export'}</span>
                </button>
                {exportOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 bg-night-900 border border-gold-500/35 shadow-2xl py-1 z-40">
                    <button
                      type="button"
                      onClick={() => void handleExport('full')}
                      className="w-full min-h-[44px] text-left px-3.5 text-xs text-parchment-100 hover:bg-night-800"
                    >
                      Whole transcript (PDF)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('narration')}
                      className="w-full min-h-[44px] text-left px-3.5 text-xs text-parchment-100 hover:bg-night-800"
                    >
                      Narration only (PDF)
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setNotesOpen((v) => !v)}
                aria-label="Cast and quest notes"
                aria-expanded={notesOpen}
                className={`lg:hidden min-h-[44px] px-2.5 sm:px-3 inline-flex items-center gap-1.5 text-xs border transition-colors ${
                  notesOpen
                    ? 'border-gold-500 bg-night-800 text-gold-300'
                    : 'border-night-600 bg-night-900/70 text-parchment-200'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cast</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile cast & quest drawer */}
        {notesOpen && (
          <aside aria-label="Cast and quest notes" className="lg:hidden bg-night-900 border-b border-night-600 px-4 py-5">
            <div className="max-w-reading mx-auto space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.18em] text-gold-400">Quest</p>
                  <p className="font-prose text-base text-parchment-100 mt-1">{story.mainQuest}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotesOpen(false)}
                  aria-label="Close cast and quest notes"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-steel-400 hover:text-parchment-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-night-700">
                {characters.map((c) => (
                  <div key={c.id} className="flex items-center gap-2.5 p-2.5 bg-night-950/70 border border-night-700">
                    <FallbackImage src={c.portraitUrl} alt={c.name} seed={c.portraitSeed} className="w-9 h-9 rounded-full" />
                    <div className="min-w-0">
                      <p className="font-display text-xs text-parchment-100 truncate">{c.name}</p>
                      <p className="text-[11px] text-gold-400/90 truncate">{c.ancestry} {c.roleClass}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* Atmospheric chapter scene header */}
        {showSceneArt && (
          <div className="relative w-full h-44 sm:h-56 overflow-hidden border-b border-night-700/80">
            <img
              src={getStoryArtUrl(story)}
              alt={story.title}
              className="w-full h-full object-cover"
              style={{ objectPosition: story.id === 'story-saltmere' ? '72% 28%' : 'center center' }}
            />
            <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-night-950 via-night-950/45 to-night-950/25" />
            <div className="absolute inset-x-0 bottom-0 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-4">
              <p className="text-[11px] uppercase tracking-[0.22em] text-gold-400">{story.tone}</p>
              <h2 className="font-display text-2xl sm:text-3xl text-parchment-50 mt-0.5">{story.title}</h2>
            </div>
          </div>
        )}

        {/* Reading column + illustrated desktop side panel */}
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:grid lg:grid-cols-12 lg:gap-10">
          <article className="lg:col-span-8 max-w-reading mx-auto lg:mx-0 w-full space-y-8 pb-10">
            {!showSceneArt && (
              <header className="space-y-1.5 border-b border-night-700 pb-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-gold-400">{story.tone}</p>
                <h2 className="font-display text-3xl text-parchment-50">{story.title}</h2>
              </header>
            )}

            {error && (
              <div role="alert" className="p-3.5 border border-red-500/40 bg-red-950/50 text-sm text-red-200">
                {error}
              </div>
            )}

            <div className="space-y-7 [overflow-anchor:none]">
              {messages.map((msg) => {
                const showChapter = msg.chapter !== lastChapter;
                lastChapter = msg.chapter;
                const isOwnAction = Boolean(user && msg.userId === user.id);

                return (
                  <div key={msg.id} className="space-y-5">
                    {showChapter && (
                      <div className="chapter-rule pt-2" aria-label={msg.isFinale ? 'Finale' : `Chapter ${msg.chapter}`}>
                        <span className="inline-flex items-center gap-2 font-display text-xs tracking-[0.2em] uppercase text-gold-400">
                          <span className="w-1.5 h-1.5 rotate-45 bg-gold-500" aria-hidden="true" />
                          {msg.isFinale ? 'Finale' : `Chapter ${msg.chapter}`}
                          <span className="w-1.5 h-1.5 rotate-45 bg-gold-500" aria-hidden="true" />
                        </span>
                      </div>
                    )}

                    {msg.role === 'narrator' ? (
                      <section
                        className={`space-y-3 ${
                          msg.isFinale
                            ? 'panel-watch p-6 border-gold-500/45 bg-night-900/90'
                            : ''
                        }`}
                      >
                        <div className="font-prose text-[1.14rem] leading-[1.82] text-parchment-100 whitespace-pre-line">
                          {msg.content}
                        </div>
                        {cloud && showSceneArt && !story.isPrivate && (
                          <img loading="lazy" referrerPolicy="no-referrer" alt="" className="w-full rounded"
                            src={'https://image.pollinations.ai/prompt/'+encodeURIComponent(story.imageStyle+' '+msg.content.slice(0,Number(import.meta.env.VITE_IMAGE_PROMPT_MAX_CHARS)||1024))}
                            onError={e=>{e.currentTarget.hidden=true;}} />
                        )}
                        <div className="flex items-center justify-between text-xs text-steel-400 pt-1">
                          <span className="inline-flex items-center gap-2">
                            <span className="tracking-wide">{msg.isFinale ? 'Ending' : 'Narrator'}</span>
                            {msg.provider === 'offline-narrator' && (
                              <span className="text-[11px] text-steel-400 border-l border-night-600 pl-2">
                                Offline narrator
                              </span>
                            )}
                          </span>
                          {isSpeechSupported() && (
                            <button
                              type="button"
                              onClick={() => toggleSpeak(msg)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-2 text-steel-400 hover:text-gold-300 transition-colors"
                            >
                              {speakingId === msg.id ? (
                                <>
                                  <VolumeX className="h-3.5 w-3.5 text-gold-400" /> Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3.5 w-3.5" /> Read aloud
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </section>
                    ) : (
                      <blockquote className="border-l-2 border-gold-500/75 bg-night-900/75 px-4 sm:px-5 py-4 space-y-2.5">
                        <div className="flex items-center gap-3">
                          <FallbackImage
                            src={msg.characterPortraitUrl}
                            alt={msg.characterName}
                            seed={msg.characterPortraitSeed}
                            className="w-8 h-8 rounded-full"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="font-display text-xs tracking-wide text-parchment-50">{msg.characterName}</span>
                            {msg.characterRole && (
                              <span className="text-xs text-gold-400/85 ml-2">{msg.characterRole}</span>
                            )}
                          </div>
                          {!isOwnAction && msg.role === 'action' && (
                            <div
                              className="inline-flex items-center gap-1"
                              title={`Voting costs 1 karma point (balance: ${user?.karmaBalance ?? 10})`}
                            >
                              <button
                                type="button"
                                onClick={() => void handleKarma(msg.id, 'up')}
                                aria-label={`Upvote ${msg.characterName}'s move (costs 1 karma point)`}
                                aria-pressed={msg.myKarmaVote === 1}
                                className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center border transition-colors ${
                                  msg.myKarmaVote === 1
                                    ? 'border-gold-500 bg-night-800 text-gold-300'
                                    : 'border-night-600 bg-night-950 text-steel-400 hover:border-gold-500/60 hover:text-parchment-100'
                                }`}
                              >
                                <ThumbsUp className="h-3.5 w-3.5" />
                              </button>
                              <span className="text-xs font-medium text-parchment-200 min-w-[1.5rem] text-center">
                                {msg.karmaCount}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleKarma(msg.id, 'down')}
                                aria-label={`Downvote ${msg.characterName}'s move (costs 1 karma point)`}
                                aria-pressed={msg.myKarmaVote === -1}
                                className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center border transition-colors ${
                                  msg.myKarmaVote === -1
                                    ? 'border-amberlit-500 bg-night-800 text-amberlit-400'
                                    : 'border-night-600 bg-night-950 text-steel-400 hover:border-amberlit-500/60 hover:text-parchment-100'
                                }`}
                              >
                                <ThumbsDown className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                          {isOwnAction && msg.karmaCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs text-gold-400">
                              <Award className="h-3.5 w-3.5" /> {msg.karmaCount}
                            </span>
                          )}
                        </div>
                        <p className="font-prose italic text-[1.06rem] leading-relaxed text-parchment-200">
                          {msg.content}
                        </p>
                      </blockquote>
                    )}
                  </div>
                );
              })}

              {/* Pending & retry queue (matched pixel-for-pixel to confirmed blockquote & chapter divider geometry) */}
              {(() => {
                const baseActionCount = messages.filter((m) => m.role === 'action').length;
                let prevChapter = lastChapter;
                return pending.map((item, idx) => {
                  const waitRemaining = item.retryAt ? Math.max(0, Math.ceil((item.retryAt - nowTick) / 1000)) : 0;
                  const predictedChapter = Math.max(1, Math.floor((baseActionCount + idx) / 2) + 1);
                  const showPredictedChapter = predictedChapter !== prevChapter;
                  prevChapter = predictedChapter;
                  const myChar = characters.find((c) => c.userId === user?.id);

                  return (
                    <div key={item.clientActionId} className="space-y-5">
                      {showPredictedChapter && (
                        <div className="chapter-rule pt-2" aria-label={`Chapter ${predictedChapter}`}>
                          <span className="inline-flex items-center gap-2 font-display text-xs tracking-[0.2em] uppercase text-gold-400">
                            <span className="w-1.5 h-1.5 rotate-45 bg-gold-500" aria-hidden="true" />
                            Chapter {predictedChapter}
                            <span className="w-1.5 h-1.5 rotate-45 bg-gold-500" aria-hidden="true" />
                          </span>
                        </div>
                      )}
                      <blockquote
                        className={`border-l-2 px-4 sm:px-5 py-4 space-y-2.5 ${
                          item.status === 'pending'
                            ? 'border-gold-500/75 bg-night-900/75'
                            : 'border-red-500/75 bg-red-950/35'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-h-[32px]">
                          <FallbackImage
                            src={myChar?.portraitUrl}
                            alt={item.characterName}
                            seed={myChar?.portraitSeed || item.characterName}
                            className="w-8 h-8 rounded-full"
                          />
                          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="font-display text-xs tracking-wide text-parchment-50">{item.characterName}</span>
                            <span className="inline-flex items-center gap-1.5 text-xs text-steel-400">
                              {item.status === 'pending' ? (
                                <>
                                  <Loader2 className="h-3 w-3 animate-spin text-gold-400" />
                                  Sending…
                                </>
                              ) : (
                                <>
                                  <AlertCircle className="h-3 w-3 text-red-300" />
                                  {item.status === 'rate_limited' ? 'Paused briefly' : 'Move not sent yet'}
                                </>
                              )}
                            </span>
                          </div>
                          {item.status !== 'pending' && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={submitting || waitRemaining > 0}
                                onClick={() => void sendActionRecord(item)}
                                className="btn-watch !min-h-[32px] !py-0.5 !px-2.5 !text-xs"
                              >
                                <RotateCw className="h-3 w-3" />
                                {waitRemaining > 0 ? `Retry in ${waitRemaining}s` : 'Retry'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (id && user?.id) removePendingAction(user.id, id, item.clientActionId);
                                  setPending((prev) => prev.filter((p) => p.clientActionId !== item.clientActionId));
                                }}
                                className="min-h-[32px] px-2 text-xs text-steel-400 hover:text-parchment-100"
                              >
                                Dismiss
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="font-prose italic text-[1.06rem] leading-relaxed text-parchment-200">{item.content}</p>
                        {item.error && <p className="text-xs text-red-200/90">{item.error}</p>}
                      </blockquote>
                    </div>
                  );
                });
              })()}

              {/* Live progressive narrator card matched exactly to confirmed narrator section geometry */}
              {liveNarration && liveNarration.storyId === story.id && liveNarration.text.length > 0 && (
                <div className="space-y-5">
                  <section
                    aria-live="polite"
                    aria-label="Live narration"
                    className="space-y-3 [overflow-anchor:none]"
                  >
                    <div
                      data-testid="live-narration-prose"
                      className="font-prose text-[1.14rem] leading-[1.82] text-parchment-100 whitespace-pre-line"
                    >
                      {liveNarration.text}
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-1.5 rounded-full bg-gold-400 ml-1.5 align-middle animate-pulse"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-steel-400 pt-1 min-h-[36px]">
                      <span className="tracking-wide">Narrator · writing…</span>
                    </div>
                  </section>
                </div>
              )}

              <div ref={endRef} />
            </div>
          </article>

          {/* Desktop illustrated Cast & Quest side panel */}
          <aside aria-label="Story quest and cast" className="hidden lg:block lg:col-span-4 space-y-5">
            <div className="sticky top-[8.5rem] space-y-5">
              <div className="panel-watch p-5 space-y-3 border-t-2 border-t-gold-500">
                <p className="text-[11px] uppercase tracking-[0.2em] text-gold-400">Quest</p>
                <p className="font-prose text-base text-parchment-100 leading-relaxed">{story.mainQuest}</p>
                <div className="pt-3 border-t border-night-700 flex items-center justify-between text-xs text-steel-400">
                  <span>Round {story.round}</span>
                  <span>{characters.length}/{story.maxPlayers} players</span>
                </div>
              </div>

              <div className="panel-watch p-5 space-y-3">
                <p className="text-[11px] uppercase tracking-[0.2em] text-gold-400">Seated Cast</p>
                <div className="space-y-2.5">
                  {characters.map((c) => (
                    <div key={c.id} className="flex items-start gap-3 p-2.5 bg-night-950/60 border border-night-700/80">
                      <FallbackImage src={c.portraitUrl} alt={c.name} seed={c.portraitSeed} className="w-10 h-10 rounded-full" />
                      <div className="min-w-0">
                        <p className="font-display text-xs text-parchment-100 truncate">{c.name}</p>
                        <p className="text-[11px] text-gold-400/85">{c.ancestry} {c.roleClass}</p>
                        {c.motivation && <p className="font-prose text-xs text-steel-400 mt-1 line-clamp-2">{c.motivation}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {user && (
                <p className="text-xs text-steel-400 px-1">
                  Your karma balance: <span className="text-gold-300 font-medium">{user.karmaBalance} pts</span>
                  <span className="block text-[11px] text-steel-400 mt-0.5">Peer votes cost 1 point. Withdrawing refunds it.</span>
                </p>
              )}
            </div>
          </aside>
        </div>

        {/* Fixed bottom accessible action composer */}
        <div ref={composerRef} className="sticky bottom-0 z-30 bg-night-950/95 backdrop-blur-md border-t border-night-600/80 px-3 sm:px-6 lg:px-8 py-3">
          <div className="max-w-7xl mx-auto">
            <div className="max-w-reading">
              {isClosed ? (
                <div className="flex flex-wrap items-center justify-between gap-3 py-1 text-sm text-steel-300">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-gold-400" />
                    This book is finished.
                  </span>
                  <Link to={`/stories/${story.id}`} className="text-xs text-gold-400 hover:text-gold-300 underline underline-offset-4">
                    View details or clone
                  </Link>
                </div>
              ) : !story.isJoined ? (
                <div className="flex flex-wrap items-center justify-between gap-3 py-1">
                  <span className="text-sm text-steel-300">
                    {user ? 'Create a character to write in this chapter.' : 'Sign in to join this adventure.'}
                  </span>
                  {user ? (
                    <Link to={`/stories/${story.id}/create-character`} className="btn-amber">
                      Join table
                    </Link>
                  ) : (
                    <button type="button" onClick={() => openAuthModal()} className="btn-amber">
                      Sign in
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                    {QUICK_INTENTS.map((intent, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDraft(intent)}
                        className="min-h-[34px] text-xs px-3 border border-night-600 bg-night-900 text-steel-300 hover:border-gold-500/60 hover:text-parchment-100 whitespace-nowrap shrink-0"
                      >
                        {idx === 0 ? 'Inspect closely' : idx === 1 ? 'Speak softly' : 'Listen first'}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-end gap-2.5">
                    <label htmlFor="action-composer" className="sr-only">
                      Write what {story.myCharacterName} does next
                    </label>
                    <textarea
                      id="action-composer"
                      rows={2}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={`What does ${story.myCharacterName || 'your character'} do next?`}
                      className="flex-1 min-w-0 px-3.5 py-2.5 bg-night-900 border border-night-600 font-prose text-base text-parchment-100 placeholder:text-steel-500 focus:border-gold-500 resize-none"
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        if (e.repeat || submitting || !draft.trim()) return;
                        e.currentTarget.form?.requestSubmit();
                      }}
                    />
                    <button
                      type="submit"
                      disabled={submitting || !draft.trim()}
                      aria-label="Send action"
                      className="btn-amber !h-[62px] !px-4 sm:!px-5 shrink-0"
                    >
                      <Send className="h-4 w-4" />
                      <span className="hidden sm:inline">Write</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
