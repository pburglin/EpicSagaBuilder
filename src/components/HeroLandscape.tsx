// Original layered atmospheric landscape illustration with a tiny traveler for scale.
export function HeroLandscape({ className = 'w-full h-full' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 420"
      preserveAspectRatio="xMidYMax slice"
      className={className}
      role="img"
      aria-label="Layered misty mountains and pine valley with a solitary traveler holding a copper lantern"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#142822" />
          <stop offset="55%" stopColor="#213d34" />
          <stop offset="100%" stopColor="#35584c" />
        </linearGradient>
        <radialGradient id="moonGlow" cx="76%" cy="28%" r="28%">
          <stop offset="0%" stopColor="#f7ebd2" stopOpacity="0.48" />
          <stop offset="45%" stopColor="#d9b382" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#142822" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="mistBand" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8decb" stopOpacity="0" />
          <stop offset="50%" stopColor="#e8decb" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#e8decb" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="1200" height="420" fill="url(#skyGrad)" />
      <rect width="1200" height="420" fill="url(#moonGlow)" />

      {/* Subtle stars */}
      <g fill="#f5ead4" opacity="0.55">
        <circle cx="140" cy="64" r="1.1" />
        <circle cx="290" cy="48" r="1.3" />
        <circle cx="460" cy="78" r="0.9" />
        <circle cx="620" cy="42" r="1.1" />
        <circle cx="710" cy="88" r="0.8" />
        <circle cx="1010" cy="56" r="1.2" />
        <circle cx="1120" cy="96" r="0.9" />
        <circle cx="88" cy="112" r="0.8" />
        <circle cx="520" cy="126" r="0.7" />
      </g>

      {/* Pale moon disc */}
      <circle cx="912" cy="114" r="34" fill="#f3e7ce" opacity="0.92" />
      <circle cx="922" cy="108" r="29" fill="#213d34" opacity="0.24" />

      {/* Far mountain ridge */}
      <path
        d="M0 245 L145 178 L270 218 L430 142 L585 206 L740 162 L900 212 L1065 150 L1200 198 L1200 420 L0 420 Z"
        fill="#27463c"
      />

      {/* Mid misty ridge */}
      <rect x="0" y="190" width="1200" height="100" fill="url(#mistBand)" />
      <path
        d="M0 285 L120 236 L250 264 L390 206 L530 258 L690 214 L840 266 L995 224 L1120 256 L1200 236 L1200 420 L0 420 Z"
        fill="#1c352d"
      />

      {/* Copper-lit horizon river */}
      <path
        d="M540 315 C640 308 750 325 880 312 C980 302 1080 320 1200 314 L1200 330 C1060 336 960 318 850 330 C720 344 610 326 520 332 Z"
        fill="#c98254"
        opacity="0.22"
      />

      {/* Foreground sloping hills */}
      <path
        d="M0 326 C180 286 350 302 520 334 C720 370 960 326 1200 350 L1200 420 L0 420 Z"
        fill="#132520"
      />
      <path
        d="M0 368 C220 338 410 372 640 374 C860 376 1020 348 1200 368 L1200 420 L0 420 Z"
        fill="#0d1b17"
      />

      {/* Winding ridge path */}
      <path
        d="M170 420 C215 390 250 374 282 356 C305 344 316 334 338 332"
        stroke="#c98254"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.32"
        fill="none"
      />

      {/* Pine silhouettes left */}
      <g fill="#0c1915">
        <path d="M52 365 L64 318 L76 365 Z" />
        <path d="M74 368 L88 302 L102 368 Z" />
        <path d="M98 372 L108 328 L118 372 Z" />
        <path d="M1070 366 L1084 312 L1098 366 Z" />
        <path d="M1094 370 L1110 296 L1126 370 Z" />
        <path d="M1120 374 L1132 322 L1144 374 Z" />
      </g>

      {/* Distant tower silhouette on mid-right ridge */}
      <g fill="#162b24" opacity="0.85">
        <rect x="768" y="196" width="12" height="34" />
        <path d="M765 198 L774 182 L783 198 Z" />
        <rect x="772.5" y="205" width="3" height="5" fill="#d9925f" opacity="0.9" />
      </g>

      {/* Tiny solitary traveler with copper lantern for scale */}
      <g transform="translate(308, 326)">
        <circle cx="9" cy="11" r="14" fill="#c98254" opacity="0.16" />
        <path d="M2 18 L5.2 6.5 L8.8 18 Z" fill="#0b1512" />
        <circle cx="5.2" cy="4.4" r="1.9" fill="#0b1512" />
        <line x1="7.4" y1="8.5" x2="10.2" y2="10.2" stroke="#0b1512" strokeWidth="1" />
        <circle cx="10.4" cy="11.2" r="1.5" fill="#f3b67a" />
      </g>
    </svg>
  );
}
