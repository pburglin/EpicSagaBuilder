// Antique gold etched compass-star crest
export function EventfyMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <circle cx="20" cy="20" r="16.5" stroke="#d4a957" strokeWidth="1" opacity="0.55" />
      <circle cx="20" cy="20" r="12.5" stroke="#d4a957" strokeWidth="0.7" strokeDasharray="2 3" opacity="0.45" />
      <path d="M20 2.5L22.9 17.1L37.5 20L22.9 22.9L20 37.5L17.1 22.9L2.5 20L17.1 17.1L20 2.5Z" stroke="#e0b865" strokeWidth="1.2" fill="#d4a957" fillOpacity="0.22" />
      <path d="M20 8L21.8 18.2L32 20L21.8 21.8L20 32L18.2 21.8L8 20L18.2 18.2L20 8Z" fill="#d4a957" />
      <path d="M10.5 10.5L16.5 16.5M29.5 10.5L23.5 16.5M29.5 29.5L23.5 23.5M10.5 29.5L16.5 23.5" stroke="#d4a957" strokeWidth="0.9" opacity="0.7" />
      <circle cx="20" cy="20" r="2.2" fill="#f8f3e8" />
    </svg>
  );
}
