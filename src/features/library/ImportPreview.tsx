import { useMemo, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { keyLabel, useT } from '../../app/i18n';
import { activeRange, rangeReport, type ImportDraft } from '../../app/library/import';
import { useLibraryStore } from '../../app/stores/library-store';
import { useActiveProfile } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { checkRange } from '../../core/music';
import type { Score } from '../../core/schemas';
import { Button, FileIcon, MiniStaff, Notice, RangeStrip } from '../../ui';
import { ChoiceList, ImportFooter, noteName, signed } from './import-frame';

/** Notes drawn in the opening preview (story 28 replaces it with the shared engraving). */
export const PREVIEW_NOTES = 8;

export type PreviewProps = {
  draft: ImportDraft;
  onSaved: (score: Score) => void;
  onChooseAnother: () => void;
  /** Back to the previous step (MIDI key/time, or the part pick). */
  onBack?: () => void;
};

/**
 * The preview step (key-import mock): file chip, the opening on a staff, the
 * field grid, the range strip with the out-of-range list and choice (or the
 * all-in-range note), then "Chọn file khác" and "Lưu bài".
 */
export function ImportPreview({ draft, onSaved, onChooseAnother, onBack }: PreviewProps) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const profile = useActiveProfile();
  const range = useMemo(() => activeRange(profile), [profile]);
  const report = useMemo(() => (range ? rangeReport(draft.notes, range) : null), [draft, range]);
  const [transpose, setTranspose] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const { meta } = draft;
  const outside = report?.check.outOfRange ?? [];
  const suggestion = report?.suggestion ?? null;
  const name = (midi: number) => noteName(t, midi, namingSettings);
  // Listed by bar (first appearance), each bar's distinct note names once, however many repeat passes.
  const byBar = new Map<string, Set<string>>();
  for (const { note } of outside) {
    const names = byBar.get(note.measureLabel) ?? new Set<string>();
    names.add(name(note.midi));
    byBar.set(note.measureLabel, names);
  }
  // The span as it will be saved: the strip, the range text and the strip's count follow the transpose;
  // the out-of-range list and the choice below keep describing the file as written.
  const shiftedOutside = useMemo(
    () => (report && transpose !== 0 ? checkRange(draft.notes.map((n) => ({ ...n, midi: n.midi + transpose })), report.range).outOfRange.length : outside.length),
    [draft, report, transpose, outside.length],
  );
  const songRange = t('import.rangeValue', { low: name(meta.lowestMidi + transpose), high: name(meta.highestMidi + transpose) });
  const spelling = meta.keyFifths < 0 ? 'flat' : 'sharp';
  const opening = draft.notes.slice(0, PREVIEW_NOTES).map((n) => ({ midi: n.midi + transpose, spelling }) as const);

  const save = async () => {
    setSaving(true);
    setError(null);
    const r = await useLibraryStore.getState().saveImport(draft, transpose);
    setSaving(false);
    if (r.ok) onSaved(r.value);
    else setError(r.error);
  };

  const rangeLines = report
    ? [
        report.check.low > 0 ? t('import.range.low', { n: report.check.low }) : null,
        report.check.high > 0 ? t('import.range.high', { n: report.check.high }) : null,
      ].filter((x): x is string => x !== null)
    : [];

  return (
    <>
      <span className="import-chip" data-testid="import-file-chip">
        <FileIcon aria-hidden="true" />
        {draft.fileName}
      </span>
      {draft.source === 'midi' && (
        <div className="import-midi-marker" data-testid="import-midi-marker">
          <span className="experimental-chip">{t('library.experimental')}</span>
          <p className="import-muted">{t('library.midiWarning')}</p>
          {draft.offGrid && (
            <Notice tone="warn" data-testid="import-offgrid">
              <p>{t('import.midi.offGrid')}</p>
            </Notice>
          )}
        </div>
      )}
      <div className="import-staff">
        <MiniStaff notes={opening} label={t('import.previewLabel', { title: meta.title })} />
        <span className="import-staff__caption">{t('import.previewCaption', { n: opening.length })}</span>
      </div>

      <dl className="import-fields" data-testid="import-summary">
        <div className="import-fields__item import-fields__item--wide">
          <dt>{t('import.summary.title')}</dt>
          <dd>{meta.title}</dd>
        </div>
        <div className="import-fields__item">
          <dt>{t('import.summary.key')}</dt>
          <dd>{keyLabel(t, meta.keyFifths)}</dd>
        </div>
        <div className="import-fields__item">
          <dt>{t('import.summary.time')}</dt>
          <dd>{t('import.timeValue', { beats: meta.timeSignature.beats, beatType: meta.timeSignature.beatType })}</dd>
        </div>
        <div className="import-fields__item">
          <dt>{t('import.summary.tempo')}</dt>
          <dd>{t('import.tempoValue', { bpm: Math.round(meta.tempoBpm) })}</dd>
        </div>
        <div className="import-fields__item">
          <dt>{t('import.summary.notes')}</dt>
          <dd>{meta.noteCount}</dd>
        </div>
      </dl>

      <section className="import-range" aria-label={t('import.range.title')}>
        <div className="import-range__head">
          <h3 className="import-range__title">{t('import.range.title')}</h3>
          <span className="import-range__value" data-testid="import-song-range">
            {t('import.range.songRange', { range: songRange })}
          </span>
        </div>
        {report && (
          <RangeStrip
            range={report.range}
            song={{ low: meta.lowestMidi + transpose, high: meta.highestMidi + transpose }}
            rangeLabel={t('import.range.fluteBar', { low: name(report.range.low), high: name(report.range.high) })}
            songLabel={t('import.range.songBar', { range: songRange })}
            tickLabel={name}
            label={t('import.range.strip', {
              range: songRange,
              flute: t('import.rangeValue', { low: name(report.range.low), high: name(report.range.high) }),
              n: shiftedOutside,
            })}
          />
        )}
        {report && outside.length === 0 && <Notice tone="ok" title={t('import.range.ok')} />}
        {report && outside.length > 0 && (
          <Notice tone="warn" title={rangeLines[0]} data-testid="import-range">
            {rangeLines.slice(1).map((line) => (
              <p key={line}>{line}</p>
            ))}
            <ul className="range-list" aria-label={t('import.range.listLabel')}>
              {[...byBar].map(([bar, names]) => (
                <li key={bar}>{t('import.range.bar', { bar, notes: [...names].join(', ') })}</li>
              ))}
            </ul>
          </Notice>
        )}
      </section>

      {report && outside.length > 0 && (
        <div className="import-choice">
          <h3 className="import-label">{t('import.range.choice')}</h3>
          <ChoiceList
            label={t('import.range.choice')}
            layout="grid"
            value={transpose}
            onChange={setTranspose}
            testId="import-range-choice"
            options={[
              ...(suggestion !== null && suggestion !== 0
                ? [{ value: suggestion, title: t('import.transpose', { k: signed(suggestion) }), tag: t('import.suggested'), lines: [{ text: t('import.range.shifted') }] }]
                : []),
              { value: 0, title: t('import.keep'), lines: [{ text: t('import.keepHint') }] },
            ]}
          />
          {suggestion === null && <p className="import-muted">{t('import.range.noFit')}</p>}
        </div>
      )}

      {error && <ErrorNotice error={error} />}
      <ImportFooter>
        {onBack && <Button onClick={onBack}>{t('import.midi.back')}</Button>}
        <Button onClick={onChooseAnother}>{t('import.chooseAnother')}</Button>
        <span className="import-footer__spacer" />
        <Button variant="primary-lg" disabled={saving} onClick={() => void save()}>
          {t('import.save')}
        </Button>
      </ImportFooter>
    </>
  );
}
