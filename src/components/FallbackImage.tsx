import { useState } from 'react';
import { hashToColor } from '../lib/hashColor';

interface FallbackImageProps {
  src?: string | null;
  alt: string;
  seed: string;
  className?: string;
  label?: string;
}

export function FallbackImage({ src, alt, seed, className = 'w-10 h-10 rounded-full', label }: FallbackImageProps) {
  const [failed, setFailed] = useState(false);
  const bg = hashToColor(src || seed || alt);
  const initials = (label || alt || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center font-display font-semibold text-parchment-50 border border-gold-500/40 select-none shrink-0 ${className}`}
        style={{ backgroundColor: bg }}
      >
        <span className="text-xs tracking-wider">{initials}</span>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden border border-gold-500/35 shrink-0 ${className}`}
      style={{ backgroundColor: bg }}
    >
      <img
        src={src}
        alt={alt}
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}
