import { cloud } from '../lib/cloud';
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
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
        <div className="border-b border-night-600/80 pb-5">
          <h1 className="font-display text-3xl sm:text-4xl text-parchment-50">Rankings</h1>
          <p className="font-prose text-lg text-steel-300 mt-1">
            Authors ordered by karma earned from fellow players.
          </p>
        </div>

        {loading ? (
          <div className="h-56 bg-night-900 border border-night-700 animate-pulse" />
        ) : (
          <div className="panel-watch overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-night-950/90 text-xs uppercase tracking-wider text-steel-400 border-b border-night-600">
                  <tr>
                    <th className="px-4 py-3.5 font-medium">Rank</th>
                    <th className="px-4 py-3.5 font-medium">Player</th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      <span className="inline-flex items-center gap-1.5"><Award className="h-3.5 w-3.5 text-gold-400" /> Karma</span>
                    </th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      <span className="inline-flex items-center gap-1.5"><Feather className="h-3.5 w-3.5 text-steel-300" /> Moves</span>
                    </th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      <span className="inline-flex items-center gap-1.5"><BookOpen className="h-3.5 w-3.5 text-steel-300" /> Finished</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-night-700/80">
                  {entries.map((entry, idx) => (
                    <tr key={entry.userId} className="hover:bg-night-850/70 transition-colors">
                      <td className="px-4 py-4 font-display text-lg text-gold-400 w-16">{idx + 1}</td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <FallbackImage alt={entry.displayName} seed={entry.handle} className="w-9 h-9 rounded-full" />
                          <div>
                            <div className="font-medium text-parchment-100">{entry.displayName}</div>
                            <div className="text-xs text-steel-400">{cloud ? 'Author' : entry.isDemo ? 'Demo player' : 'Guest player'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-gold-300">{entry.karma}</td>
                      <td className="px-4 py-4 text-right text-steel-200">{entry.actionsPenned}</td>
                      <td className="px-4 py-4 text-right text-steel-200">{entry.storiesCompleted}</td>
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
