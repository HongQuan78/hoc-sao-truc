import type { ReactNode } from 'react';
import { BottomBar } from './BottomBar';
import { NavRail, type NavProps } from './NavRail';

export type AppShellProps = {
  /** Null on full-height surfaces (Song, Lesson), which show their own back arrow. */
  nav: NavProps | null;
  /** Banners shown above the content (update ready, storage prompt). */
  banners?: ReactNode;
  children: ReactNode;
};

export function AppShell({ nav, banners, children }: AppShellProps) {
  return (
    <div className="app-shell" data-nav={nav ? 'shown' : 'hidden'}>
      {nav && <NavRail {...nav} />}
      <div className="app-shell__main">
        {banners && <div className="app-shell__banners">{banners}</div>}
        <main className="app-shell__content">{children}</main>
      </div>
      {nav && <BottomBar {...nav} />}
    </div>
  );
}
