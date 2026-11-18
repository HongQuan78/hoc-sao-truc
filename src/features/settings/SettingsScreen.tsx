import { useT } from '../../app/i18n';
import { FluteProfiles } from './FluteProfiles';

export function SettingsScreen() {
  const t = useT();
  return (
    <section className="settings">
      <div className="stack">
        <h1 className="type-headline-lg">{t('settings.title')}</h1>
        <p className="type-body-lg muted">{t('settings.blurb')}</p>
      </div>
      <FluteProfiles />
    </section>
  );
}
