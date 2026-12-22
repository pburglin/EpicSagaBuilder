import type { ReactNode } from 'react';
import type { StoryTheme } from '../types';
import { hashToColor } from '../lib/hashColor';

interface StoryCoverProps {
  title: string;
  theme?: StoryTheme | string;
  variant?: string;
  className?: string;
}

export function StoryCover({ title, theme = 'maritime', variant = '', className = 'w-full h-44' }: StoryCoverProps) {
  const baseBg = hashToColor(`${theme}-${variant}-${title}`);

  const motifs: Record<string, ReactNode> = {
    maritime: (
      <>
        <circle cx="242" cy="52" r="24" fill="#f1e4c9" opacity="0.88" />
        <path d="M0 116 C65 102 125 128 195 112 C255 98 290 118 320 110 L320 180 L0 180 Z" fill="#0e221e" opacity="0.92" />
        <path d="M0 138 C70 128 145 148 220 134 C270 125 295 138 320 132 L320 180 L0 180 Z" fill="#183630" opacity="0.9" />
        <path d="M84 114 L92 58 L108 58 L116 114 Z" fill="#0b1916" />
        <rect x="94" y="48" width="12" height="12" fill="#c98254" opacity="0.9" />
        <circle cx="100" cy="54" r="26" fill="#e6a972" opacity="0.18" />
        <path d="M90 48 L100 36 L110 48 Z" fill="#0b1916" />
      </>
    ),
    highland: (
      <>
        <circle cx="160" cy="58" r="26" fill="#f2e6cf" opacity="0.82" />
        <path d="M0 138 L68 78 L128 118 L208 62 L276 114 L320 92 L320 180 L0 180 Z" fill="#1b302a" opacity="0.92" />
        <path d="M118 118 C142 98 184 98 208 118" stroke="#c98254" strokeWidth="2.4" fill="none" />
        <circle cx="163" cy="60" r="34" stroke="#c98254" strokeWidth="1" fill="none" opacity="0.65" />
        <circle cx="163" cy="60" r="46" stroke="#f2e6cf" strokeWidth="0.7" fill="none" opacity="0.35" strokeDasharray="3 4" />
        <line x1="163" y1="14" x2="163" y2="106" stroke="#f2e6cf" strokeWidth="0.6" opacity="0.3" />
      </>
    ),
    forest: (
      <>
        <ellipse cx="160" cy="96" rx="92" ry="62" fill="#e8decb" opacity="0.12" />
        <path d="M72 180 C72 86 112 34 160 34 C208 34 248 86 248 180" stroke="#c98254" strokeWidth="1.8" fill="none" opacity="0.7" />
        <path d="M100 180 C100 106 126 62 160 62 C194 62 220 106 220 180" stroke="#f2e6cf" strokeWidth="1" fill="none" opacity="0.4" />
        <g fill="#0f231d">
          <path d="M36 180 L54 96 L72 180 Z" />
          <path d="M248 180 L266 92 L284 180 Z" />
          <path d="M158 148 C148 122 140 108 134 94 C150 98 158 112 160 128 C162 112 170 98 186 94 C180 108 172 122 162 148 Z" fill="#c98254" opacity="0.85" />
        </g>
      </>
    ),
    river: (
      <>
        <circle cx="88" cy="56" r="22" fill="#f1e4c9" opacity="0.86" />
        <path d="M0 112 L320 112 L320 180 L0 180 Z" fill="#182e29" opacity="0.88" />
        <path d="M30 140 C68 92 122 92 160 140 C198 92 252 92 290 140" stroke="#d8cbb2" strokeWidth="4" fill="none" opacity="0.6" />
        <path d="M0 140 L320 140" stroke="#c98254" strokeWidth="2" opacity="0.7" />
        <circle cx="160" cy="112" r="5" fill="#f3b67a" />
        <circle cx="160" cy="112" r="18" fill="#f3b67a" opacity="0.2" />
      </>
    ),
    nocturne: (
      <>
        <rect x="114" y="42" width="92" height="114" rx="46" stroke="#c98254" strokeWidth="1.6" fill="#0d1916" opacity="0.85" />
        <circle cx="160" cy="96" r="16" fill="none" stroke="#f2e6cf" strokeWidth="1.1" opacity="0.65" />
        <rect x="157" y="94" width="6" height="22" rx="2" fill="#c98254" />
        <circle cx="160" cy="92" r="5.5" fill="#c98254" />
        <circle cx="160" cy="92" r="28" fill="#c98254" opacity="0.14" />
      </>
    ),
  };

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      style={{ backgroundColor: baseBg }}
    >
      <svg
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full block"
        aria-hidden="true"
      >
        <rect width="320" height="180" fill={baseBg} />
        <rect width="320" height="180" fill="rgba(13, 27, 23, 0.28)" />
        {motifs[theme] || motifs.maritime}
        {/* Fine bookplate border */}
        <rect x="10" y="10" width="300" height="160" fill="none" stroke="#f2e6cf" strokeWidth="0.7" opacity="0.28" />
      </svg>
    </div>
  );
}
