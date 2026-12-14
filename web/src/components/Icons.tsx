/** Line icons (24px grid, 1.8 stroke) used instead of emoji so they look the same everywhere. */
type P = { className?: string };

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const IconBack = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

export const IconShare = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 15V4M8 7.5L12 3.5l4 4M6 11H5v9h14v-9h-1" />
  </svg>
);

export const IconSoundOn = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11" />
  </svg>
);

export const IconSoundOff = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </svg>
);

export const IconGlobe = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5S14.5 18.1 12 20.5M12 3.5C9.5 5.9 8.4 8.7 8.4 12s1.1 6.1 3.6 8.5" />
  </svg>
);

export const IconInfo = ({ className = "h-4 w-4" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5M12 7.6v.2" />
  </svg>
);

export const IconChevron = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);

export const IconHeart = ({ className = "h-4 w-4" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 19.5S4 14.8 4 9.3A4 4 0 0112 7a4 4 0 018 2.3c0 5.5-8 10.2-8 10.2z" />
  </svg>
);

export const IconShuffle = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 7h3c4 0 6 10 10 10h3M4 17h3c1.6 0 2.8-1.6 3.9-3.6M13.1 9.6C14.2 8.4 15.4 7 17 7h3M18 4.5L20.5 7 18 9.5M18 14.5l2.5 2.5-2.5 2.5" />
  </svg>
);

export const IconHistory = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4.5 12a7.5 7.5 0 101.9-5M4.5 4.5V8H8M12 8v4l2.5 2" />
  </svg>
);

export const IconPlay = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M8 5.5v13a1 1 0 001.5.9l10.2-6.5a1 1 0 000-1.7L9.5 4.6A1 1 0 008 5.5z" />
  </svg>
);

export const IconClose = ({ className = "h-4 w-4" }: P) => (
  <svg {...base} className={className}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const IconPlus = ({ className = "h-4 w-4" }: P) => (
  <svg {...base} className={className}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const IconCrown = ({ className = "h-4 w-4" }: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
    <path d="M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-2 10H5z" />
  </svg>
);

export const IconStats = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M4 20h16M7 16.5V11M12 16.5V6.5M17 16.5v-8" />
  </svg>
);

export const IconCalendar = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
    <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9.5 14.5l1.8 1.8 3.6-3.6" />
  </svg>
);

/* ---- Game tiles (36px, duotone) ---- */

export const IconBoardReading = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <rect x="3" y="6" width="8.5" height="12" rx="1.5" transform="rotate(-10 7 12)" />
    <rect x="11" y="5" width="8.5" height="12" rx="1.5" transform="rotate(8 15 11)" fill="currentColor" fillOpacity="0.15" />
    <path d="M14.2 11.6l1 2.2 2.3.2-1.8 1.5.6 2.3-2-1.3-2 1.3.6-2.3-1.8-1.5 2.3-.2z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconHiLow = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <path d="M7.5 19V5M3.8 8.7L7.5 5l3.7 3.7" />
    <path d="M16.5 5v14M12.8 15.3l3.7 3.7 3.7-3.7" />
    <circle cx="7.5" cy="19.2" r="1" fill="currentColor" />
    <circle cx="16.5" cy="4.8" r="1" fill="currentColor" />
  </svg>
);

export const IconChips = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <ellipse cx="12" cy="7" rx="7.5" ry="3" fill="currentColor" fillOpacity="0.15" />
    <path d="M4.5 7v3.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V7M4.5 10.5V14c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-3.5M4.5 14v3.5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V14" />
    <path d="M9 7h6" />
  </svg>
);

export const IconCalculator = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <rect x="5" y="3" width="14" height="18" rx="2.5" />
    <rect x="8" y="6" width="8" height="3.5" rx="0.8" fill="currentColor" fillOpacity="0.15" />
    <path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 17h.01M12 17h.01M15.5 17h.01" strokeWidth={2.4} />
  </svg>
);

/** Side-pot calculator: chip stacks of three heights (one per all-in level). */
export const IconSidePots = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <path d="M3 20h18" />
    <rect x="4" y="15" width="4.5" height="5" rx="1" />
    <rect x="9.75" y="10" width="4.5" height="10" rx="1" fill="currentColor" fillOpacity="0.15" />
    <rect x="15.5" y="5" width="4.5" height="15" rx="1" />
  </svg>
);

export const IconEye = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconTap = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <path d="M9.5 14V6.5a1.75 1.75 0 013.5 0V12l4.6.9a2 2 0 011.6 2.3L18.5 20.5h-8L6 15.2a1.5 1.5 0 012.2-2z" />
    <path d="M6.5 8.5a4.9 4.9 0 019.6 0" />
  </svg>
);

export const IconCheck = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8 12.2l2.8 2.8L16 9.5" />
  </svg>
);
