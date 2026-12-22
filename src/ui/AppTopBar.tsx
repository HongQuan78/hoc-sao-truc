import type { ReactNode } from 'react';
import { BrandLockup } from './BrandLockup';
import { FluteIcon, UploadIcon } from './icons';
import { TOP_BAR_SLOT_CLASS } from './TopBarSlot';

export type NavItem = {
  id: string;
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
};

export type NavProps = {
  /** Accessible name of the navigation landmark (t('nav.label')). */
  label: string;
  items: readonly NavItem[];
};

export type AppTopBarProps = {
  /** `lockup` shows the brand only (Welcome / Setup). */
  variant?: 'full' | 'lockup';
  /** The wordmark, t('app.name'). */
  brandName: string;
  /** Where the lockup links (the Library). */
  homeHref: string;
  nav: NavProps;
  /** The active flute ("Sáo Rê · 6 lỗ"), linking to Settings → Sáo của bạn. Null when no profile exists. */
  flute?: { label: string; href: string } | null;
  /** A status node before the flute chip (the "Ngoại tuyến" chip); also shown on the lockup bar. */
  status?: ReactNode;
  /** The ink "Nhập bài" button. */
  importAction?: { label: string; onClick: () => void } | null;
  /** The account control, always last: ghost "Đăng nhập" or the initials avatar with its menu. */
  account?: ReactNode;
};

/**
 * Direction C top bar (DESIGN.md → app-top-bar): lockup, pill tabs, then the
 * status chip ("Ngoại tuyến"), the flute chip, the ink "Nhập bài" button and
 * the account control on the right. Below 1024px the
 * tabs and chip hide (the bottom bar carries the tabs).
 */
export function AppTopBar({ variant = 'full', brandName, homeHref, nav, flute, status, importAction, account }: AppTopBarProps) {
  return (
    <header className="app-top-bar" data-variant={variant}>
      <BrandLockup name={brandName} href={homeHref} />
      {/* The lockup bar's end slot: a screen fills it through <TopBarSlot> (Setup's step progress). */}
      {variant === 'lockup' && <div className={TOP_BAR_SLOT_CLASS} />}
      {variant === 'lockup' && status && <div className="app-top-bar__end">{status}</div>}
      {variant === 'full' && (
        <>
          <nav className="app-top-bar__nav" aria-label={nav.label}>
            <ul className="nav-tabs">
              {nav.items.map((item) => (
                <li key={item.id}>
                  <a className="nav-tab" href={item.href} aria-current={item.active ? 'page' : undefined}>
                    {item.icon}
                    <span>{item.label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="app-top-bar__end">
            {status}
            {flute && (
              <a className="flute-chip" href={flute.href}>
                <FluteIcon />
                <span>{flute.label}</span>
              </a>
            )}
            {importAction && (
              <button type="button" className="button button--primary" onClick={importAction.onClick}>
                <UploadIcon />
                <span>{importAction.label}</span>
              </button>
            )}
            {account}
          </div>
        </>
      )}
    </header>
  );
}
