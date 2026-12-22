import { Link } from 'react-router-dom';
import { Lock, Users } from 'lucide-react';
import type { Story } from '../types';
import { StoryCover } from './StoryCover';

export function StoryCard({
  story,
  showCover = true,
  compact = false,
}: {
  story: Story;
  showCover?: boolean;
  compact?: boolean;
}) {
  const target = story.isJoined ? `/stories/${story.id}/session` : `/stories/${story.id}`;
  const statusNote =
    story.status === 'completed'
      ? 'Finished'
      : story.status === 'archived'
      ? 'Archived'
      : story.characterCount >= story.maxPlayers
      ? 'Full'
      : story.isJoined
      ? 'Joined'
      : `${story.characterCount}/${story.maxPlayers} players`;

  return (
    <Link
      to={target}
      className="group relative block overflow-hidden bg-night-900 border border-night-600/80 hover:border-gold-500/75 transition-colors duration-300"
    >
      {showCover ? (
        <div className={`relative w-full ${compact ? 'aspect-[16/9]' : 'aspect-[16/9]'}`}>
          <StoryCover
            id={story.id}
            title={story.title}
            theme={story.theme}
            variant={story.coverVariant}
            className="w-full h-full"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-night-950 via-night-950/35 to-transparent"
          />
          {story.isPrivate && (
            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 text-[11px] px-2 py-0.5 bg-night-950/85 border border-gold-500/35 text-gold-300">
              <Lock className="h-3 w-3" /> Invite
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg text-parchment-50 group-hover:text-gold-300 transition-colors leading-snug truncate">
                {story.title}
              </h3>
              {!compact && (
                <p className="text-xs text-steel-300 line-clamp-1 mt-0.5">{story.tone}</p>
              )}
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-parchment-200/90 shrink-0 whitespace-nowrap">
              <Users className="h-3.5 w-3.5 text-gold-400" />
              {statusNote}
            </span>
          </div>
        </div>
      ) : (
        <div className="p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-base text-parchment-50 group-hover:text-gold-300 leading-snug">
              {story.title}
            </h3>
            {story.isPrivate && <Lock className="h-3.5 w-3.5 text-gold-400 shrink-0 mt-1" />}
          </div>
          <p className="text-xs text-steel-400 line-clamp-2">{story.mainQuest}</p>
          <div className="text-xs text-gold-400/90 flex items-center gap-1.5 pt-1">
            <Users className="h-3.5 w-3.5" />
            {statusNote}
          </div>
        </div>
      )}
    </Link>
  );
}
