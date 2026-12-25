import type { CSSProperties } from 'react';

interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

function Svg({ size = 20, className, style, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function LogoVinyl({ size = 22, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.2" fill="currentColor" opacity="0.22" />
      <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.55" />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="#FFF4DE" />
    </svg>
  );
}

export function IconPlay({ size = 20, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <path d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.5-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconStop({ size = 20, className, style }: IconProps) {
  return (
    <Svg size={size} className={className} style={style}>
      <rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconCopy({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6.8A2.3 2.3 0 0 0 13.2 4.5H6.8A2.3 2.3 0 0 0 4.5 6.8v6.4a2.3 2.3 0 0 0 2.3 2.3h1.7" />
    </Svg>
  );
}

export function IconCheck({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="m4.5 12.5 5 5 10-11" />
    </Svg>
  );
}

export function IconHome({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 10.8 12 4l8 6.8" />
      <path d="M6 9.6V19a1.3 1.3 0 0 0 1.3 1.3h9.4A1.3 1.3 0 0 0 18 19V9.6" />
      <path d="M10 20.3v-5.4h4v5.4" />
    </Svg>
  );
}

export function IconMoon({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M20 14.5A8.2 8.2 0 0 1 9.5 4a8.4 8.4 0 1 0 10.5 10.5Z" />
    </Svg>
  );
}

export function IconSun({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" />
    </Svg>
  );
}

export function IconCrown({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M3.5 8.5 7.7 12 12 5.5 16.3 12l4.2-3.5-1.6 9.5H5.1L3.5 8.5Z" fill="currentColor" stroke="none" />
      <path d="M5.5 20h13" />
    </Svg>
  );
}

export function IconSpeakerOn({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2" />
    </Svg>
  );
}

export function IconSpeakerOff({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </Svg>
  );
}

export function IconSearch({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4.5 4.5" />
    </Svg>
  );
}

export function IconArrowRight({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4.5 12h14M13 6.5l5.5 5.5-5.5 5.5" />
    </Svg>
  );
}

export function IconLock({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.6" />
      <path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" />
    </Svg>
  );
}

export function IconSparkles({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M12 3.5 13.7 8.8 19 10.5l-5.3 1.7L12 17.5l-1.7-5.3L5 10.5l5.3-1.7L12 3.5Z" fill="currentColor" stroke="none" />
      <path d="M18.5 15.5 19.3 18l2.5.8-2.5.8-.8 2.4-.8-2.4-2.4-.8 2.4-.8.8-2.5Z" fill="currentColor" stroke="none" />
      <path d="M5 16.5 5.6 18.2 7.3 18.8 5.6 19.4 5 21.1 4.4 19.4 2.7 18.8 4.4 18.2 5 16.5Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconTrophy({ size = 22, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M7.5 4.5h9v5.2a4.5 4.5 0 0 1-9 0V4.5Z" />
      <path d="M7.5 6.2H4.8a2 2 0 0 0 0 4h2.7M16.5 6.2h2.7a2 2 0 0 1 0 4h-2.7" />
      <path d="M12 14.2v3.6M8.2 20.2h7.6M9.4 17.8h5.2" />
    </Svg>
  );
}

export function IconUsers({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.2 19.2a5.8 5.8 0 0 1 11.6 0" />
      <path d="M15.8 5.8a3 3 0 0 1 0 5.6M17.6 14.2a5 5 0 0 1 3.2 4.6" />
    </Svg>
  );
}

export function IconLink({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M10 14a4.2 4.2 0 0 0 5.9 0l3.1-3.1a4.2 4.2 0 0 0-5.9-5.9L11.5 6.6" />
      <path d="M14 10a4.2 4.2 0 0 0-5.9 0L5 13.1a4.2 4.2 0 0 0 5.9 5.9l1.6-1.6" />
    </Svg>
  );
}

export function IconWhatsApp({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M20.5 11.6a8.4 8.4 0 0 1-12.4 7.5L3.8 20.4l1.4-4.1a8.4 8.4 0 1 1 15.3-4.7Z" />
      <path d="M8.9 8.2c.3-.2.7-.1.9.3l.7 1.4c.2.4.1.8-.2 1.1l-.4.4c.5 1 1.3 1.8 2.3 2.3l.4-.4c.3-.3.7-.4 1.1-.2l1.4.7c.4.2.5.6.3.9-.4.7-1.2 1.2-2 1.1-3.2-.3-5.8-2.9-6.1-6.1-.1-.8.4-1.6 1.1-2Z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconX({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Svg>
  );
}

export function IconRefresh({ size = 18, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M20 11a8 8 0 0 0-14.7-4.2L4 8.2" />
      <path d="M4 4.5v3.9h3.9M4 13a8 8 0 0 0 14.7 4.2l1.3-1.4" />
      <path d="M20 19.5v-3.9h-3.9" />
    </Svg>
  );
}

export function IconExternal({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M13.5 5H19v5.5M19 5l-8 8" />
      <path d="M11 6H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-4" />
    </Svg>
  );
}

export function IconTrash({ size = 16, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4.5 7h15M9.5 7V5.2A1.2 1.2 0 0 1 10.7 4h2.6a1.2 1.2 0 0 1 1.2 1.2V7M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7" />
    </Svg>
  );
}

export function IconHeadphones({ size = 20, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4.5 13v-1a7.5 7.5 0 0 1 15 0v1" />
      <rect x="3.5" y="12.5" width="4.2" height="6.5" rx="2" />
      <rect x="16.3" y="12.5" width="4.2" height="6.5" rx="2" />
    </Svg>
  );
}

export function IconMic({ size = 20, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="8.6" y="3.2" width="6.8" height="11" rx="3.4" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7" />
    </Svg>
  );
}

export function IconDice({ size = 20, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <rect x="4" y="4" width="16" height="16" rx="3.4" />
      <circle cx="8.6" cy="8.6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.4" cy="8.6" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="8.6" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.4" cy="15.4" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconMusicNote({ size = 20, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M9.5 18V6l9-2v12" />
      <circle cx="6.8" cy="18" r="2.8" />
      <circle cx="15.8" cy="16" r="2.8" />
    </Svg>
  );
}

export function IconWave({ size = 20, className }: IconProps) {
  return (
    <Svg size={size} className={className}>
      <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
    </Svg>
  );
}
