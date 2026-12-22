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

/** Hiện mật khẩu. */
export function EyeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </Icon>
  );
}

/** Ẩn mật khẩu. */
export function EyeOffIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.8 3.5M6 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9" />
      <path d="M10 10a2.8 2.8 0 0 0 4 4M4 4l16 16" />
    </Icon>
  );
}

/** Kiểm tra email: an envelope. */
export function MailIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </Icon>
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

export function PlayIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </Icon>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5v14M16 5v14" strokeWidth="3" />
    </Icon>
  );
}

export function StopIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" />
    </Icon>
  );
}

/** Máy đếm nhịp: a metronome. */
export function MetronomeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 3h6l3.5 18h-13z" />
      <path d="M12 16l5-9" />
      <path d="M7 17h10" />
    </Icon>
  );
}

/** A–B loop: a circular arrow. */
export function LoopIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M17 2l3 3-3 3" />
      <path d="M4 11V9a4 4 0 0 1 4-4h12" />
      <path d="M7 22l-3-3 3-3" />
      <path d="M20 13v2a4 4 0 0 1-4 4H4" />
    </Icon>
  );
}

export function MoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" />
    </Icon>
  );
}

/** Direction C icons: 16px, stroke 1.75 (DESIGN.md → icon). */
function Icon16(props: IconProps) {
  return <Icon width="16" height="16" strokeWidth="1.75" {...props} />;
}

/** The flute chip: a bamboo flute with holes. */
export function FluteIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M3.5 17.5l13-13a2.1 2.1 0 0 1 3 3l-13 13a2.1 2.1 0 0 1-3-3z" />
      <circle cx="9" cy="15" r="0.9" fill="currentColor" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" />
      <circle cx="15" cy="9" r="0.9" fill="currentColor" />
    </Icon16>
  );
}

/** Nhập bài: an arrow into a tray. */
export function UploadIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M12 15V4" />
      <path d="M7.5 8.5L12 4l4.5 4.5" />
      <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
    </Icon16>
  );
}

/** A downward chevron (menus, disclosure). Rotate with CSS for other directions. */
export function ChevronIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M6 9l6 6 6-6" />
    </Icon16>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Icon16>
  );
}

/** The mic (listening pill, mic step). */
export function MicIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
    </Icon16>
  );
}

/** The mic struck through (mic blocked). */
export function MicOffIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
      <path d="M4 4l16 16" />
    </Icon16>
  );
}

/** Privacy: a shield. */
export function ShieldIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" />
      <path d="M9 12l2 2 4-4" />
    </Icon16>
  );
}

/** Tên nốt: a letter T. */
export function NoteNameIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M4 7V5h16v2" />
      <path d="M12 5v14" />
      <path d="M9 19h6" />
    </Icon16>
  );
}

/** Giao diện: a sun. */
export function SunIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </Icon16>
  );
}

/** Xưng hô: a person. */
export function PersonIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <circle cx="12" cy="8" r="3.8" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </Icon16>
  );
}

/** Dữ liệu: a drive. */
export function StorageIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M5 13l2.5-8h9L19 13" />
      <circle cx="16.5" cy="16.5" r="0.8" fill="currentColor" />
    </Icon16>
  );
}

/** Copy to the clipboard: two sheets. */
export function CopyIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </Icon16>
  );
}

/** Run again: a circular arrow. */
export function RefreshIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M20 5v5h-5" />
      <path d="M19.5 10A8 8 0 1 0 20 14" />
    </Icon16>
  );
}

/** A forward arrow (trailing on "Bắt đầu", "Tiếp"). */
export function ArrowRightIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </Icon16>
  );
}

/** An information mark (hint cards). */
export function InfoIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.5h.01" />
    </Icon16>
  );
}

/** A file (import file rows). */
export function FileIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </Icon16>
  );
}

/** A warning triangle (error frames). */
export function AlertIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M10.3 4.2L2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4" />
      <path d="M12 17h.01" />
    </Icon16>
  );
}

/** A plus (the "Nhập bài khác" tile). */
export function PlusIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Icon16>
  );
}

/** Gõ nhịp: a tap target, concentric rings (the round rhythm pad). */
export function TapIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" fill="currentColor" />
    </Icon16>
  );
}

/** Nghe & nhận: a speaker with sound waves. */
export function ListenIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18 6.5a7.8 7.8 0 0 1 0 11" />
    </Icon16>
  );
}

/** Offline: a Wi-Fi fan with a slash (the "Ngoại tuyến" chip and toast). */
export function OfflineIcon(props: IconProps) {
  return (
    <Icon16 {...props}>
      <path d="M3 3l18 18" />
      <path d="M8.5 16.4a5 5 0 0 1 7 0" />
      <path d="M5 12.9a10 10 0 0 1 4.2-2.5" />
      <path d="M14.8 10.4A10 10 0 0 1 19 12.9" />
      <path d="M2 9.2a15 15 0 0 1 3.4-2.3" />
      <path d="M10.7 5.1A15 15 0 0 1 22 9.2" />
      <path d="M12 20h.01" />
    </Icon16>
  );
}

/** A score page with a question (song not found). */
export function MissingSongIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M10 11.5a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2v.5" />
      <path d="M12 18h.01" />
    </Icon>
  );
}
