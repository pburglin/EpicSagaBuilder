import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Feather, Users } from 'lucide-react';
import { Layout } from '../components/Layout';
import { HeroLandscape } from '../components/HeroLandscape';
import { StoryCard } from '../components/StoryCard';
import { StoryCover } from '../components/StoryCover';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import type { Story } from '../types';

export default function Home() {
  const { user, openAuthModal } = useAuth();
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listStories({ filter: 'all' })
      .then((res) => {
        if (active) setStories(res.stories);
      })
      .catch(() => {
        if (active) setStories([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const resumableStory =
    stories.find((s) => s.isJoined && (s.status === 'active' || s.status === 'open')) ||
    stories.find((s) => s.status === 'active') ||
    stories[0] ||
    null;

  const shelf = stories.filter((s) => s.id !== resumableStory?.id).slice(0, 3);

  return (
    <Layout>
      {/* Atmospheric Illustrated Hero */}
      <section className="relative bg-forest-900 text-ivory-50 overflow-hidden border-b border-forest-700/60">
        <div className="absolute inset-0 opacity-95">
          <HeroLandscape className="w-full h-full object-cover" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 sm:pt-16 sm:pb-24">
          <div className="max-w-2xl">
            <p className="text-xs uppercase tracking-[0.22em] text-copper-400 font-medium mb-3">
              Collaborative Fantasy Novel
            </p>
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold leading-[1.1] tracking-tight text-ivory-50">
              Write your character’s intention. Let the world answer back.
            </h1>
            <p className="mt-4 text-base sm:text-lg text-ivory-200 leading-relaxed max-w-xl">
              Friends gather around a shared living book. Every choice leaves a mark, the narrator
              keeps continuity and tension alive, and finished sagas become readable editions.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {resumableStory ? (
                <Link
                  to={resumableStory.isJoined ? `/stories/${resumableStory.id}/session` : `/stories/${resumableStory.id}`}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-sm font-medium transition-colors"
                >
                  <BookOpen className="h-4 w-4" />
                  {resumableStory.isJoined ? 'Resume last scene' : 'Open featured adventure'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  to="/stories/new"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-copper-500 hover:bg-copper-600 text-ivory-50 text-sm font-medium transition-colors"
                >
                  <Feather className="h-4 w-4" />
                  Start a story
                </Link>
              )}
              {!user ? (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-ivory-200/40 bg-forest-950/45 hover:bg-forest-900/70 text-ivory-100 text-sm transition-colors"
                >
                  Try a demo author
                </button>
              ) : (
                <Link
                  to="/stories/new"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-ivory-200/40 bg-forest-950/45 hover:bg-forest-900/70 text-ivory-100 text-sm transition-colors"
                >
                  <Feather className="h-4 w-4 text-copper-400" />
                  Start a new book
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-12">
        {/* Resumable Featured Adventure */}
        {loading ? (
          <div className="h-48 rounded-md bg-ivory-200 border border-ivory-300 animate-pulse" aria-label="Loading stories" />
        ) : resumableStory ? (
          <section aria-labelledby="featured-heading">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <h2 id="featured-heading" className="font-editorial text-2xl font-semibold text-forest-900">
                {resumableStory.isJoined ? 'Continue your chronicle' : 'Open on the reading desk'}
              </h2>
              <Link to="/stories" className="text-sm text-copper-700 hover:text-forest-900 font-medium inline-flex items-center gap-1">
                Browse full shelf <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 bg-ivory-50 border border-ivory-300 rounded-md overflow-hidden">
              <div className="md:col-span-5">
                <StoryCover
                  title={resumableStory.title}
                  theme={resumableStory.theme}
                  variant={resumableStory.coverVariant}
                  className="w-full h-52 md:h-full min-h-[210px]"
                />
              </div>
              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-copper-700 font-medium mb-2">
                    <span>{resumableStory.tone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-ink-500">
                      <Users className="h-3.5 w-3.5" />
                      {resumableStory.characterCount}/{resumableStory.maxPlayers} seated
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-ink-500">Round {resumableStory.round}</span>
                  </div>
                  <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-ink-900 mb-2">
                    {resumableStory.title}
                  </h3>
                  <p className="text-sm text-ink-700 leading-relaxed mb-3">
                    {resumableStory.mainQuest}
                  </p>
                  <p className="font-editorial italic text-sm text-ink-500 border-l-2 border-copper-400 pl-3 line-clamp-2">
                    “{resumableStory.lastSnippet}…”
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    to={resumableStory.isJoined ? `/stories/${resumableStory.id}/session` : `/stories/${resumableStory.id}`}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium transition-colors"
                  >
                    {resumableStory.isJoined ? 'Jump to last scene' : 'Inspect story'}
                    <ArrowRight className="h-4 w-4 text-copper-400" />
                  </Link>
                  {!resumableStory.isJoined && resumableStory.characterCount < resumableStory.maxPlayers && resumableStory.status !== 'completed' && (
                    <Link
                      to={`/stories/${resumableStory.id}/create-character`}
                      className="text-sm text-forest-800 hover:text-copper-700 font-medium underline underline-offset-4"
                    >
                      Take an open seat
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Small Discoverable Shelf */}
        <section aria-labelledby="shelf-heading">
          <div className="flex items-baseline justify-between gap-4 mb-4">
            <h2 id="shelf-heading" className="font-editorial text-2xl font-semibold text-forest-900">
              On the shelf
            </h2>
            <Link to="/stories" className="text-sm text-copper-700 hover:text-forest-900 font-medium">
              All adventures
            </Link>
          </div>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-72 rounded-md bg-ivory-200 border border-ivory-300 animate-pulse" />
              ))}
            </div>
          ) : shelf.length === 0 ? (
            <div className="bg-ivory-50 border border-ivory-300 rounded-md p-8 text-center">
              <p className="font-editorial text-lg text-ink-700">The shelf is quiet for now.</p>
              <Link to="/stories/new" className="inline-block mt-3 text-sm font-medium text-copper-700 underline underline-offset-4">
                Write the opening chapter of a new story
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {shelf.map((story) => (
                <StoryCard key={story.id} story={story} />
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
