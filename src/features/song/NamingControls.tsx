import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { useSheetZoomStore } from '../../app/sheet';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useSettingsWriter } from '../../app/stores/use-settings-writer';
import type { NamingSettings } from '../../core/schemas';
import { SegmentedControl, Switch } from '../../ui';

/** A change computed from the naming settings current when the write runs (so queued taps compose). */
type NamingChange = (current: NamingSettings) => Partial<NamingSettings>;

const STYLES: readonly { value: NamingSettings['style']; key: string }[] = [
  { value: 'solfege', key: 'song.naming.solfege' },
  { value: 'letter', key: 'song.naming.letter' },
  { value: 'off', key: 'song.naming.off' },
];

/** "Cỡ bản nhạc" S · M · L as sheet zoom factors (story 22's zoom, in memory only). */
const SIZES = { s: 0.85, m: 1, l: 1.25 } as const;
type Size = keyof typeof SIZES;
const sizeOf = (zoom: number): Size | '' => (Object.keys(SIZES) as Size[]).find((k) => Math.abs(SIZES[k] - zoom) < 0.001) ?? '';

/**
 * The panel's "Hiển thị" tab (DESIGN.md → Right panel): Tên nốt as a
 * segmented control (Đô Rê Mi · C D E · Tắt), Thế bấm and Tên thế bấm as
 * switches with one line of help, and Cỡ bản nhạc (S · M · L). Naming changes
 * write Settings, the only owner of naming options (AD-4); the sheet follows
 * the store. The size sets the sheet zoom (Ctrl + scroll and pinch still zoom
 * in between, leaving no size selected).
 */
export function NamingControls() {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const zoom = useSheetZoomStore((s) => s.zoom);
  const { write: writeSettings, error } = useSettingsWriter();

  /** Writes run one after another: each starts from the result of the previous one. */
  const write = (change: NamingChange) =>
    writeSettings(({ naming: current }) => ({ naming: { ...current, ...change(current) } }));

  return (
    <div className="panel-fields naming-controls">
      <div className="panel-field">
        <p className="panel-field__label" aria-hidden="true">
          {t('song.naming.label')}
        </p>
        <SegmentedControl
          label={t('song.naming.label')}
          options={STYLES.map(({ value, key }) => ({ value, label: t(key) }))}
          value={naming.style}
          onChange={(style) => void write(() => ({ style }))}
          testId="naming-style"
        />
      </div>
      <Switch
        label={t('song.naming.diagram')}
        description={t('song.naming.diagramHelp')}
        checked={naming.holeDiagram}
        onChange={() => void write((n) => ({ holeDiagram: !n.holeDiagram }))}
      />
      <Switch
        label={t('song.naming.fingeringNames')}
        description={t('song.naming.fingeringNamesHelp')}
        checked={naming.fingeringNames}
        onChange={() => void write((n) => ({ fingeringNames: !n.fingeringNames }))}
      />
      <div className="panel-field">
        <p className="panel-field__label" aria-hidden="true">{t('song.zoom.label')}</p>
        <SegmentedControl<Size | ''>
          label={t('song.zoom.label')}
          options={(Object.keys(SIZES) as Size[]).map((value) => ({ value, label: t(`song.zoom.${value}`) }))}
          value={sizeOf(zoom)}
          onChange={(size) => {
            if (size) useSheetZoomStore.getState().setZoom(SIZES[size]);
          }}
          testId="sheet-size"
        />
      </div>
      {error && <ErrorNotice error={error} />}
    </div>
  );
}
