import { useState } from 'react';

interface ImageProps {
  src?: string;
  alt: string;
  title?: string;
  className: string;
  fallbackClassName?: string;
}

function colorFor(seed: string) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return `hsl(${(hash >>> 0) % 360} 42% 45%)`;
}

// Reset failure state when the URL changes, including when returning to a prior URL.
export default function FallbackImage(props: ImageProps) {
  const src = typeof props.src === 'string' ? props.src.trim() : '';
  return <ImageAttempt key={src} {...props} src={src} />;
}

function ImageAttempt({ src, alt, title, className, fallbackClassName = '' }: ImageProps) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        role="img"
        aria-label={alt}
        title={title}
        className={`block shrink-0 ${className} ${fallbackClassName}`}
        style={{ backgroundColor: colorFor(src || alt) }}
      />
    );
  }

  return (
    <img src={src} alt={alt} title={title} className={className}
      onError={() => setFailed(true)} />
  );
}
