import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Plus } from 'lucide-react';
import { Layout } from '../components/Layout';
import { StoryCard } from '../components/StoryCard';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Story } from '../types';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'active', label: 'In play' },
  { id: 'completed', label: 'Finished' },
  { id: 'mine', label: 'Mine' },
  { id: 'archived', label: 'Archived' },
];

export default function Stories() {
  const { user } = useAuth();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listStories({ filter, q: query, includeArchived: filter === 'archived' })
      .then((res) => {
        if (active) setStories(res.stories);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load adventures.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, query, user]);

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-night-600/80">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl tracking-[0.04em] text-parchment-50">
              Adventures
            </h1>
            <p className="font-prose text-lg text-steel-300 mt-1">
              Open tables waiting for a player, tales in motion, and finished books.
            </p>
          </div>
          <Link to="/stories/new" className="btn-amber shrink-0">
            <Plus className="h-4 w-4" />
            New chronicle
          </Link>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div role="tablist" aria-label="Filter adventures" className="flex flex-wrap gap-1 border-b border-night-700 md:border-b-0">
            {FILTERS.map((f) => {
              const disabled = f.id === 'mine' && !user;
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={disabled}
                  onClick={() => setFilter(f.id)}
                  className={`min-h-[44px] px-3.5 text-sm border-b-2 transition-colors ${
                    active
                      ? 'border-gold-500 text-parchment-50 font-medium'
                      : 'border-transparent text-steel-400 hover:text-parchment-100 disabled:opacity-35'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <label className="relative block w-full md:w-72">
            <span className="sr-only">Search adventures</span>
            <Search className="h-4 w-4 text-steel-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title or quest…"
              className="w-full min-h-[44px] pl-10 pr-3.5 bg-night-900 border border-night-600 text-sm text-parchment-100 placeholder:text-steel-500 focus:border-gold-500"
            />
          </label>
        </div>

        {error && (
          <div role="alert" className="p-4 border border-red-500/40 bg-red-950/50 text-sm text-red-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="aspect-[16/9] bg-night-900 border border-night-700 animate-pulse" />
            ))}
          </div>
        ) : stories.length === 0 ? (
          <div className="panel-watch p-12 text-center space-y-3">
            <p className="font-display text-xl text-parchment-100">Nothing matches this view</p>
            <p className="text-sm text-steel-400">Clear your search or start a new chronicle.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {stories.map((story) => (
              <StoryCard key={story.id} story={story} showCover={user ? user.showImages : true} />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
