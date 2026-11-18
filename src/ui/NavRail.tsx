import type { ReactNode } from 'react';

export type NavItem = {
  id: string;
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
};

export type NavProps = {
  /** Accessible name of the navigation landmark. */
  label: string;
  items: readonly NavItem[];
};

/**
 * Desktop/tablet left rail. ≥1280px: icon + label; 1024–1279px: icons only
 * (labels stay available to assistive tech). Hidden below 1024px (BottomBar).
 */
export function NavRail({ label, items }: NavProps) {
  return (
    <nav className="nav-rail" aria-label={label}>
      <ul className="nav-rail__list">
        {items.map((item) => (
          <li key={item.id}>
            <a
              className="nav-item"
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              title={item.label}
            >
              <span className="nav-item__indicator">{item.icon}</span>
              <span className="nav-item__label">{item.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
