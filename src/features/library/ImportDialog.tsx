import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import {
  activeRange,
  convertMidi,
  GRIDS,
  isMidiFileName,
  midiLine,
  midiPrefill,
  prepareImport,
  rangeReport,
  SCORE_FILE_ACCEPT,
  type Grid,
  type ImportDraft,
  type MelodyCandidate,
  type MidiImport,
} from '../../app/library/import';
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
  | { kind: 'error'; error: AppError; midi: boolean }
  | { kind: 'preview'; draft: ImportDraft; ticket: number }
  | { kind: 'midi'; midi: MidiImport; ticket: number };

/** MIDI-specific next steps for a melody-less or damaged MIDI file, else the registry's. */
function midiNextKey(error: AppError, midi: boolean): string | undefined {
  if (!midi) return undefined;
  if (error.code === 'import.noMelody') return 'import.midi.noMelodyNext';
  if (error.code === 'import.badFile') return 'import.midi.badFileNext';
  return undefined;
}

/** "+2" / "−2" for the transpose button. */
const signed = (k: number): string => (k > 0 ? `+${k}` : `−${Math.abs(k)}`);

function keyLabel(t: TFunction, fifths: number): string {
  if (fifths > 0) return t('import.keySharps', { n: fifths });
  if (fifths < 0) return t('import.keyFlats', { n: -fifths });
  return t('import.keyNone');
}

const noteName = (t: TFunction, midi: number, settings: NamingSettings): string => renderToken(t, naming(midi, settings, null));

type PreviewProps = { draft: ImportDraft; onSaved: () => void; onChooseAnother: () => void; onBack?: () => void };

function Preview({ draft, onSaved, onChooseAnother, onBack }: PreviewProps) {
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
      {draft.source === 'midi' && (
        <div className="stack" data-testid="import-midi-marker">
          <span className="experimental-chip">{t('library.experimental')}</span>
          <p className="type-body-md">{t('library.midiWarning')}</p>
          {draft.offGrid && (
            <p className="notice type-body-md" data-testid="import-offgrid">
              {t('import.midi.offGrid')}
            </p>
          )}
        </div>
      )}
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
        {onBack && (
          <button type="button" className="button button--secondary" onClick={onBack}>
            {t('import.midi.back')}
          </button>
        )}
        <button type="button" className="button button--secondary" onClick={onChooseAnother}>
          {t('import.chooseAnother')}
        </button>
      </div>
    </>
  );
}

const candidateLabel = (t: TFunction, c: MelodyCandidate): string =>
  [c.name, c.instrument].filter(Boolean).join(' · ') || t('import.midi.trackUnnamed', { n: c.trackIndex + 1 });

const BEATS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const BEAT_TYPES = [2, 4, 8, 16];
/** The options plus a file value outside them (e.g. 13/8), so the select shows what the file says. */
const withValue = (options: number[], value: number): number[] =>
  options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
const FIFTHS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];

type MidiStep = 'track' | 'quantise' | 'keyTime' | 'preview';

/**
 * MIDI steps (CAP-4), each only when needed: track pick (several melodic
 * tracks) → quantise with live stats → key/time → the shared preview.
 */
function MidiFlow({ midi, onSaved, onChooseAnother }: { midi: MidiImport; onSaved: () => void; onChooseAnother: () => void }) {
  const t = useT();
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const multiTrack = midi.candidates.length > 1;
  const [step, setStepRaw] = useState<MidiStep>(multiTrack ? 'track' : 'quantise');
  const [trackIndex, setTrackIndex] = useState(midi.preferredTrack);
  const [grid, setGrid] = useState<Grid>('eighth');
  const [prefill, setPrefill] = useState(() => midiPrefill(midi, midi.preferredTrack));
  /** The track the key/time prefill (and any edits on top of it) belongs to. */
  const [prefillTrack, setPrefillTrack] = useState(midi.preferredTrack);
  const [keyFifths, setKeyFifths] = useState(prefill.keyFifths);
  const [beats, setBeats] = useState(prefill.time.beats);
  const [beatType, setBeatType] = useState(prefill.time.beatType);
  const [draft, setDraft] = useState<ImportDraft | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const line = useMemo(() => midiLine(midi, trackIndex, grid), [midi, trackIndex, grid]);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The step whose heading last had focus handed to it (the first step's never does). */
  const focusedStep = useRef(step);

  /** Every step change drops a stale conversion error. */
  const setStep = (next: MidiStep) => {
    setError(null);
    setStepRaw(next);
  };

  // Move focus to the new step's heading so it is not lost to <body> (not on first mount).
  useEffect(() => {
    if (focusedStep.current === step) return;
    focusedStep.current = step;
    heading.current?.focus();
  }, [step]);

  const marker = (
    <div className="row">
      <span className="experimental-chip">{t('library.experimental')}</span>
      <span className="type-body-md">{t('import.midi.experimental')}</span>
    </div>
  );
  const chooseAnother = (
    <button type="button" className="button button--secondary" onClick={onChooseAnother}>
      {t('import.chooseAnother')}
    </button>
  );

  /** A different track brings its own key guess; the same track keeps the learner's key/time edits. */
  const leaveTrackStep = () => {
    if (trackIndex !== prefillTrack) {
      const p = midiPrefill(midi, trackIndex);
      setPrefill(p);
      setPrefillTrack(trackIndex);
      setKeyFifths(p.keyFifths);
      setBeats(p.time.beats);
      setBeatType(p.time.beatType);
    }
    setStep('quantise');
  };

  const preview = () => {
    setError(null);
    const r = convertMidi(midi, { trackIndex, grid, keyFifths, time: { beats, beatType } });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setDraft(r.value);
    setStep('preview');
  };

  if (step === 'preview' && draft) {
    return <Preview draft={draft} onSaved={onSaved} onChooseAnother={onChooseAnother} onBack={() => setStep('keyTime')} />;
  }

  if (step === 'track') {
    return (
      <>
        {marker}
        <h3 className="type-title" ref={heading} tabIndex={-1}>{t('import.midi.trackTitle')}</h3>
        <p className="type-body-md">{t('import.midi.trackHint')}</p>
        <div className="stack" role="group" aria-label={t('import.midi.trackChoice')} data-testid="midi-tracks">
          {midi.candidates.map((c) => (
            <button
              key={c.trackIndex}
              type="button"
              className="choice"
              aria-pressed={trackIndex === c.trackIndex}
              onClick={() => setTrackIndex(c.trackIndex)}
            >
              {t('import.midi.trackOption', {
                label: candidateLabel(t, c),
                stats: t('import.midi.trackStats', {
                  n: c.noteCount,
                  low: noteName(t, c.lowestMidi, namingSettings),
                  high: noteName(t, c.highestMidi, namingSettings),
                }),
              })}
            </button>
          ))}
        </div>
        <div className="row">
          <button type="button" className="button button--primary" onClick={leaveTrackStep}>
            {t('import.midi.next')}
          </button>
          {chooseAnother}
        </div>
      </>
    );
  }

  if (step === 'quantise') {
    return (
      <>
        {marker}
        <h3 className="type-title" ref={heading} tabIndex={-1}>{t('import.midi.quantiseTitle')}</h3>
        <p className="type-body-md">{t('import.midi.quantiseHint')}</p>
        <div className="choice-group" role="group" aria-label={t('import.midi.grid')}>
          {GRIDS.map((g) => (
            <button key={g} type="button" className="choice" aria-pressed={grid === g} onClick={() => setGrid(g)}>
              {t(`import.midi.grid.${g}`)}
            </button>
          ))}
        </div>
        <ul className="midi-stats type-body-md" data-testid="midi-stats" aria-live="polite">
          <li>{t('import.midi.stats.moved', { n: line.stats.moved })}</li>
          <li>{t('import.midi.stats.offGrid', { pct: Math.round(line.stats.offGridRatio * 100) })}</li>
          <li>{t('import.midi.stats.notes', { n: line.stats.noteCount })}</li>
        </ul>
        {line.offGrid && (
          <p className="notice type-body-md" data-testid="import-offgrid">
            {t('import.midi.offGrid')}
          </p>
        )}
        <div className="row">
          <button type="button" className="button button--primary" onClick={() => setStep('keyTime')}>
            {t('import.midi.next')}
          </button>
          {multiTrack && (
            <button type="button" className="button button--secondary" onClick={() => setStep('track')}>
              {t('import.midi.back')}
            </button>
          )}
          {chooseAnother}
        </div>
      </>
    );
  }

  return (
    <>
      {marker}
      <h3 className="type-title" ref={heading} tabIndex={-1}>{t('import.midi.keyTimeTitle')}</h3>
      <label className="midi-field">
        <span className="type-label">{t('import.midi.key')}</span>
        <select className="select" value={keyFifths} onChange={(e) => setKeyFifths(Number(e.target.value))}>
          {FIFTHS.map((f) => (
            <option key={f} value={f}>
              {keyLabel(t, f)}
            </option>
          ))}
        </select>
      </label>
      <p className="type-caption muted">{t(prefill.keyFromFile ? 'import.midi.keyFromFile' : 'import.midi.keyGuessed')}</p>
      <div className="row">
        <label className="midi-field">
          <span className="type-label">{t('import.midi.beats')}</span>
          <select className="select" value={beats} onChange={(e) => setBeats(Number(e.target.value))}>
            {withValue(BEATS, beats).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="midi-field">
          <span className="type-label">{t('import.midi.beatType')}</span>
          <select className="select" value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>
            {withValue(BEAT_TYPES, beatType).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="type-caption muted">{t(prefill.timeFromFile ? 'import.midi.timeFromFile' : 'import.midi.timeDefault')}</p>
      {error && <ErrorNotice error={error} nextKey={midiNextKey(error, true)} />}
      <div className="row">
        <button type="button" className="button button--primary" onClick={preview}>
          {t('import.midi.preview')}
        </button>
        <button type="button" className="button button--secondary" onClick={() => setStep('quantise')}>
          {t('import.midi.back')}
        </button>
        {chooseAnother}
      </div>
    </>
  );
}

/**
 * Import dialog (CAP-3, CAP-4, CAP-5): choose or drop a MusicXML or MIDI file
 * → (MIDI steps) → text summary preview with the range check → save. Every
 * error keeps "Chọn file khác".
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
    if (!r.ok) setPhase({ kind: 'error', error: r.error, midi: isMidiFileName(file.name) });
    else if (r.value.kind === 'midi') setPhase({ kind: 'midi', midi: r.value.midi, ticket });
    else setPhase({ kind: 'preview', draft: r.value.draft, ticket });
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
          <ErrorNotice error={phase.error} nextKey={midiNextKey(phase.error, phase.midi)} />
          <div className="row">
            <button type="button" className="button button--primary" onClick={choose}>
              {t('import.chooseAnother')}
            </button>
          </div>
        </>
      )}
      {phase.kind === 'midi' && <MidiFlow key={phase.ticket} midi={phase.midi} onSaved={saved} onChooseAnother={choose} />}
      {phase.kind === 'preview' && (
        <Preview key={phase.ticket} draft={phase.draft} onSaved={saved} onChooseAnother={choose} />
      )}
    </Dialog>
  );
}
