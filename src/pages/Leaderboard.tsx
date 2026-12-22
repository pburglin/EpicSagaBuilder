import { useEffect, useState } from 'react';
import { Award, Feather, BookOpen } from 'lucide-react';
import { Layout } from '../components/Layout';
import { FallbackImage } from '../components/FallbackImage';
import { api } from '../lib/api';
import type { LeaderboardEntry } from '../types';

export default function Leaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getLeaderboard()
      .then((res) => setEntries(res.entries))
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="border-b border-ivory-300 pb-4">
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-forest-900">
            Author Rankings
          </h1>
          <p className="text-sm text-ink-600 mt-1">
            Recognition earned from peers’ karma votes, actions penned, and completed sagas.
          </p>
        </div>

        {loading ? (
          <div className="h-56 rounded-md bg-ivory-200 animate-pulse" />
        ) : (
          <div className="bg-ivory-50 border border-ivory-300 rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-ivory-200/70 text-xs uppercase tracking-wider text-ink-600 border-b border-ivory-300">
                  <tr>
                    <th className="px-4 py-3 font-medium">Rank</th>
                    <th className="px-4 py-3 font-medium">Author</th>
                    <th className="px-4 py-3 font-medium text-right">
                      <span className="inline-flex items-center gap-1"><Award className="h-3.5 w-3.5 text-copper-600" /> Karma</span>
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      <span className="inline-flex items-center gap-1"><Feather className="h-3.5 w-3.5 text-forest-700" /> Actions</span>
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      <span className="inline-flex items-center gap-1"><BookOpen className="h-3.5 w-3.5 text-forest-700" /> Finished</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200">
                  {entries.map((entry, idx) => (
                    <tr key={entry.userId} className="hover:bg-ivory-100/70">
                      <td className="px-4 py-3 font-editorial text-lg text-copper-700 font-semibold w-14">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <FallbackImage alt={entry.displayName} seed={entry.handle} className="w-9 h-9 rounded-full" />
                          <div>
                            <div className="font-medium text-ink-900">{entry.displayName}</div>
                            <div className="text-xs text-ink-500">
                              @{entry.handle}{entry.isDemo ? ' · Demo' : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-copper-700">{entry.karma}</td>
                      <td className="px-4 py-3 text-right text-ink-700">{entry.actionsPenned}</td>
                      <td className="px-4 py-3 text-right text-ink-700">{entry.storiesCompleted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
