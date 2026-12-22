export function EventfyMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M5 10.2C8.8 8.8 13.7 9.2 18 12C22.3 9.2 27.2 8.8 31 10.2V26.2C27.2 24.8 22.3 25.2 18 28C13.7 25.2 8.8 24.8 5 26.2V10.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M18 12V28"
        stroke="#c98254"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M9.5 15H14.5M9.5 18.5H14.5M9.5 22H13.5M21.5 15H26.5M21.5 18.5H26.5M21.5 22H25.5"
        stroke="#c98254"
        strokeWidth="1.15"
        strokeLinecap="round"
        opacity="0.9"
      />
      <circle cx="18" cy="7.2" r="1.4" fill="#c98254" />
    </svg>
  );
}
