/**
 * The Theo nhịp headphone hint (CAP-9; pitch-and-scoring.md → Playback
 * leaking into the mic). Shown once per device, on the first Theo nhịp play:
 * "Chỉ dùng máy đếm nhịp" turns the flute samples off and the metronome on for
 * the session; "OK" (or ✕ / Esc) keeps them. Either way play continues.
 */
import { useT } from '../../app/i18n';
import { usePracticeStore, waitPractice } from '../../app/practice';
import { Dialog } from '../../ui';

export function HeadphoneHint() {
  const t = useT();
  const open = usePracticeStore((s) => s.headphoneHint);
  if (!open) return null;
  return (
    <Dialog
      title={t('song.tempo.headphone.title')}
      closeLabel={t('song.tempo.headphone.close')}
      onClose={() => waitPractice.chooseHeadphone('ok')}
      testId="headphone-hint"
    >
      <p className="type-body-lg">{t('song.tempo.headphone.body')}</p>
      <div className="row">
        <button type="button" className="button button--secondary" onClick={() => waitPractice.chooseHeadphone('metronomeOnly')}>
          {t('song.tempo.headphone.metronomeOnly')}
        </button>
        <button type="button" className="button button--primary" onClick={() => waitPractice.chooseHeadphone('ok')}>
          {t('song.tempo.headphone.ok')}
        </button>
      </div>
    </Dialog>
  );
}
