import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuthStore } from '../../app/auth';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { FluteIcon, MicIcon, NoteNameIcon, PersonIcon, Skeleton, StorageIcon, SunIcon, useDelayedVisibility } from '../../ui';
import { AccountCard } from './AccountCard';
import { AppearanceCard } from './AppearanceCard';
import { DataCard } from './DataCard';
import { FluteProfiles } from './FluteProfiles';
import { LanguageCard } from './LanguageCard';
import { LatencyCard } from './LatencyCard';
import { MicCard } from './MicCard';
import { NamingCard } from './NamingCard';
import { SettingsSection } from './SettingsCard';

type SectionKey = 'account' | 'flute' | 'naming' | 'appearance' | 'language' | 'mic' | 'data';

/**
 * Every section in index order: its element id (the scroll target; the heading
 * is `<id>-title`), its catalog title and its icon. `?section=<key>` deep links
 * use the same keys (the top bar's flute chip sends `flute`).
 */
type Section = { key: SectionKey; id: string; title: string; icon: ReactNode };
const GUEST_SECTIONS: readonly Section[] = [
  { key: 'flute', id: 'flute-profiles', title: 'settings.section.flute', icon: <FluteIcon /> },
  { key: 'naming', id: 'settings-section-naming', title: 'settings.section.naming', icon: <NoteNameIcon /> },
  { key: 'appearance', id: 'settings-section-appearance', title: 'settings.section.appearance', icon: <SunIcon /> },
  { key: 'language', id: 'settings-section-language', title: 'settings.section.language', icon: <PersonIcon /> },
  { key: 'mic', id: 'settings-section-mic', title: 'settings.section.mic', icon: <MicIcon /> },
  { key: 'data', id: 'settings-section-data', title: 'settings.section.data', icon: <StorageIcon /> },
];

/** A signed-in learner's account comes first. */
const ACCOUNT_SECTIONS: readonly Section[] = [
  { key: 'account', id: 'settings-section-account', title: 'settings.section.account', icon: <PersonIcon /> },
  ...GUEST_SECTIONS,
];

/** A section's top counts as "reached" this far below the viewport top (the sticky top bar plus air). */
const SPY_OFFSET_PX = 120;

/** A pick holds its section until its scroll has been quiet this long (ms). */
const SETTLE_MS = 150;

const prefersReducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Scrolls a section into view and focuses its heading (never changes the route). */
function goTo(id: string, smooth: boolean): void {
  document.getElementById(id)?.scrollIntoView?.({ block: 'start', behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  document.getElementById(`${id}-title`)?.focus({ preventScroll: true });
}

/**
 * Scrolls the `?section=` target into view and focuses its heading (the top
 * bar's flute chip), then drops the query from the hash, so the next chip
 * activation changes the hash again and scrolls again. Runs once the sections
 * are on screen; returns the key it landed on.
 */
function useSectionTarget(ready: boolean, sections: readonly Section[], onLand: (key: SectionKey) => void): void {
  const land = useRef(onLand);
  useEffect(() => {
    land.current = onLand;
  }, [onLand]);
  useEffect(() => {
    if (!ready) return;
    const apply = () => {
      const hash = window.location.hash;
      const q = hash.indexOf('?');
      const key = q < 0 ? null : new URLSearchParams(hash.slice(q + 1)).get('section');
      const target = sections.find((s) => s.key === key);
      if (!target) return;
      goTo(target.id, false);
      land.current(target.key);
      history.replaceState(history.state, '', hrefs.settings());
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [ready, sections]);
}

/**
 * Scroll-spy: the current section is the last one whose top has passed
 * `SPY_OFFSET_PX`, or, once the page is scrolled to the end, the last section
 * (or the one the learner just picked, if it is in view). IntersectionObserver
 * triggers the measurement; it is missing in jsdom, where only picks move the
 * current item. A pick (index click, deep link) holds its section until the
 * scroll it started has settled.
 */
function useScrollSpy(ready: boolean, sections: readonly Section[]): [SectionKey, (key: SectionKey) => void] {
  const [reached, setCurrent] = useState<SectionKey | null>(null);
  // Nothing measured yet, or its section left with a sign-out: the first one.
  const current = sections.find((s) => s.key === reached)?.key ?? sections[0].key;
  const pinned = useRef(false);
  const picked = useRef<SectionKey | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const measureRef = useRef<() => void>(() => {});

  const release = useCallback(() => {
    pinned.current = false;
    measureRef.current();
  }, []);
  const settleSoon = useCallback(() => {
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(release, SETTLE_MS);
  }, [release]);

  useEffect(() => {
    if (!ready || typeof IntersectionObserver === 'undefined') return;
    const inView = (id: string) => {
      const r = document.getElementById(id)?.getBoundingClientRect();
      return r !== undefined && r.top < window.innerHeight && r.bottom > 0;
    };
    const measure = () => {
      if (pinned.current) return;
      const doc = document.documentElement;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= doc.scrollHeight - 2;
      if (atEnd) {
        const pick = sections.find((s) => s.key === picked.current);
        setCurrent(pick && inView(pick.id) ? pick.key : sections[sections.length - 1].key);
        return;
      }
      picked.current = null;
      let next: SectionKey = sections[0].key;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= SPY_OFFSET_PX) next = s.key;
      }
      setCurrent(next);
    };
    measureRef.current = measure;
    const io = new IntersectionObserver(measure, { threshold: [0, 0.25, 0.5, 0.75, 1], rootMargin: `-${SPY_OFFSET_PX}px 0px 0px 0px` });
    for (const s of sections) {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    }
    // While a pick's scroll runs, each scroll event pushes the release back; otherwise
    // measure once per frame, since a tall section's top can pass the offset with no threshold crossing.
    let frame: number | null = null;
    const onScroll = () => {
      if (pinned.current) {
        settleSoon();
        return;
      }
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        measure();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
      if (frame !== null) cancelAnimationFrame(frame);
      measureRef.current = () => {};
    };
  }, [ready, sections, settleSoon]);

  useEffect(
    () => () => {
      if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    },
    [],
  );

  const pick = useCallback(
    (key: SectionKey) => {
      pinned.current = true;
      picked.current = key;
      setCurrent(key);
      settleSoon();
    },
    [settleSoon],
  );
  return [current, pick];
}

/** The section skeleton while settings and profiles load: the index and two cards of rows, in their real places. */
function SettingsSkeleton() {
  return (
    <div className="settings-skeleton" aria-hidden="true" data-testid="settings-skeleton">
      {[3, 5].map((rows, i) => (
        <div key={i} className="settings-section">
          <div className="settings-section__head">
            <Skeleton width="28px" height="28px" radius="var(--rounded-sm)" />
            <Skeleton width="180px" height="16px" />
          </div>
          <div className="settings-card">
            {Array.from({ length: rows }, (_, r) => (
              <div key={r} className="settings-row">
                <div className="settings-row__text">
                  <Skeleton width="160px" height="14px" />
                  <Skeleton width="min(380px, 90%)" height="12px" />
                </div>
                <Skeleton width="220px" height="30px" radius="var(--rounded-md)" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Cài đặt (CAP-13): a sticky section index beside the section cards (key-settings mock); signed in, "Tài khoản" comes first. */
export function SettingsScreen() {
  const t = useT();
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const profilesLoaded = useProfileStore((s) => s.loaded);
  const ready = settingsLoaded && profilesLoaded;
  const showSkeleton = useDelayedVisibility(!ready);
  const user = useAuthStore((s) => s.user);
  const sections = user ? ACCOUNT_SECTIONS : GUEST_SECTIONS;
  const [current, pin] = useScrollSpy(ready && !showSkeleton, sections);
  useSectionTarget(ready && !showSkeleton, sections, pin);

  return (
    <div className="settings" aria-busy={!ready || undefined}>
      <nav className="settings-index" aria-label={t('settings.index')}>
        <ul>
          {sections.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                className="settings-index__item"
                aria-current={current === s.key ? 'true' : undefined}
                disabled={!ready || showSkeleton}
                onClick={() => {
                  pin(s.key);
                  goTo(s.id, true);
                }}
              >
                {s.icon}
                {t(s.title)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="settings-main">
        <header className="settings-head">
          <h1 className="settings-head__title">{t('settings.title')}</h1>
          <p className="settings-head__lead">{t('settings.lead')}</p>
        </header>
        {showSkeleton ? (
          <SettingsSkeleton />
        ) : (
          ready && (
            <>
              {user && <AccountCard id="settings-section-account" user={user} />}
              <FluteProfiles />
              <NamingCard id="settings-section-naming" />
              <AppearanceCard id="settings-section-appearance" />
              <LanguageCard id="settings-section-language" />
              <SettingsSection id="settings-section-mic" title={t('settings.section.mic')} icon={<MicIcon />}>
                <MicCard />
                <LatencyCard />
              </SettingsSection>
              <DataCard id="settings-section-data" />
            </>
          )
        )}
      </div>
    </div>
  );
}
