import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

function Icon(props: IconProps) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}

/** Bài nhạc: a page of music. */
export function LibraryIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 3h9l3 3v15H6z" />
      <path d="M10 16.5a1.5 1.5 0 1 1-1.5-1.5H10V9l4-1" />
    </Icon>
  );
}

/** Máy đo nốt: a tuner arc with a needle. */
export function TunerIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 16a8 8 0 0 1 16 0" />
      <path d="M12 16l3-6" />
      <path d="M4 20h16" />
    </Icon>
  );
}

/** Nhạc lý: a staff with a note. */
export function TheoryIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 7h18M3 11h18M3 15h18" />
      <ellipse cx="9" cy="15" rx="2.2" ry="1.6" />
      <path d="M11.2 15V5" />
    </Icon>
  );
}

/** Cài đặt: sliders. */
export function SettingsIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </Icon>
  );
}

export function BackIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M15 5l-7 7 7 7" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  );
}
