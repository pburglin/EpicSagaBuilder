import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Archive,
  RotateCcw,
  Lock,
  Users,
  Vote,
  KeyRound,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { FallbackImage } from '../components/FallbackImage';
import { api, ApiError } from '../lib/api';
import { getStoryArtUrl } from '../lib/artwork';
import { useAuth } from '../contexts/AuthContext';
import type { Character, Story, StoryInvite } from '../types';

export default function StoryDetails() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, openAuthModal } = useAuth();

  const inviteFromUrl = searchParams.get('invite');
  const [story, setStory] = useState<Story | null>(null);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [invites, setInvites] = useState<StoryInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [privateLocked, setPrivateLocked] = useState(false);
  const [inviteInput, setInviteInput] = useState(inviteFromUrl || '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [liveFinale, setLiveFinale] = useState<string | null>(null);
  const currentStoryIdRef = useRef<string | undefined>(id);
  const currentUserIdRef = useRef<string | undefined>(user?.id);
  currentStoryIdRef.current = id;
  currentUserIdRef.current = user?.id;

  useEffect(() => {
    setLiveFinale(null);
    setBusy(false);
    return () => {
      setLiveFinale(null);
    };
  }, [id, user?.id]);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    setPrivateLocked(false);
    try {
      const res = await api.getStory(id, inviteFromUrl);
      setStory(res.story);
      setCharacters(res.characters);
      setInvites(res.invites);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.code === 'PRIVATE_STORY') {
        setPrivateLocked(true);
      } else {
        setError(err instanceof Error ? err.message : 'Could not load this adventure.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, inviteFromUrl]);

  useEffect(() => {
    void load();
  }, [load, user]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await api.unlockStory(id, inviteInput.trim());
      setNotice('Invitation accepted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That invitation code did not work.');
    } finally {
      setBusy(false);
    }
  };

  const handleHostAction = async (action: 'start' | 'complete' | 'clone' | 'archive' | 'restart' | 'invite') => {
    if (!id) return;
    const targetStoryId = id;
    const targetUserId = user?.id;
    const isSameView = () =>
      currentStoryIdRef.current === targetStoryId && currentUserIdRef.current === targetUserId;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (action === 'start') {
        const res = await api.startStory(targetStoryId);
        if (!isSameView()) return;
        setStory(res.story);
        setNotice('Adventure opened for active play.');
      } else if (action === 'complete') {
        setLiveFinale('');
        const res = await api.completeStory(targetStoryId, {
          onDelta: (chunk) => {
            if (!isSameView()) return;
            setLiveFinale((prev) => (prev || '') + chunk);
          },
          onReset: () => {
            if (isSameView()) setLiveFinale(null);
          },
        });
        if (!isSameView()) return;
        setLiveFinale(null);
        setStory(res.story);
        setNotice('Finale written. The book is now read-only.');
      } else if (action === 'clone') {
        const res = await api.cloneStory(targetStoryId);
        if (!isSameView()) return;
        navigate(`/stories/${res.story.id}`);
        return;
      } else if (action === 'archive') {
        const res = await api.archiveStory(targetStoryId);
        if (!isSameView()) return;
        setStory(res.story);
        setNotice('Moved to archived chronicles.');
      } else if (action === 'restart') {
        const res = await api.restartStory(targetStoryId);
        if (!isSameView()) return;
        setStory(res.story);
        setConfirmRestart(false);
        setNotice('Restarted from the opening scene with the same cast.');
      } else if (action === 'invite') {
        const res = await api.createInvite(targetStoryId);
        if (!isSameView()) return;
        setInvites((prev) => [...prev, res.invite]);
        setNotice(`Invite code created: ${res.invite.code}`);
      }
    } catch (err) {
      if (!isSameView()) return;
      setLiveFinale(null);
      setError(err instanceof Error ? err.message : 'Could not complete that change.');
    } finally {
      if (isSameView()) setBusy(false);
    }
  };

  const handleVote = async () => {
    if (!id) return;
    if (!user) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.voteComplete(id);
      setStory(res.story);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record vote.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="h-72 bg-night-900 border border-night-700 animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 py-20">
          <div className="panel-watch p-8 space-y-5 text-center border-gold-500/35">
            <div className="mx-auto w-12 h-12 rounded-full border border-gold-500/50 bg-night-950 text-gold-400 flex items-center justify-center">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-display text-2xl tracking-wide text-parchment-50">By invitation only</h1>
            <p className="font-prose text-base text-steel-300 leading-relaxed">
              Enter the code from your host to read or join this chronicle.
            </p>
            {error && (
              <div role="alert" className="text-sm text-red-200 bg-red-950/60 border border-red-500/40 px-3 py-2 text-left">
                {error}
              </div>
            )}
            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3 text-left">
              <label htmlFor="invite-code" className="block text-xs uppercase tracking-wider text-steel-400">
                Invite code
              </label>
              <input
                id="invite-code"
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="SALTVAULT-26"
                required
                className="w-full min-h-[44px] px-3.5 bg-night-950 border border-night-600 text-sm tracking-widest uppercase text-parchment-100 focus:border-gold-500"
              />
              <button type="submit" disabled={busy} className="btn-amber w-full">
                <KeyRound className="h-4 w-4" />
                Unlock adventure
              </button>
            </form>
            {!user && (
              <button type="button" onClick={() => openAuthModal()} className="text-xs text-gold-400 underline underline-offset-4 min-h-[44px]">
                Sign in first
              </button>
            )}
          </div>
        </div>
      </Layout>
    );
  }

  if (!story) {
    return (
      <Layout>
        <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
          <h1 className="font-display text-2xl text-parchment-50">Adventure not found</h1>
          <p className="text-sm text-steel-400">{error || 'This chronicle does not exist or has been removed.'}</p>
          <Link to="/stories" className="btn-watch">Back to adventures</Link>
        </div>
      </Layout>
    );
  }

  const isFull = characters.length >= story.maxPlayers;
  const isClosed = story.status === 'completed' || story.status === 'archived';
  const myVote = Boolean(user && story.completionVotes.includes(user.id));

  return (
    <Layout>
      {/* Full-width cinematic lobby header */}
      <div className="relative w-full min-h-[340px] sm:min-h-[380px] flex items-end overflow-hidden bg-night-950 border-b border-night-700">
        <img
          src={getStoryArtUrl(story)}
          alt={story.title}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ objectPosition: story.id === 'story-saltmere' ? '72% 28%' : 'center center' }}
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-night-950 via-night-950/75 to-night-950/25" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-night-950 via-night-950/35 to-transparent" />

        <div className="relative z-10 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8 space-y-4">
          <Link to="/stories" className="inline-flex items-center gap-1.5 text-xs tracking-wider uppercase text-steel-300 hover:text-gold-300 min-h-[44px]">
            <ArrowLeft className="h-3.5 w-3.5" /> Adventures
          </Link>
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-gold-400 tracking-wider uppercase">
              <span>{story.tone}</span>
              <span className="text-steel-500">·</span>
              <span className="text-steel-300 normal-case">Hosted by {story.hostName}</span>
              {story.isPrivate && (
                <>
                  <span className="text-steel-500">·</span>
                  <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Private</span>
                </>
              )}
            </div>
            <h1 className="font-display text-3xl sm:text-5xl text-parchment-50 leading-tight">
              {story.title}
            </h1>
            <p className="font-prose text-lg text-parchment-100/90 leading-relaxed">{story.premise}</p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {story.isJoined || isClosed ? (
                <Link to={`/stories/${story.id}/session`} className="btn-amber">
                  {isClosed ? 'Read finished book' : 'Enter chapter'}
                </Link>
              ) : !isFull ? (
                <Link to={`/stories/${story.id}/create-character`} className="btn-amber">
                  Join table ({characters.length}/{story.maxPlayers})
                </Link>
              ) : (
                <span className="btn-watch opacity-70 pointer-events-none">
                  Table full ({characters.length}/{story.maxPlayers})
                </span>
              )}
              {!story.isJoined && !isClosed && (
                <Link to={`/stories/${story.id}/session`} className="btn-watch">
                  Read so far
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
        {error && (
          <div role="alert" className="p-3.5 border border-red-500/40 bg-red-950/50 text-sm text-red-200">
            {error}
          </div>
        )}
        {liveFinale && (
          <section aria-live="polite" aria-label="Writing finale" className="panel-watch p-6 border-gold-500/45 space-y-2">
            <p className="text-[11px] uppercase tracking-[0.2em] text-gold-400">Writing finale…</p>
            <div className="font-prose text-lg leading-relaxed text-parchment-100 whitespace-pre-line">
              {liveFinale}
              <span aria-hidden="true" className="inline-block w-1.5 h-1.5 rounded-full bg-gold-400 ml-1.5 align-middle animate-pulse" />
            </div>
          </section>
        )}
        {notice && (
          <div role="status" className="p-3.5 border border-gold-500/40 bg-night-850 text-sm text-gold-300">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <section className="panel-watch p-6 space-y-3 border-l-2 border-l-gold-500">
              <h2 className="font-display text-lg tracking-wide text-gold-400">The Quest</h2>
              <p className="font-prose text-lg text-parchment-100 leading-relaxed">{story.mainQuest}</p>
            </section>

            <section className="panel-watch p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg tracking-wide text-parchment-50 flex items-center gap-2">
                  <Users className="h-4 w-4 text-gold-400" /> Cast ({characters.length}/{story.maxPlayers})
                </h2>
                <span className="text-xs text-steel-400">Round {story.round}</span>
              </div>
              {characters.length === 0 ? (
                <p className="font-prose italic text-base text-steel-400">No characters seated yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {characters.map((char) => (
                    <div key={char.id} className="p-3.5 bg-night-950/60 border border-night-600/80 flex items-start gap-3">
                      <FallbackImage src={char.portraitUrl} alt={char.name} seed={char.portraitSeed} className="w-11 h-11 rounded-full" />
                      <div className="min-w-0">
                        <p className="font-display text-sm text-parchment-100 truncate">{char.name}</p>
                        <p className="text-xs text-gold-400/90 mt-0.5">
                          {char.ancestry} {char.roleClass}
                        </p>
                        {char.motivation && (
                          <p className="font-prose text-sm text-steel-300 mt-1 line-clamp-2">{char.motivation}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {story.storyMechanics && (
              <section className="panel-watch p-6 space-y-2">
                <h2 className="font-display text-lg tracking-wide text-parchment-50">Table rules</h2>
                <p className="text-sm text-steel-300 leading-relaxed">{story.storyMechanics}</p>
              </section>
            )}
          </div>

          <div className="space-y-4">
            {!isClosed && (story.isJoined || story.isHost) && (
              <section className="panel-watch p-5 space-y-3">
                <h2 className="font-display text-base tracking-wide text-parchment-50 flex items-center gap-2">
                  <Vote className="h-4 w-4 text-gold-400" /> Ready to conclude?
                </h2>
                <p className="text-xs text-steel-400 leading-relaxed">
                  {story.completionVotes.length} vote{story.completionVotes.length === 1 ? '' : 's'} cast. The host writes the final call.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleVote()}
                  className="btn-watch w-full !text-xs"
                >
                  {myVote ? 'Withdraw vote' : 'Vote to finish'}
                </button>
              </section>
            )}

            {story.isHost && (
              <section className="panel-watch p-5 space-y-3 border-gold-500/25">
                <h2 className="font-display text-base tracking-wide text-gold-400">Host desk</h2>
                <div className="space-y-2">
                  {story.status === 'open' && (
                    <button type="button" disabled={busy} onClick={() => void handleHostAction('start')} className="btn-watch w-full !justify-start !text-xs">
                      Start active play
                    </button>
                  )}
                  {!isClosed && (
                    <button type="button" disabled={busy} onClick={() => void handleHostAction('complete')} className="btn-amber w-full !justify-start !text-xs">
                      <CheckCircle2 className="h-4 w-4" /> Finish with finale
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => void handleHostAction('clone')} className="btn-watch w-full !justify-start !text-xs">
                    <Copy className="h-4 w-4 text-gold-400" /> Clone for a fresh cast
                  </button>
                  {story.status !== 'archived' && (
                    <button type="button" disabled={busy} onClick={() => void handleHostAction('archive')} className="btn-watch w-full !justify-start !text-xs">
                      <Archive className="h-4 w-4 text-steel-400" /> Archive chronicle
                    </button>
                  )}
                  {!confirmRestart ? (
                    <button type="button" disabled={busy} onClick={() => setConfirmRestart(true)} className="btn-watch w-full !justify-start !text-xs !border-red-500/35 !text-red-200">
                      <RotateCcw className="h-4 w-4" /> Restart story…
                    </button>
                  ) : (
                    <div className="p-3.5 border border-red-500/40 bg-red-950/40 space-y-2.5 text-xs text-red-100">
                      <p>Clear chapters back to the opening scene while keeping the world and cast?</p>
                      <div className="flex gap-2">
                        <button type="button" disabled={busy} onClick={() => void handleHostAction('restart')} className="flex-1 min-h-[40px] bg-red-700 hover:bg-red-600 text-white font-medium">
                          Restart
                        </button>
                        <button type="button" onClick={() => setConfirmRestart(false)} className="flex-1 min-h-[40px] border border-red-400/40">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {story.isPrivate && (
                  <div className="pt-3 border-t border-night-600 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs uppercase tracking-wider text-steel-400">Invite codes</span>
                      <button type="button" disabled={busy} onClick={() => void handleHostAction('invite')} className="text-xs text-gold-400 hover:text-gold-300 min-h-[36px]">
                        + Generate
                      </button>
                    </div>
                    {invites.map((inv) => (
                      <div key={inv.id} className="text-xs bg-night-950 border border-night-600 px-3 py-2 flex items-center justify-between">
                        <code className="text-gold-300 break-all mr-2">{inv.code}</code>
                        <span className="text-steel-400">{inv.uses}/{inv.maxUses}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
