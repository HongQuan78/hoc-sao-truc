import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { activeRange, prepareImport, rangeReport, SCORE_FILE_ACCEPT, type ImportDraft } from '../../app/library/import';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { useActiveProfile } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { AppError } from '../../core/errors';
import { naming } from '../../core/music';
import type { NamingSettings } from '../../core/schemas';
import { Dialog } from '../../ui';

type Phase =
  | { kind: 'choose' }
  | { kind: 'reading' }
  | { kind: 'error'; error: AppError }
  | { kind: 'preview'; draft: ImportDraft; ticket: number };

/** "+2" / "−2" for the transpose button. */
const signed = (k: number): string => (k > 0 ? `+${k}` : `−${Math.abs(k)}`);

function keyLabel(t: TFunction, fifths: number): string {
  if (fifths > 0) return t('import.keySharps', { n: fifths });
  if (fifths < 0) return t('import.keyFlats', { n: -fifths });
  return t('import.keyNone');
}

const noteName = (t: TFunction, midi: number, settings: NamingSettings): string => renderToken(t, naming(midi, settings, null));

function Preview({ draft, onSaved, onChooseAnother }: { draft: ImportDraft; onSaved: () => void; onChooseAnother: () => void }) {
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
  // Listed by bar (first appearance), each bar's distinct note names once, however many repeat passes.
  const byBar = new Map<string, Set<string>>();
  for (const { note } of outside) {
    const names = byBar.get(note.measureLabel) ?? new Set<string>();
    names.add(noteName(t, note.midi, namingSettings));
    byBar.set(note.measureLabel, names);
  }

  const save = async () => {
    setSaving(true);
    setError(null);
    const r = await useLibraryStore.getState().saveImport(draft, transpose);
    setSaving(false);
    if (r.ok) onSaved();
    else setError(r.error);
  };

  return (
    <>
      <dl className="import-summary" data-testid="import-summary">
        <dt className="type-label">{t('import.summary.title')}</dt>
        <dd className="type-body-md">{meta.title}</dd>
        <dt className="type-label">{t('import.summary.key')}</dt>
        <dd className="type-body-md">{keyLabel(t, meta.keyFifths)}</dd>
        <dt className="type-label">{t('import.summary.time')}</dt>
        <dd className="type-body-md">
          {t('import.timeValue', { beats: meta.timeSignature.beats, beatType: meta.timeSignature.beatType })}
        </dd>
        <dt className="type-label">{t('import.summary.tempo')}</dt>
        <dd className="type-body-md">{t('import.tempoValue', { bpm: Math.round(meta.tempoBpm) })}</dd>
        <dt className="type-label">{t('import.summary.notes')}</dt>
        <dd className="type-body-md">{meta.noteCount}</dd>
        <dt className="type-label">{t('import.summary.range')}</dt>
        <dd className="type-body-md">
          {t('import.rangeValue', {
            low: noteName(t, meta.lowestMidi, namingSettings),
            high: noteName(t, meta.highestMidi, namingSettings),
          })}
        </dd>
      </dl>

      {report && outside.length === 0 && <p className="type-body-md">{t('import.range.ok')}</p>}
      {report && outside.length > 0 && (
        <div className="notice stack" data-testid="import-range">
          {report.check.low > 0 && <p className="type-body-md">{t('import.range.low', { n: report.check.low })}</p>}
          {report.check.high > 0 && <p className="type-body-md">{t('import.range.high', { n: report.check.high })}</p>}
          <p className="type-label">{t('import.range.listLabel')}</p>
          <ul className="range-list type-body-md">
            {[...byBar].map(([bar, names]) => (
              <li key={bar}>{t('import.range.bar', { bar, notes: [...names].join(', ') })}</li>
            ))}
          </ul>
          <div className="choice-group" role="group" aria-label={t('import.range.choice')}>
            {suggestion !== null && suggestion !== 0 && (
              <button
                type="button"
                className="choice"
                aria-pressed={transpose === suggestion}
                onClick={() => setTranspose(suggestion)}
              >
                {t('import.transpose', { k: signed(suggestion) })}
              </button>
            )}
            <button type="button" className="choice" aria-pressed={transpose === 0} onClick={() => setTranspose(0)}>
              {t('import.keep')}
            </button>
          </div>
          {suggestion === null && <p className="type-body-md">{t('import.range.noFit')}</p>}
          {transpose !== 0 && <p className="type-body-md">{t('import.range.shifted')}</p>}
        </div>
      )}

      {error && <ErrorNotice error={error} />}
      <div className="row">
        <button type="button" className="button button--primary" disabled={saving} onClick={() => void save()}>
          {t('import.save')}
        </button>
        <button type="button" className="button button--secondary" onClick={onChooseAnother}>
          {t('import.chooseAnother')}
        </button>
      </div>
    </>
  );
}

/**
 * Import dialog (CAP-3, CAP-5): choose or drop a MusicXML file → text summary
 * preview with the range check → save. Every error keeps "Chọn file khác".
 */
export function ImportDialog() {
  const t = useT();
  const request = useLibraryStore((s) => s.importRequest);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(0);

  const read = useCallback(async (file: File) => {
    const ticket = ++latest.current;
    setPhase({ kind: 'reading' });
    const r = await prepareImport(file);
    if (ticket !== latest.current) return; // a newer file replaced this one
    setPhase(r.ok ? { kind: 'preview', draft: r.value, ticket } : { kind: 'error', error: r.error });
  }, []);

  useEffect(() => {
    if (request.file) void read(request.file);
  }, [request.nonce, request.file, read]);

  const close = () => useLibraryStore.getState().closeImport();
  const choose = () => input.current?.click();

  const saved = () => {
    close();
    if (window.location.hash !== hrefs.library()) window.location.hash = hrefs.library();
  };

  return (
    <Dialog title={t('import.title')} closeLabel={t('import.close')} onClose={close}>
      <input
        ref={input}
        type="file"
        accept={SCORE_FILE_ACCEPT}
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="import-file-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void read(file);
        }}
      />
      {phase.kind === 'choose' && (
        <>
          <p className="type-body-md">{t('import.blurb')}</p>
          <div className="row">
            <button type="button" className="button button--primary" onClick={choose}>
              {t('import.choose')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'reading' && (
        <p className="type-body-md" role="status">
          {t('import.reading')}
        </p>
      )}
      {phase.kind === 'error' && (
        <>
          <ErrorNotice error={phase.error} />
          <div className="row">
            <button type="button" className="button button--primary" onClick={choose}>
              {t('import.chooseAnother')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'preview' && (
        <Preview key={phase.ticket} draft={phase.draft} onSaved={saved} onChooseAnother={choose} />
      )}
    </Dialog>
  );
}
