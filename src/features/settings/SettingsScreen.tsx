import { useT } from '../../app/i18n';
import { AppearanceCard } from './AppearanceCard';
import { FluteProfiles } from './FluteProfiles';
import { LanguageCard } from './LanguageCard';
import { LatencyCard } from './LatencyCard';
import { MicCard } from './MicCard';
import { NamingCard } from './NamingCard';

/** Cài đặt (CAP-13): flutes, note names, appearance, language & address, mic, latency. */
export function SettingsScreen() {
  const t = useT();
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
