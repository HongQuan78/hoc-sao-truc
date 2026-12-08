import { useEffect } from 'react';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { AppearanceCard } from './AppearanceCard';
import { FluteProfiles } from './FluteProfiles';
import { LanguageCard } from './LanguageCard';
import { LatencyCard } from './LatencyCard';
import { MicCard } from './MicCard';
import { NamingCard } from './NamingCard';

/** `#/settings?section=<key>` targets: the section to scroll to and the heading that takes focus. */
const SECTIONS: Record<string, { section: string; heading: string }> = {
  flute: { section: 'flute-profiles', heading: 'flute-profiles-title' },
};

/**
 * Scrolls the `?section=` target into view and focuses its heading (the top
 * bar's flute chip), then drops the query from the hash, so the next chip
 * activation changes the hash again and scrolls again.
 */
function useSectionTarget(): void {
  useEffect(() => {
    const apply = () => {
      const hash = window.location.hash;
      const q = hash.indexOf('?');
      const key = q < 0 ? null : new URLSearchParams(hash.slice(q + 1)).get('section');
      const target = key ? SECTIONS[key] : undefined;
      if (!target) return;
      document.getElementById(target.section)?.scrollIntoView?.({ block: 'start' });
      document.getElementById(target.heading)?.focus({ preventScroll: true });
      history.replaceState(history.state, '', hrefs.settings());
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, []);
}

/** Cài đặt (CAP-13): flutes, note names, appearance, language & address, mic, latency. */
export function SettingsScreen() {
  const t = useT();
  useSectionTarget();
  return (
    <section className="settings">
      <h1 className="type-headline-lg">{t('settings.title')}</h1>
      <FluteProfiles />
      <NamingCard />
      <AppearanceCard />
      <LanguageCard />
      <MicCard />
      <LatencyCard />
    </section>
  );
}
