import { useRef, type ReactNode } from 'react';
import { AppTopBar, type AppTopBarProps } from './AppTopBar';
import { BottomBar } from './BottomBar';

/**
 * - `page`: top bar + a centred 1344px container with the 12-column grid.
 * - `workspace`: top bar + a full-height surface; the document never scrolls (Song).
 * - `focus`: no top bar; the screen draws its own bar (Lesson).
 * - `setup`: the top bar shows the lockup only (Welcome / Setup).
 */
export type ShellLayout = 'page' | 'workspace' | 'focus' | 'setup';

export type AppShellProps = {
  layout: ShellLayout;
  /** "Bỏ qua tới nội dung chính" on pages, "Bỏ qua tới bản nhạc" on the workspace. */
  skipLinkLabel: string;
  /** The top bar; its variant follows the layout. */
  topBar: Omit<AppTopBarProps, 'variant'>;
  /** Full-width notices under the top bar (update ready, storage prompt). */
  banners?: ReactNode;
  /**
   * Storage blocked or superseded: the content area dims and becomes `inert`
   * until reload, so nothing writes over the other tab's data. The top bar and banners stay live.
   */
  dimmed?: boolean;
  /** True while the screen is loading (sets `aria-busy` on main). */
  busy?: boolean;
  children: ReactNode;
};

/**
 * Skip link → top bar → banners → `main#main`. Below 1024px page layouts
 * also show the bottom bar with the same tabs. On the workspace the screen
 * owns the `main` landmark (Song: the sheet, with its sub-header, dock and
 * panel around it), so the shell's content box is a plain element and the
 * skip link goes to the screen's `#main`.
 */
export function AppShell({ layout, skipLinkLabel, topBar, banners, dimmed = false, busy, children }: AppShellProps) {
  const main = useRef<HTMLElement | null>(null);
  const withBottomBar = layout === 'page';
  const workspace = layout === 'workspace';
  const Content = workspace ? 'div' : 'main';
  return (
    <div className="app-shell" data-layout={layout} data-bottom-bar={withBottomBar ? 'shown' : 'hidden'}>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // Hash routing: never let "#main" reach the router.
          e.preventDefault();
          const target = workspace ? (document.getElementById('main') ?? main.current) : main.current;
          target?.focus();
        }}
      >
        {skipLinkLabel}
      </a>
      {layout !== 'focus' && <AppTopBar {...topBar} variant={layout === 'setup' ? 'lockup' : 'full'} />}
      {banners}
      <Content
        ref={(el: HTMLElement | null) => {
          main.current = el;
        }}
        id={workspace ? undefined : 'main'}
        className="app-shell__main"
        tabIndex={-1}
        aria-busy={busy || undefined}
        inert={dimmed || undefined}
        data-dimmed={dimmed || undefined}
      >
        {layout === 'page' || layout === 'setup' ? <div className="page">{children}</div> : children}
      </Content>
      {withBottomBar && <BottomBar {...topBar.nav} />}
    </div>
  );
}
