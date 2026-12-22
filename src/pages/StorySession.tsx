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
  UserPlus,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { StoryCover } from '../components/StoryCover';
import { FallbackImage } from '../components/FallbackImage';
import { api, ApiError, getSessionToken } from '../lib/api';
import {
  createClientActionId,
  getPendingActions,
  removePendingAction,
  upsertPendingAction,
} from '../lib/pendingQueue';
import { isSpeechSupported, speakText, stopSpeaking } from '../lib/speech';
import { useAuth } from '../contexts/AuthContext';
import type { Character, PendingActionRecord, Story, StoryMessage } from '../types';

const QUICK_INTENTS = [
  'Inspect the threshold closely for fresh marks before stepping inside.',
  'Speak softly and ask who else has been here tonight.',
  'Pause in the shadows to listen and note any pattern.',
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
  const endRef = useRef<HTMLDivElement | null>(null);
  const activeInFlightIds = useRef<Set<string>>(new Set());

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

      // Reconcile local durable queue strictly for this signed-in user + story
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
          // Interrupted before completing (even if the server never received it): surface Retry immediately.
          const recoverable: PendingActionRecord = {
            ...item,
            status: 'failed',
            error: item.error || 'This action did not finish before the page reloaded. Retry safely.',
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
                    error: sp.error || 'This action is waiting to be recovered. Retry safely.',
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
        setError(err instanceof Error ? err.message : 'Unable to load story session');
      }
    } finally {
      setLoading(false);
    }
  }, [id, user?.id]);

  useEffect(() => {
    void loadSession();
    return () => {
      stopSpeaking();
    };
  }, [loadSession, user]);

  // Scoped realtime EventSource listener with strict cleanup on navigation/unmount/identity switch
  useEffect(() => {
    if (!id || privateLocked || loading) return;
    let disposed = false;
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
        setStory((prev) => (prev ? { ...prev, ...nextStory, isHost: prev.isHost, isJoined: prev.isJoined, myCharacterId: prev.myCharacterId, myCharacterName: prev.myCharacterName } : nextStory));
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

    try {
      const res = await api.submitAction(id, {
        clientActionId: activeRec.clientActionId,
        content: activeRec.content,
      });
      removePendingAction(user.id, id, activeRec.clientActionId);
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
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    } catch (err) {
      const is429 = err instanceof ApiError && err.status === 429;
      const waitSecs = is429 ? err.retryAfterSeconds || 2 : undefined;
      const failedRec: PendingActionRecord = {
        ...activeRec,
        status: is429 ? 'rate_limited' : 'failed',
        retryAfterSeconds: waitSecs,
        retryAt: waitSecs ? Date.now() + waitSecs * 1000 : undefined,
        error: err instanceof Error ? err.message : 'Unable to submit action. Retry safely.',
      };
      upsertPendingAction(user.id, failedRec);
      setNowTick(Date.now());
      setPending((prev) => prev.map((p) => (p.clientActionId === failedRec.clientActionId ? failedRec : p)));
    } finally {
      activeInFlightIds.current.delete(record.clientActionId);
      setSubmitting(false);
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
      setError(err instanceof Error ? err.message : 'Could not update karma');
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
      setError(err instanceof Error ? err.message : 'PDF export failed');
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
          <div className="h-8 w-2/3 rounded bg-ivory-200 animate-pulse" />
          <div className="h-44 rounded bg-ivory-200 animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
          <Lock className="h-8 w-8 text-copper-600 mx-auto" />
          <h1 className="font-editorial text-2xl text-forest-900">Private Chronicle</h1>
          <p className="text-sm text-ink-600">Enter your invitation code on the story details page to read this session.</p>
          <Link to={`/stories/${id}`} className="inline-block px-4 py-2 rounded bg-forest-900 text-ivory-50 text-sm">
            Enter invite code
          </Link>
        </div>
      </Layout>
    );
  }

  if (!story) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="font-editorial text-2xl text-forest-900">Story not found</h1>
          <p className="text-sm text-ink-600">{error}</p>
          <Link to="/stories" className="text-sm text-copper-700 underline underline-offset-4">
            Return to shelf
          </Link>
        </div>
      </Layout>
    );
  }

  const isClosed = story.status === 'completed' || story.status === 'archived';
  const showCover = user ? user.showImages : true;
  let lastChapter = 0;

  return (
    <Layout hideFooter>
      <div className="min-h-[calc(100vh-4rem)] flex flex-col">
        {/* Compact Session Toolbar */}
        <div className="sticky top-16 z-30 bg-ivory-100/95 backdrop-blur border-b border-ivory-300">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 h-12 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                to={`/stories/${story.id}`}
                aria-label="Back to story details"
                className="p-1.5 rounded text-ink-600 hover:bg-ivory-200 hover:text-forest-900 shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <h1 className="font-editorial text-base sm:text-lg font-semibold text-forest-900 truncate">
                {story.title}
              </h1>
              <span
                className={`hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border shrink-0 ${
                  liveStatus === 'live'
                    ? 'bg-forest-100 text-forest-800 border-forest-600/30'
                    : 'bg-ivory-200 text-ink-500 border-ivory-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${liveStatus === 'live' ? 'bg-forest-700' : 'bg-ink-400'}`} />
                {liveStatus === 'live' ? 'Live' : 'Syncing'}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {user && (
                <button
                  type="button"
                  onClick={toggleShowImages}
                  aria-label={user.showImages ? 'Hide illustrations' : 'Show illustrations'}
                  title={user.showImages ? 'Hide illustrations' : 'Show illustrations'}
                  className="p-1.5 rounded text-ink-600 hover:bg-ivory-200 hover:text-forest-900"
                >
                  <ImageIcon className={`h-4 w-4 ${user.showImages ? 'text-copper-600' : 'opacity-50'}`} />
                </button>
              )}

              <div className="relative">
                <button
                  type="button"
                  disabled={exportBusy}
                  aria-label="Export story"
                  onClick={() => setExportOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-ink-700 hover:bg-ivory-200 border border-ivory-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{exportBusy ? 'Preparing…' : 'Export'}</span>
                </button>
                {exportOpen && (
                  <div className="absolute right-0 mt-1.5 w-52 bg-ivory-50 border border-ivory-300 rounded-md shadow-lg py-1 z-40">
                    <button
                      type="button"
                      onClick={() => void handleExport('full')}
                      className="w-full text-left px-3 py-2 text-xs text-ink-800 hover:bg-ivory-200"
                    >
                      Whole transcript (PDF)
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('narration')}
                      className="w-full text-left px-3 py-2 text-xs text-ink-800 hover:bg-ivory-200"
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
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                  notesOpen
                    ? 'bg-forest-900 text-ivory-50 border-forest-900'
                    : 'bg-ivory-50 text-ink-700 border-ivory-300 hover:border-copper-500'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cast &amp; Notes</span>
              </button>
            </div>
          </div>
        </div>

        {/* Collapsible Cast & Quest Notes Drawer */}
        {notesOpen && (
          <aside
            aria-label="Cast and quest notes"
            className="bg-ivory-200/75 border-b border-ivory-300 px-4 sm:px-6 py-4"
          >
            <div className="max-w-reading mx-auto space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-copper-700 font-medium">Main Quest</p>
                  <p className="font-editorial text-sm text-ink-900 mt-0.5">{story.mainQuest}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setNotesOpen(false)}
                  aria-label="Close cast and quest notes"
                  className="p-1 text-ink-500 hover:text-ink-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {story.storyMechanics && (
                <p className="text-xs text-ink-600">{story.storyMechanics}</p>
              )}
              <div className="pt-2 border-t border-ivory-300 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {characters.map((c) => (
                  <div key={c.id} className="flex items-center gap-2.5 bg-ivory-50 border border-ivory-300 rounded px-2.5 py-2">
                    <FallbackImage src={c.portraitUrl} alt={c.name} seed={c.portraitSeed} className="w-8 h-8 rounded-full" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink-900 truncate">{c.name}</p>
                      <p className="text-[11px] text-copper-700 truncate">{c.ancestry} {c.roleClass}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* Centered 65ch Reading View */}
        <div className="flex-1 w-full px-4 sm:px-6 pt-8 pb-10">
          <article className="max-w-reading mx-auto space-y-7">
            {showCover && (
              <div className="rounded-md overflow-hidden border border-ivory-300">
                <StoryCover title={story.title} theme={story.theme} variant={story.coverVariant} className="w-full h-36 sm:h-44" />
              </div>
            )}

            <header className="text-center space-y-1.5">
              <p className="text-xs uppercase tracking-[0.2em] text-copper-700">{story.tone}</p>
              <h2 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
                {story.title}
              </h2>
              <p className="text-xs text-ink-500">
                Round {story.round} · {characters.length}/{story.maxPlayers} authors
                {isClosed ? ' · Read-only edition' : ''}
              </p>
            </header>

            {error && (
              <div role="alert" className="p-3 rounded border border-red-200 bg-red-50 text-sm text-red-900">
                {error}
              </div>
            )}

            {/* Transcript */}
            <div className="space-y-6">
              {messages.map((msg) => {
                const showChapter = msg.chapter !== lastChapter;
                lastChapter = msg.chapter;
                const isOwnAction = Boolean(user && msg.userId === user.id);

                return (
                  <div key={msg.id} className="space-y-4">
                    {showChapter && (
                      <div className="ornament-divider pt-2" aria-label={msg.isFinale ? 'Finale' : `Chapter ${msg.chapter}`}>
                        <span className="font-editorial italic text-xs tracking-widest uppercase text-copper-700">
                          {msg.isFinale ? 'Finale' : `Chapter ${msg.chapter}`}
                        </span>
                      </div>
                    )}

                    {msg.role === 'narrator' ? (
                      <section
                        className={`space-y-3 ${
                          msg.isFinale ? 'bg-ivory-200/65 border border-copper-400/50 rounded-md p-5 sm:p-6' : ''
                        }`}
                      >
                        <div className="font-editorial text-[1.06rem] leading-[1.78] text-ink-900 whitespace-pre-line">
                          {msg.content}
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-ink-500">
                          <span className="inline-flex items-center gap-2">
                            <span>{msg.isFinale ? 'Concluding narration' : 'Narrator'}</span>
                            {msg.provider === 'offline-narrator' && (
                              <span className="px-1.5 py-0.5 rounded bg-ivory-200 border border-ivory-300 text-[10px] text-ink-600">
                                Offline narrator
                              </span>
                            )}
                          </span>
                          {isSpeechSupported() && (
                            <button
                              type="button"
                              onClick={() => toggleSpeak(msg)}
                              className="inline-flex items-center gap-1 hover:text-forest-900 transition-colors"
                            >
                              {speakingId === msg.id ? (
                                <>
                                  <VolumeX className="h-3.5 w-3.5 text-copper-600" /> Stop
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
                      <blockquote className="border-l-2 border-forest-700 bg-ivory-50/90 pl-4 pr-3 py-3 rounded-r space-y-2">
                        <div className="flex items-center gap-2.5">
                          <FallbackImage
                            src={msg.characterPortraitUrl}
                            alt={msg.characterName}
                            seed={msg.characterPortraitSeed}
                            className="w-7 h-7 rounded-full"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-xs text-forest-900">{msg.characterName}</span>
                            {msg.characterRole && (
                              <span className="text-[11px] text-ink-500 ml-2">{msg.characterRole}</span>
                            )}
                          </div>
                          {!isOwnAction && msg.role === 'action' && (
                            <div className="inline-flex items-center gap-1" title={`Voting costs 1 karma point (balance: ${user?.karmaBalance ?? 10})`}>
                              <button
                                type="button"
                                onClick={() => void handleKarma(msg.id, 'up')}
                                aria-label={`Upvote ${msg.characterName}'s action (costs 1 karma point)`}
                                aria-pressed={msg.myKarmaVote === 1}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] border transition-colors ${
                                  msg.myKarmaVote === 1
                                    ? 'bg-forest-100 border-forest-600 text-forest-900'
                                    : 'bg-white border-ivory-300 text-ink-600 hover:border-forest-600'
                                }`}
                              >
                                <ThumbsUp className="h-3 w-3" />
                              </button>
                              <span className="text-[11px] font-medium text-ink-700 min-w-[1.25rem] text-center">
                                {msg.karmaCount}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleKarma(msg.id, 'down')}
                                aria-label={`Downvote ${msg.characterName}'s action (costs 1 karma point)`}
                                aria-pressed={msg.myKarmaVote === -1}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] border transition-colors ${
                                  msg.myKarmaVote === -1
                                    ? 'bg-copper-100 border-copper-500 text-copper-700'
                                    : 'bg-white border-ivory-300 text-ink-600 hover:border-copper-400'
                                }`}
                              >
                                <ThumbsDown className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                          {isOwnAction && msg.karmaCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-copper-700">
                              <Award className="h-3 w-3" /> {msg.karmaCount}
                            </span>
                          )}
                        </div>
                        <p className="text-[0.98rem] leading-relaxed text-ink-700 font-editorial italic">
                          {msg.content}
                        </p>
                      </blockquote>
                    )}
                  </div>
                );
              })}

              {/* Durable Pending & Retry Queue */}
              {pending.map((item) => (
                <div
                  key={item.clientActionId}
                  className={`border rounded-md p-4 space-y-2 ${
                    item.status === 'pending'
                      ? 'border-copper-400/60 bg-copper-100/35'
                      : 'border-red-300 bg-red-50/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-medium">
                    <span className="inline-flex items-center gap-1.5 text-ink-800">
                      {item.status === 'pending' ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-copper-600" />
                          Sending {item.characterName}’s action…
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-3.5 w-3.5 text-red-700" />
                          {item.status === 'rate_limited' ? 'Rate limited — saved safely' : 'Delivery paused'}
                        </>
                      )}
                    </span>
                    {item.status !== 'pending' && (() => {
                      const waitRemaining = item.retryAt ? Math.max(0, Math.ceil((item.retryAt - nowTick) / 1000)) : 0;
                      return (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={submitting || waitRemaining > 0}
                            onClick={() => void sendActionRecord(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-forest-900 text-ivory-50 text-[11px] hover:bg-forest-800 disabled:opacity-50"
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
                            className="text-[11px] text-ink-600 hover:text-ink-900"
                          >
                            Dismiss
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                  <p className="text-sm font-editorial italic text-ink-700">{item.content}</p>
                  {item.error && <p className="text-xs text-red-800">{item.error}</p>}
                </div>
              ))}
              <div ref={endRef} />
            </div>
          </article>
        </div>

        {/* Anchored Multiline Composer (375px safe) */}
        <div className="sticky bottom-0 z-30 bg-ivory-100/95 backdrop-blur border-t border-ivory-300 px-3 sm:px-6 py-3">
          <div className="max-w-reading mx-auto">
            {isClosed ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-700 py-1">
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-forest-700" />
                  This book is finished and read-only.
                </span>
                <Link to={`/stories/${story.id}`} className="text-xs text-copper-700 font-medium underline underline-offset-4">
                  Story details &amp; clone
                </Link>
              </div>
            ) : !story.isJoined ? (
              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="text-xs sm:text-sm text-ink-600">
                  {user
                    ? 'Take a seat with a character to write in this story.'
                    : 'Sign in with a demo account to join the story.'}
                </span>
                {user ? (
                  <Link
                    to={`/stories/${story.id}/create-character`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-xs font-medium"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Take a seat
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={openAuthModal}
                    className="px-3.5 py-2 rounded bg-forest-900 text-ivory-50 text-xs font-medium"
                  >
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
                      className="text-[11px] px-2.5 py-1 rounded border border-ivory-300 bg-ivory-50 text-ink-600 hover:border-copper-400 hover:text-forest-900 whitespace-nowrap shrink-0"
                    >
                      {idx === 0 ? 'Inspect closely' : idx === 1 ? 'Speak quietly' : 'Wait & listen'}
                    </button>
                  ))}
                </div>
                <div className="flex items-end gap-2">
                  <label htmlFor="action-composer" className="sr-only">
                    Describe what {story.myCharacterName} intends to do
                  </label>
                  <textarea
                    id="action-composer"
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={`What does ${story.myCharacterName || 'your character'} do next?`}
                    className="flex-1 min-w-0 px-3 py-2 rounded border border-ivory-400 bg-white text-sm text-ink-900 placeholder:text-ink-400 resize-none"
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                        e.preventDefault();
                        void handleSubmit(e as unknown as React.FormEvent);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    disabled={submitting || !draft.trim()}
                    aria-label="Send action"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 h-[58px] rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium shrink-0 disabled:opacity-50 transition-colors"
                  >
                    <Send className="h-4 w-4 text-copper-400" />
                    <span className="hidden sm:inline">Write</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
