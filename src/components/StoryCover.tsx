import { useState } from 'react';
import type { StoryTheme } from '../types';
import { getStoryArtUrl } from '../lib/artwork';
import { hashToColor } from '../lib/hashColor';

interface StoryCoverProps {
  id?: string;
  title: string;
  theme?: StoryTheme | string;
  variant?: string;
  className?: string;
  objectPosition?: string;
}

export function StoryCover({
  id = '',
  title,
  theme = 'maritime',
  variant = '',
  className = 'w-full h-44',
  objectPosition = 'center center',
}: StoryCoverProps) {
  const [failed, setFailed] = useState(false);
  const src = getStoryArtUrl({ id, coverVariant: variant, theme: (theme as StoryTheme) || 'maritime' });
  const fallbackBg = hashToColor(`${theme}-${variant}-${title}`);

  return (
    <div className={`relative overflow-hidden bg-night-900 ${className}`} style={{ backgroundColor: fallbackBg }}>
      {!failed ? (
        <img
          src={src}
          alt={title}
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
          style={{ objectPosition }}
        />
      ) : (
        <div
          role="img"
          aria-label={title}
          className="w-full h-full flex items-center justify-center p-4 text-center"
          style={{ backgroundColor: fallbackBg }}
        >
          <span className="font-display text-sm tracking-widest text-parchment-100/90 uppercase">{title}</span>
        </div>
      )}
    </div>
  );
}
