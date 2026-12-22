import { Link } from 'react-router-dom';
import { Users, Lock, Clock, BookOpen } from 'lucide-react';
import type { Story } from '../types';
import { StoryCover } from './StoryCover';

const STATUS_LABEL: Record<Story['status'], string> = {
  open: 'Open Seat',
  active: 'In Progress',
  completed: 'Finished Book',
  archived: 'Archived',
};

const STATUS_CLASS: Record<Story['status'], string> = {
  open: 'bg-forest-100 text-forest-900 border-forest-600/30',
  active: 'bg-copper-100 text-copper-700 border-copper-500/30',
  completed: 'bg-ivory-200 text-ink-700 border-ivory-400',
  archived: 'bg-ivory-200 text-ink-500 border-ivory-300',
};

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.round(diff / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

export function StoryCard({ story, showCover = true }: { story: Story; showCover?: boolean }) {
  const target = story.isJoined ? `/stories/${story.id}/session` : `/stories/${story.id}`;

  return (
    <Link
      to={target}
      className="group flex flex-col bg-ivory-50 border border-ivory-300 rounded-md overflow-hidden hover:border-copper-500/70 transition-colors"
    >
      {showCover && (
        <div className="relative">
          <StoryCover
            title={story.title}
            theme={story.theme}
            variant={story.coverVariant}
            className="w-full h-40"
          />
          <span
            className={`absolute top-2.5 left-2.5 text-[11px] font-medium px-2 py-0.5 rounded border ${STATUS_CLASS[story.status]}`}
          >
            {STATUS_LABEL[story.status]}
          </span>
          {story.isPrivate && (
            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-forest-950/85 text-ivory-100">
              <Lock className="h-3 w-3 text-copper-400" /> Private
            </span>
          )}
        </div>
      )}

      <div className="p-4 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2 text-xs text-copper-700 mb-1">
          <span className="truncate">{story.tone}</span>
          <span className="inline-flex items-center gap-1 text-ink-500 shrink-0">
            <Clock className="h-3 w-3" /> {relativeTime(story.lastActivityAt)}
          </span>
        </div>

        <h3 className="font-editorial text-lg font-semibold text-ink-900 group-hover:text-forest-800 leading-snug mb-1.5">
          {story.title}
        </h3>

        <p className="text-sm text-ink-600 line-clamp-2 mb-3 flex-1">
          {story.mainQuest}
        </p>

        <div className="pt-2.5 border-t border-ivory-200 flex items-center justify-between text-xs text-ink-500">
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-forest-700" />
            {story.characterCount}/{story.maxPlayers} authors
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-forest-800 group-hover:text-copper-700">
            <BookOpen className="h-3.5 w-3.5" />
            {story.isJoined
              ? 'Resume'
              : story.status === 'completed'
              ? 'Read book'
              : 'Inspect'}
          </span>
        </div>
      </div>
    </Link>
  );
}
