import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import {
  convertMidi,
  GRIDS,
  isMidiFileName,
  midiLine,
  midiPrefill,
  prepareImport,
  SCORE_FILE_ACCEPT,
  type Grid,
  type ImportDraft,
  type MelodyCandidate,
  type MidiImport,
  type PartsImport,
} from '../../app/library/import';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { toast } from '../../app/toast';
import type { AppError } from '../../core/errors';
import type { Score } from '../../core/schemas';
import { AlertIcon, Button, Dialog, FileIcon, InfoIcon, Notice, Skeleton, UploadIcon, useDelayedVisibility } from '../../ui';
import { ChoiceList, FileRow, FooterSlot, FormatChips, formatSize, ImportFooter, keyLabel, noteName } from './import-frame';
import { ImportPreview } from './ImportPreview';
import { PartsFlow } from './PartStep';

type FileInfo = { name: string; size: number };

type Phase =
  | { kind: 'choose' }
  | { kind: 'reading'; file: FileInfo }
  | { kind: 'error'; error: AppError; midi: boolean; file: FileInfo }
  | { kind: 'preview'; draft: ImportDraft; ticket: number }
  | { kind: 'parts'; parts: PartsImport; ticket: number }
  | { kind: 'midi'; midi: MidiImport; ticket: number };

/** MIDI-specific next steps for a melody-less or damaged MIDI file, else the registry's. */
function midiNextKey(error: AppError, midi: boolean): string | undefined {
  if (!midi) return undefined;
  if (error.code === 'import.noMelody') return 'import.midi.noMelodyNext';
  if (error.code === 'import.badFile') return 'import.midi.badFileNext';
  return undefined;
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
function MidiFlow({ midi, onSaved, onChooseAnother }: { midi: MidiImport; onSaved: (score: Score) => void; onChooseAnother: () => void }) {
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
    <div className="import-midi-marker">
      <span className="experimental-chip">{t('library.experimental')}</span>
      <span className="import-muted">{t('import.midi.experimental')}</span>
    </div>
  );
  const chooseAnother = <Button onClick={onChooseAnother}>{t('import.chooseAnother')}</Button>;
  const footer = (back: (() => void) | null, next: { label: string; run: () => void }) => (
    <ImportFooter>
      {chooseAnother}
      {back && <Button onClick={back}>{t('import.midi.back')}</Button>}
      <span className="import-footer__spacer" />
      <Button variant="primary-lg" onClick={next.run}>
        {next.label}
      </Button>
    </ImportFooter>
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
    return <ImportPreview draft={draft} onSaved={onSaved} onChooseAnother={onChooseAnother} onBack={() => setStep('keyTime')} />;
  }

  if (step === 'track') {
    return (
      <>
        {marker}
        <h3 className="import-step-title" ref={heading} tabIndex={-1}>
          {t('import.midi.trackTitle')}
        </h3>
        <p className="import-muted">{t('import.midi.trackHint')}</p>
        <ChoiceList
          label={t('import.midi.trackChoice')}
          testId="midi-tracks"
          value={trackIndex}
          onChange={setTrackIndex}
          options={midi.candidates.map((c) => ({
            value: c.trackIndex,
            title: candidateLabel(t, c),
            lines: [
              {
                text: t('import.midi.trackStats', {
                  n: c.noteCount,
                  low: noteName(t, c.lowestMidi, namingSettings),
                  high: noteName(t, c.highestMidi, namingSettings),
                }),
              },
            ],
          }))}
        />
        {footer(null, { label: t('import.midi.next'), run: leaveTrackStep })}
      </>
    );
  }

  if (step === 'quantise') {
    return (
      <>
        {marker}
        <h3 className="import-step-title" ref={heading} tabIndex={-1}>
          {t('import.midi.quantiseTitle')}
        </h3>
        <p className="import-muted">{t('import.midi.quantiseHint')}</p>
        <div className="choice-group" role="group" aria-label={t('import.midi.grid')}>
          {GRIDS.map((g) => (
            <button key={g} type="button" className="choice" aria-pressed={grid === g} onClick={() => setGrid(g)}>
              {t(`import.midi.grid.${g}`)}
            </button>
          ))}
        </div>
        <ul className="midi-stats" data-testid="midi-stats" aria-live="polite">
          <li>{t('import.midi.stats.moved', { n: line.stats.moved })}</li>
          <li>{t('import.midi.stats.offGrid', { pct: Math.round(line.stats.offGridRatio * 100) })}</li>
          <li>{t('import.midi.stats.notes', { n: line.stats.noteCount })}</li>
        </ul>
        {line.offGrid && (
          <Notice tone="warn" data-testid="import-offgrid">
            <p>{t('import.midi.offGrid')}</p>
          </Notice>
        )}
        {footer(multiTrack ? () => setStep('track') : null, { label: t('import.midi.next'), run: () => setStep('keyTime') })}
      </>
    );
  }

  return (
    <>
      {marker}
      <h3 className="import-step-title" ref={heading} tabIndex={-1}>
        {t('import.midi.keyTimeTitle')}
      </h3>
      <label className="midi-field">
        <span className="import-label">{t('import.midi.key')}</span>
        <select className="select" value={keyFifths} onChange={(e) => setKeyFifths(Number(e.target.value))}>
          {FIFTHS.map((f) => (
            <option key={f} value={f}>
              {keyLabel(t, f)}
            </option>
          ))}
        </select>
      </label>
      <p className="import-muted">{t(prefill.keyFromFile ? 'import.midi.keyFromFile' : 'import.midi.keyGuessed')}</p>
      <div className="import-row">
        <label className="midi-field">
          <span className="import-label">{t('import.midi.beats')}</span>
          <select className="select" value={beats} onChange={(e) => setBeats(Number(e.target.value))}>
            {withValue(BEATS, beats).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
        <label className="midi-field">
          <span className="import-label">{t('import.midi.beatType')}</span>
          <select className="select" value={beatType} onChange={(e) => setBeatType(Number(e.target.value))}>
            {withValue(BEAT_TYPES, beatType).map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="import-muted">{t(prefill.timeFromFile ? 'import.midi.timeFromFile' : 'import.midi.timeDefault')}</p>
      {error && <ErrorNotice error={error} nextKey={midiNextKey(error, true)} />}
      {footer(() => setStep('quantise'), { label: t('import.midi.preview'), run: preview })}
    </>
  );
}

/** Parsing: the preview's geometry as a skeleton (after 150ms) under the file row and the status line. */
function Reading({ file, onCancel }: { file: FileInfo; onCancel: () => void }) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const showSkeleton = useDelayedVisibility(true);
  return (
    <>
      <FileRow name={file.name} detail={formatSize(t, file.size, lang)} />
      <p className="import-muted" role="status">
        {t('import.reading')}
      </p>
      {showSkeleton && (
        <div className="import-skeleton" aria-hidden="true" data-testid="import-skeleton">
          <Skeleton height="96px" radius="var(--rounded-lg)" />
          <div className="import-skeleton__fields">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height="44px" radius="var(--rounded-md)" />
            ))}
          </div>
          <Skeleton height="88px" radius="var(--rounded-lg)" />
        </div>
      )}
      <ImportFooter>
        <span className="import-footer__spacer" />
        <Button onClick={onCancel}>{t('import.cancel')}</Button>
      </ImportFooter>
    </>
  );
}

/** A file that could not be imported: the reason, what to try, the file row; never a dead end. */
function ImportError({ phase, onChoose, onClose }: { phase: Extract<Phase, { kind: 'error' }>; onChoose: () => void; onClose: () => void }) {
  const t = useT();
  const lang = useSettingsStore((s) => s.settings.language);
  const { error, file } = phase;
  return (
    <>
      <div className="import-error" role="alert" data-code={error.code} data-testid="import-error">
        <span className="import-error__icon" aria-hidden="true">
          <AlertIcon />
        </span>
        <div className="import-error__text">
          <h3 className="import-error__title">{t(`error.${error.code}.title`)}</h3>
          <p className="import-muted">{t(midiNextKey(error, phase.midi) ?? `error.${error.code}.next`)}</p>
        </div>
      </div>
      <FileRow name={file.name} detail={t('import.fileError', { size: formatSize(t, file.size, lang) })} error />
      <ImportFooter>
        <Button variant="ghost" onClick={onClose}>
          {t('import.close')}
        </Button>
        <span className="import-footer__spacer" />
        <Button variant="primary-lg" icon={<UploadIcon />} onClick={onChoose}>
          {t('import.chooseAnother')}
        </Button>
      </ImportFooter>
    </>
  );
}

/** The empty step: the dashed drop box with "Chọn file", formats, the MuseScore tip. */
function ChooseFile({ onChoose, onClose }: { onChoose: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <>
      <p className="import-muted">{t('import.blurb')}</p>
      <div className="import-drop">
        <span className="import-drop__icon" aria-hidden="true">
          <UploadIcon />
        </span>
        <h3 className="import-drop__title fine-pointer-only">{t('import.dropHere')}</h3>
        <span className="import-drop__or fine-pointer-only">{t('import.or')}</span>
        <Button variant="primary-lg" icon={<FileIcon />} onClick={onChoose}>
          {t('import.choose')}
        </Button>
        <FormatChips t={t} full />
      </div>
      <div className="import-tip">
        <InfoIcon aria-hidden="true" />
        <div>
          <p className="import-tip__title">{t('import.tip.title')}</p>
          <p className="import-muted">{t('import.tip.body')}</p>
        </div>
      </div>
      <ImportFooter>
        <span className="import-footer__note">{t('import.localOnly')}</span>
        <span className="import-footer__spacer" />
        <Button onClick={onClose}>{t('import.close')}</Button>
      </ImportFooter>
    </>
  );
}

/**
 * Import dialog (CAP-3, CAP-4, CAP-5; key-import mock): choose or drop a
 * MusicXML or MIDI file → (pick the melody part, or the MIDI steps) → preview
 * with the range check → "Lưu bài". Saving closes the dialog, opens Library
 * (which scrolls to and highlights the new card) and shows the "Mở bài" toast.
 * Every error keeps "Chọn file khác".
 */
export function ImportDialog() {
  const t = useT();
  const request = useLibraryStore((s) => s.importRequest);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef(0);

  const read = useCallback(async (file: File) => {
    const ticket = ++latest.current;
    const info = { name: file.name, size: file.size };
    setPhase({ kind: 'reading', file: info });
    const r = await prepareImport(file);
    if (ticket !== latest.current) return; // a newer file (or "Huỷ") replaced this one
    if (!r.ok) setPhase({ kind: 'error', error: r.error, midi: isMidiFileName(file.name), file: info });
    else if (r.value.kind === 'midi') setPhase({ kind: 'midi', midi: r.value.midi, ticket });
    else if (r.value.kind === 'parts') setPhase({ kind: 'parts', parts: r.value.parts, ticket });
    else setPhase({ kind: 'preview', draft: r.value.draft, ticket });
  }, []);

  useEffect(() => {
    if (request.file) void read(request.file);
  }, [request.nonce, request.file, read]);

  const close = () => useLibraryStore.getState().closeImport();
  const choose = () => input.current?.click();
  const cancel = () => {
    latest.current++;
    setPhase({ kind: 'choose' });
  };

  const saved = (score: Score) => {
    close();
    if (window.location.hash !== hrefs.library()) window.location.hash = hrefs.library();
    toast.show({
      message: t('library.added', { title: score.title }),
      action: {
        label: t('library.openSong'),
        run: () => {
          window.location.hash = hrefs.song(score.id);
        },
      },
    });
  };

  return (
    <Dialog
      title={t('import.title')}
      closeLabel={t('import.close')}
      onClose={close}
      testId="import-dialog"
      footer={<div ref={setFooter} className="import-footer" />}
    >
      <FooterSlot.Provider value={footer}>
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
        {phase.kind === 'choose' && <ChooseFile onChoose={choose} onClose={close} />}
        {phase.kind === 'reading' && <Reading file={phase.file} onCancel={cancel} />}
        {phase.kind === 'error' && <ImportError phase={phase} onChoose={choose} onClose={close} />}
        {phase.kind === 'midi' && <MidiFlow key={phase.ticket} midi={phase.midi} onSaved={saved} onChooseAnother={choose} />}
        {phase.kind === 'parts' && <PartsFlow key={phase.ticket} parts={phase.parts} onSaved={saved} onChooseAnother={choose} />}
        {phase.kind === 'preview' && <ImportPreview key={phase.ticket} draft={phase.draft} onSaved={saved} onChooseAnother={choose} />}
      </FooterSlot.Provider>
    </Dialog>
  );
}
