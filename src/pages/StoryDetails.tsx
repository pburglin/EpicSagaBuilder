import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Copy,
  Archive,
  RotateCcw,
  Lock,
  Users,
  Vote,
  KeyRound,
  UserPlus,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { StoryCover } from '../components/StoryCover';
import { FallbackImage } from '../components/FallbackImage';
import { api, ApiError } from '../lib/api';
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
        setError(err instanceof Error ? err.message : 'Unable to load story');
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
      setNotice('Invitation accepted. Opening the chronicle…');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid invite code');
    } finally {
      setBusy(false);
    }
  };

  const handleHostAction = async (action: 'start' | 'complete' | 'clone' | 'archive' | 'restart' | 'invite') => {
    if (!id) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (action === 'start') {
        const res = await api.startStory(id);
        setStory(res.story);
        setNotice('Story is now active.');
      } else if (action === 'complete') {
        const res = await api.completeStory(id);
        setStory(res.story);
        setNotice('Finale written. This story is now a read-only finished book.');
      } else if (action === 'clone') {
        const res = await api.cloneStory(id);
        navigate(`/stories/${res.story.id}`);
        return;
      } else if (action === 'archive') {
        const res = await api.archiveStory(id);
        setStory(res.story);
        setNotice('Story moved to the archive.');
      } else if (action === 'restart') {
        const res = await api.restartStory(id);
        setStory(res.story);
        setConfirmRestart(false);
        setNotice('Story restarted with the original setup and cast preserved.');
      } else if (action === 'invite') {
        const res = await api.createInvite(id);
        setInvites((prev) => [...prev, res.invite]);
        setNotice(`Invite code created: ${res.invite.code}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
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
      setError(err instanceof Error ? err.message : 'Unable to record vote');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
          <div className="h-64 rounded-md bg-ivory-200 border border-ivory-300 animate-pulse" />
        </div>
      </Layout>
    );
  }

  if (privateLocked) {
    return (
      <Layout>
        <div className="max-w-md mx-auto px-4 sm:px-6 py-16">
          <div className="bg-ivory-50 border border-ivory-300 rounded-md p-6 sm:p-8 space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-forest-900 text-copper-400 flex items-center justify-center">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-forest-900">
              Private Chronicle
            </h1>
            <p className="text-sm text-ink-600 leading-relaxed">
              This story requires an invitation code to read or take a seat.
              {!user && ' Sign in first so your access is saved to your local account.'}
            </p>
            {error && (
              <div role="alert" className="text-sm text-red-900 bg-red-50 border border-red-200 rounded px-3 py-2 text-left">
                {error}
              </div>
            )}
            <form onSubmit={(e) => void handleUnlock(e)} className="space-y-3 text-left">
              <label htmlFor="invite-code" className="block text-xs font-medium text-ink-700 uppercase tracking-wider">
                Invitation Code
              </label>
              <input
                id="invite-code"
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="e.g. SALTVAULT-26"
                required
                className="w-full px-3 py-2 rounded border border-ivory-400 bg-white text-sm tracking-wider uppercase"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4 text-copper-400" />
                Unlock story
              </button>
            </form>
            {!user && (
              <button
                type="button"
                onClick={openAuthModal}
                className="text-sm text-copper-700 underline underline-offset-4"
              >
                Sign in with a demo account
              </button>
            )}
            <div>
              <Link to="/stories" className="text-xs text-ink-500 hover:text-ink-900">
                Back to shelf
              </Link>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  if (!story) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center space-y-4">
          <h1 className="font-editorial text-2xl text-forest-900">Story unavailable</h1>
          <p className="text-sm text-ink-600">{error || 'This chronicle could not be found.'}</p>
          <Link to="/stories" className="inline-block text-sm text-copper-700 underline underline-offset-4">
            Return to shelf
          </Link>
        </div>
      </Layout>
    );
  }

  const isFull = characters.length >= story.maxPlayers;
  const isClosed = story.status === 'completed' || story.status === 'archived';
  const myVote = Boolean(user && story.completionVotes.includes(user.id));

  return (
    <Layout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <Link to="/stories" className="inline-flex items-center gap-1.5 text-sm text-ink-600 hover:text-forest-900">
          <ArrowLeft className="h-4 w-4" /> Back to shelf
        </Link>

        {error && (
          <div role="alert" className="p-3.5 rounded border border-red-200 bg-red-50 text-sm text-red-900">
            {error}
          </div>
        )}
        {notice && (
          <div role="status" className="p-3.5 rounded border border-forest-600/30 bg-forest-100 text-sm text-forest-900">
            {notice}
          </div>
        )}

        <div className="bg-ivory-50 border border-ivory-300 rounded-md overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-5">
              <StoryCover title={story.title} theme={story.theme} variant={story.coverVariant} className="w-full h-56 md:h-full min-h-[240px]" />
            </div>
            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
                  <span className="px-2 py-0.5 rounded bg-forest-100 text-forest-900 font-medium capitalize">
                    {story.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-copper-100 text-copper-700 font-medium">
                    {story.tone}
                  </span>
                  {story.isPrivate && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-forest-900 text-ivory-100">
                      <Lock className="h-3 w-3 text-copper-400" /> Private
                    </span>
                  )}
                  <span className="text-ink-500">Hosted by {story.hostName}</span>
                </div>
                <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-ink-900 mb-3">
                  {story.title}
                </h1>
                <p className="text-sm text-ink-700 leading-relaxed mb-4">{story.premise}</p>
                <div className="border-l-2 border-copper-500 pl-3.5 py-0.5">
                  <p className="text-xs uppercase tracking-wider text-copper-700 font-medium">Main Quest</p>
                  <p className="font-editorial text-base text-ink-900 mt-0.5">{story.mainQuest}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {story.isJoined || isClosed ? (
                  <Link
                    to={`/stories/${story.id}/session`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium transition-colors"
                  >
                    <BookOpen className="h-4 w-4 text-copper-400" />
                    {isClosed ? 'Read finished book' : 'Enter reading view'}
                  </Link>
                ) : !isFull ? (
                  <Link
                    to={`/stories/${story.id}/create-character`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-sm font-medium transition-colors"
                  >
                    <UserPlus className="h-4 w-4" />
                    Take a seat ({characters.length}/{story.maxPlayers})
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded bg-ivory-200 border border-ivory-300 text-sm text-ink-600">
                    Table is full ({characters.length}/{story.maxPlayers})
                  </span>
                )}
                {!story.isJoined && !isClosed && (
                  <Link
                    to={`/stories/${story.id}/session`}
                    className="text-sm text-forest-800 hover:text-copper-700 font-medium underline underline-offset-4"
                  >
                    Read so far
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Cast & Table Notes */}
          <div className="lg:col-span-2 space-y-6">
            <section className="bg-ivory-50 border border-ivory-300 rounded-md p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-editorial text-xl font-semibold text-forest-900 flex items-center gap-2">
                  <Users className="h-4 w-4 text-copper-600" /> Cast ({characters.length}/{story.maxPlayers})
                </h2>
                <span className="text-xs text-ink-500">Round {story.round}</span>
              </div>
              {characters.length === 0 ? (
                <p className="text-sm text-ink-500 italic">No authors have seated a character yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {characters.map((char) => (
                    <div key={char.id} className="p-3 rounded border border-ivory-200 bg-ivory-100/70 flex items-start gap-3">
                      <FallbackImage
                        src={char.portraitUrl}
                        alt={char.name}
                        seed={char.portraitSeed}
                        className="w-10 h-10 rounded-full"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-ink-900 truncate">{char.name}</p>
                        <p className="text-xs text-copper-700">
                          {char.ancestry} {char.roleClass}
                        </p>
                        {char.motivation && (
                          <p className="text-xs text-ink-600 mt-1 line-clamp-2">{char.motivation}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-ivory-50 border border-ivory-300 rounded-md p-6 space-y-3">
              <h2 className="font-editorial text-xl font-semibold text-forest-900">World &amp; Table Notes</h2>
              {story.storyMechanics && (
                <p className="text-sm text-ink-700 leading-relaxed">{story.storyMechanics}</p>
              )}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-ivory-200">
                <div>
                  <dt className="uppercase tracking-wider text-ink-500">Visual Style</dt>
                  <dd className="text-ink-800 font-medium mt-0.5">{story.imageStyle}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-ink-500">Allowed Classes</dt>
                  <dd className="text-ink-800 mt-0.5">{story.allowedClasses.join(', ')}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-ink-500">Allowed Ancestries</dt>
                  <dd className="text-ink-800 mt-0.5">{story.allowedAncestries.join(', ')}</dd>
                </div>
                <div>
                  <dt className="uppercase tracking-wider text-ink-500">Activity</dt>
                  <dd className="text-ink-800 mt-0.5">{story.messageCount} entries recorded</dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Participation & Host Controls */}
          <div className="space-y-4">
            {!isClosed && (story.isJoined || story.isHost) && (
              <section className="bg-ivory-50 border border-ivory-300 rounded-md p-5 space-y-3">
                <h2 className="font-editorial text-lg font-semibold text-forest-900 flex items-center gap-2">
                  <Vote className="h-4 w-4 text-copper-600" /> Completion Vote
                </h2>
                <p className="text-xs text-ink-600">
                  {story.completionVotes.length} vote{story.completionVotes.length === 1 ? '' : 's'} cast. The host finalizes the ending.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleVote()}
                  className={`w-full py-2 rounded text-sm font-medium border transition-colors ${
                    myVote
                      ? 'bg-copper-100 border-copper-500 text-copper-700'
                      : 'bg-white border-ivory-400 text-ink-800 hover:border-forest-700'
                  }`}
                >
                  {myVote ? 'Withdraw completion vote' : 'Vote to conclude story'}
                </button>
              </section>
            )}

            {story.isHost && (
              <section className="bg-ivory-50 border border-forest-700/30 rounded-md p-5 space-y-3">
                <h2 className="font-editorial text-lg font-semibold text-forest-900">Host Controls</h2>
                <div className="space-y-2">
                  {story.status === 'open' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleHostAction('start')}
                      className="w-full py-2 px-3 rounded border border-ivory-400 bg-white hover:border-forest-700 text-sm text-left flex items-center gap-2"
                    >
                      <BookOpen className="h-4 w-4 text-forest-700" /> Mark story active
                    </button>
                  )}
                  {!isClosed && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleHostAction('complete')}
                      className="w-full py-2 px-3 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm text-left flex items-center gap-2"
                    >
                      <CheckCircle2 className="h-4 w-4 text-copper-400" /> Complete with finale
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHostAction('clone')}
                    className="w-full py-2 px-3 rounded border border-ivory-400 bg-white hover:border-forest-700 text-sm text-left flex items-center gap-2"
                  >
                    <Copy className="h-4 w-4 text-forest-700" /> Clone for fresh cast
                  </button>
                  {story.status !== 'archived' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleHostAction('archive')}
                      className="w-full py-2 px-3 rounded border border-ivory-400 bg-white hover:border-forest-700 text-sm text-left flex items-center gap-2"
                    >
                      <Archive className="h-4 w-4 text-ink-600" /> Archive story
                    </button>
                  )}
                  {!confirmRestart ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmRestart(true)}
                      className="w-full py-2 px-3 rounded border border-red-200 bg-red-50/70 hover:bg-red-50 text-red-900 text-sm text-left flex items-center gap-2"
                    >
                      <RotateCcw className="h-4 w-4" /> Restart story…
                    </button>
                  ) : (
                    <div className="p-3 rounded border border-red-300 bg-red-50 space-y-2 text-xs text-red-900">
                      <p>Reset transcript to the opening scene while preserving setup and cast?</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleHostAction('restart')}
                          className="flex-1 py-1.5 rounded bg-red-800 text-white font-medium"
                        >
                          Confirm restart
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestart(false)}
                          className="flex-1 py-1.5 rounded border border-red-300 bg-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {story.isPrivate && (
                  <div className="pt-3 border-t border-ivory-300 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium uppercase tracking-wider text-ink-500">Invites</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleHostAction('invite')}
                        className="text-xs text-copper-700 font-medium hover:underline"
                      >
                        + New code
                      </button>
                    </div>
                    {invites.map((inv) => (
                      <div key={inv.id} className="text-xs bg-white border border-ivory-300 rounded px-2.5 py-1.5 flex items-center justify-between gap-2">
                        <code className="font-mono text-forest-900">{inv.code}</code>
                        <span className="text-ink-500">
                          {inv.uses}/{inv.maxUses}
                        </span>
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
