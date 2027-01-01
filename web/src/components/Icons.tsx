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

export const IconGear = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M10.3 4.2a1.8 1.8 0 0 1 3.4 0l.3 1 .9.4 1-.5a1.8 1.8 0 0 1 2.4 2.4l-.5 1 .4.9 1 .3a1.8 1.8 0 0 1 0 3.4l-1 .3-.4.9.5 1a1.8 1.8 0 0 1-2.4 2.4l-1-.5-.9.4-.3 1a1.8 1.8 0 0 1-3.4 0l-.3-1-.9-.4-1 .5a1.8 1.8 0 0 1-2.4-2.4l.5-1-.4-.9-1-.3a1.8 1.8 0 0 1 0-3.4l1-.3.4-.9-.5-1a1.8 1.8 0 0 1 2.4-2.4l1 .5.9-.4z" />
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

export const IconDealing = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <rect x="4" y="10" width="8" height="11" rx="1.5" />
    <rect x="12.5" y="3" width="7" height="10" rx="1.5" transform="rotate(24 16 8)" fill="currentColor" fillOpacity="0.15" />
    <path d="M4 4.5h5M3 7.5h4" />
  </svg>
);

export const IconChips = ({ className = "h-9 w-9" }: P) => (
  <svg {...base} strokeWidth={1.6} className={className}>
    <ellipse cx="9" cy="8" rx="5.5" ry="2.5" fill="currentColor" fillOpacity="0.15" />
    <path d="M3.5 8v8.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V8M3.5 12.2c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5" />
    <path d="M17.5 12.5c1.8.4 3 1.2 3 2.1v3c0 .9-1.2 1.7-3 2.1" />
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

export const IconCheck = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8 12.2l2.8 2.8L16 9.5" />
  </svg>
);

export const IconSetup = ({ className = "h-5 w-5" }: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
    <circle cx="16" cy="7" r="2.5" />
    <circle cx="8" cy="17" r="2.5" />
  </svg>
);

/* ---- One for each practice ---- */

/** Who wins: the hand with the crown. */
export const IconShowdown = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <rect x="3.5" y="9.5" width="7.5" height="11" rx="1.6" />
    <rect x="13" y="9.5" width="7.5" height="11" rx="1.6" fill="currentColor" fillOpacity="0.2" />
    <path d="M13.3 7l-.8-4 2.2 1.5 2-2.4 2 2.4L21 3l-.8 4z" fill="currentColor" stroke="none" />
  </svg>
);

/** How much: a chip going up. */
export const IconBet = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <circle cx="9.5" cy="13.5" r="6.5" fill="currentColor" fillOpacity="0.2" />
    <circle cx="9.5" cy="13.5" r="2.5" />
    <path d="M19 12V4M16 7l3-3 3 3" />
  </svg>
);

/** One chip in two halves. */
export const IconSplit = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M10.5 4.5a7.6 7.6 0 0 0 0 15z" />
    <path d="M13.5 4.5a7.6 7.6 0 0 1 0 15z" fill="currentColor" fillOpacity="0.25" />
    <path d="M7 12h.01M17 12h.01" strokeWidth={2.4} />
  </svg>
);

/** In which order: hands shown one after another. */
export const IconOrder = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <rect x="3" y="4" width="6" height="8.5" rx="1.3" fill="currentColor" fillOpacity="0.25" />
    <rect x="11.2" y="4" width="3.8" height="8.5" rx="1.1" />
    <path d="M18 4v8.5M3.5 18h16M16.5 15l3 3-3 3" />
  </svg>
);

/** The first to act: a seat with a flag. */
export const IconFirst = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <path d="M6 21V4" />
    <path d="M6 4.5h11.5l-2.5 4 2.5 4H6z" fill="currentColor" fillOpacity="0.2" />
  </svg>
);

/** A deck run short: cards going round. */
export const IconShortage = ({ className = "h-6 w-6" }: P) => (
  <svg {...base} className={className}>
    <rect x="8.5" y="7.5" width="7" height="9.5" rx="1.5" fill="currentColor" fillOpacity="0.2" />
    <path d="M4 10a8.5 8.5 0 0 1 14.5-4M20 14a8.5 8.5 0 0 1-14.5 4M18.8 2.8V6h-3.2M5.2 21.2V18h3.2" />
  </svg>
);
