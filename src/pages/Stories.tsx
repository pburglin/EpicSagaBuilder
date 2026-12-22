import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feather, Search } from 'lucide-react';
import { Layout } from '../components/Layout';
import { StoryCard } from '../components/StoryCard';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import type { Story } from '../types';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open Seats' },
  { id: 'active', label: 'In Progress' },
  { id: 'completed', label: 'Finished Books' },
  { id: 'mine', label: 'My Library' },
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
        if (active) setError(err instanceof Error ? err.message : 'Unable to load stories');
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
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-ivory-300 pb-5">
          <div>
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
              Adventure Shelf
            </h1>
            <p className="text-sm text-ink-600 mt-1">
              Discover open tables, resume active tales, or read completed editions.
            </p>
          </div>
          <Link
            to="/stories/new"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-forest-900 hover:bg-forest-800 text-ivory-50 text-sm font-medium shrink-0 transition-colors"
          >
            <Feather className="h-4 w-4 text-copper-400" />
            Create story
          </Link>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div role="tablist" aria-label="Filter stories" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => {
              const disabled = f.id === 'mine' && !user;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.id}
                  disabled={disabled}
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                    filter === f.id
                      ? 'bg-forest-900 text-ivory-50 border-forest-900'
                      : 'bg-ivory-50 text-ink-700 border-ivory-300 hover:border-copper-500 disabled:opacity-40'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <label className="relative block w-full md:w-72">
            <span className="sr-only">Search adventures</span>
            <Search className="h-4 w-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, quest, or tone…"
              className="w-full pl-9 pr-3 py-1.5 rounded border border-ivory-300 bg-white text-sm text-ink-900 placeholder:text-ink-400"
            />
          </label>
        </div>

        {error && (
          <div role="alert" className="p-4 rounded border border-red-200 bg-red-50 text-sm text-red-900">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-72 rounded-md bg-ivory-200 border border-ivory-300 animate-pulse" />
            ))}
          </div>
        ) : stories.length === 0 ? (
          <div className="bg-ivory-50 border border-ivory-300 rounded-md p-10 text-center space-y-2">
            <p className="font-editorial text-xl text-ink-800">No stories match this view.</p>
            <p className="text-sm text-ink-500">
              Try another filter, or open a blank ledger of your own.
            </p>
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
