/**
 * Hidden raw pitch readout at #/dev/pitch (story 2 human checkpoint and the
 * Playwright latency harness). Not linked from the nav.
 *
 * Frames are read only through `engine.pitch.subscribe` into refs and drawn on
 * requestAnimationFrame by writing text straight into the DOM (AD-3); React
 * state only holds the low-rate engine state and the last error.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { engine } from '../../app/audio-engine';
import { useT } from '../../app/i18n';
import type { AppError } from '../../core/errors';
import {
  benchmarkDetector,
  centsOf,
  DEFAULT_PITCH_CONFIG,
  notePartsOf,
  type BenchmarkResult,
  type PitchFrame,
} from '../../core/pitch';
import { Placeholder } from '../../ui';

const NOTE_KEYS = ['C', 'Csharp', 'D', 'Dsharp', 'E', 'F', 'Fsharp', 'G', 'Gsharp', 'A', 'Asharp', 'B'] as const;

/** A run of voiced frames on one note, summarised for the harness. */
type Segment = { midi: number; frames: number; medianCents: number; maxAbsCents: number; t0: number };
type OpenSegment = { midi: number; cents: number[]; t0: number };

const MIN_SEGMENT_FRAMES = 10;
const MAX_KEPT = 50;

function closeSegment(seg: OpenSegment | null, out: Segment[]): void {
  if (!seg || seg.cents.length < MIN_SEGMENT_FRAMES) return;
  const sorted = [...seg.cents].sort((a, b) => a - b);
  out.push({
    midi: seg.midi,
    frames: seg.cents.length,
    medianCents: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
    maxAbsCents: Number(Math.max(...seg.cents.map(Math.abs)).toFixed(2)),
    t0: Number(seg.t0.toFixed(4)),
  });
  if (out.length > MAX_KEPT) out.shift();
}

export function DevPitchScreen() {
  const t = useT();
  const state = useSyncExternalStore(engine.subscribeState, () => engine.state);
  const [error, setError] = useState<AppError | null>(engine.lastError);
  const [bench, setBench] = useState<BenchmarkResult | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);

  const noteRef = useRef<HTMLParagraphElement>(null);
  const hzRef = useRef<HTMLElement>(null);
  const centsRef = useRef<HTMLElement>(null);
  const rmsRef = useRef<HTMLElement>(null);
  const clarityRef = useRef<HTMLElement>(null);
  const latencyRef = useRef<HTMLElement>(null);
  const harnessRef = useRef<HTMLOutputElement>(null);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    let latest: PitchFrame | null = null;
    let dirty = false;
    let lastOnset: number | null = null;
    let pendingOnset: number | null = null;
    let open: OpenSegment | null = null;
    const segments: Segment[] = [];
    const latencies: number[] = [];
    let harnessDirty = false;

    const unsubscribe = engine.pitch.subscribe((frame) => {
      latest = frame;
      dirty = true;
      const onsetT = frame.debug?.onsetT ?? null;
      if (frame.midi !== null) {
        if (onsetT !== null && onsetT !== lastOnset) {
          lastOnset = onsetT;
          pendingOnset = onsetT;
        }
        const n = Math.round(frame.midi);
        if (open && open.midi === n) open.cents.push(centsOf(frame.midi));
        else {
          closeSegment(open, segments);
          open = { midi: n, cents: [centsOf(frame.midi)], t0: frame.t };
          harnessDirty = true;
        }
      } else if (open) {
        closeSegment(open, segments);
        open = null;
        harnessDirty = true;
      }
    });

    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const tr = tRef.current;
      if (pendingOnset !== null) {
        // Latency = display time − onset sample time + reported input latency (spec Design Notes).
        const timing = engine.timing();
        if (timing) {
          const ms = (timing.now - pendingOnset + timing.inputLatencyS) * 1000;
          latencies.push(Number(ms.toFixed(1)));
          if (latencies.length > MAX_KEPT) latencies.shift();
          if (latencyRef.current) latencyRef.current.textContent = tr('devPitch.value.ms', { ms: ms.toFixed(0) });
          harnessDirty = true;
        }
        pendingOnset = null;
      }
      if (harnessDirty && harnessRef.current) {
        harnessRef.current.dataset.latencies = JSON.stringify(latencies);
        harnessRef.current.dataset.segments = JSON.stringify(segments);
        harnessDirty = false;
      }
      if (!dirty || !latest) return;
      dirty = false;
      const f: PitchFrame = latest;
      const none = tr('devPitch.value.none');
      if (rmsRef.current) rmsRef.current.textContent = f.rms.toFixed(4);
      if (clarityRef.current) clarityRef.current.textContent = f.clarity.toFixed(3);
      if (f.midi === null || f.hz === null) {
        if (noteRef.current) noteRef.current.textContent = none;
        if (hzRef.current) hzRef.current.textContent = none;
        if (centsRef.current) centsRef.current.textContent = none;
        return;
      }
      const { pitchClass, octave } = notePartsOf(f.midi);
      const cents = centsOf(f.midi);
      if (noteRef.current) {
        noteRef.current.textContent = tr('devPitch.value.note', { name: tr(`devPitch.note.${NOTE_KEYS[pitchClass]}`), octave });
      }
      if (hzRef.current) hzRef.current.textContent = tr('devPitch.value.hz', { hz: f.hz.toFixed(1) });
      if (centsRef.current) {
        centsRef.current.textContent = tr('devPitch.value.cents', { cents: `${cents >= 0 ? '+' : ''}${cents.toFixed(0)}` });
      }
    };
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      unsubscribe();
    };
  }, []);

  const onTap = () => {
    // Called synchronously inside the click: the engine creates/resumes the context here (AD-2).
    const pending = engine.state === 'needsGesture' ? engine.resume() : engine.start();
    void pending.then((r) => setError(r.ok ? null : r.error));
  };

  const onBench = () => {
    setBenchRunning(true);
    // One macrotask first so the busy label paints before the synchronous run.
    setTimeout(() => {
      try {
        // Lowest pitch in use, never above the default C3: the largest lag range (story 19).
        const minHz = Math.min(engine.config.acceptHz.min, DEFAULT_PITCH_CONFIG.acceptHz.min);
        setBench(benchmarkDetector({ now: () => performance.now(), minHz }));
      } finally {
        setBenchRunning(false);
      }
    }, 0);
  };

  const none = t('devPitch.value.none');
  const label = state === 'needsGesture' ? t('devPitch.resume') : t('devPitch.start');
  const ms = (v: number) => t('devPitch.bench.value.ms', { ms: v.toFixed(2) });

  return (
    <Placeholder title={t('devPitch.title')} blurb={t('devPitch.blurb')}>
      <p>
        <button type="button" className="button button--primary" onClick={onTap} data-testid="dev-pitch-start">
          {label}
        </button>
      </p>
      <p className="type-body-md" role="status" data-testid="dev-pitch-state" data-state={state}>
        {t(`devPitch.state.${state}`)}
      </p>
      {error && (
        <div role="alert" data-testid="dev-pitch-error" data-code={error.code}>
          <p className="type-title">{t(`error.${error.code}.title`)}</p>
          <p className="type-body-md">{t(`error.${error.code}.next`)}</p>
        </div>
      )}
      <p className="type-display-note" ref={noteRef} data-testid="dev-pitch-note">
        {none}
      </p>
      <dl className="type-body-lg">
        <dt className="type-label">{t('devPitch.label.hz')}</dt>
        <dd className="type-numeric" ref={hzRef} data-testid="dev-pitch-hz">
          {none}
        </dd>
        <dt className="type-label">{t('devPitch.label.cents')}</dt>
        <dd className="type-numeric" ref={centsRef} data-testid="dev-pitch-cents">
          {none}
        </dd>
        <dt className="type-label">{t('devPitch.label.rms')}</dt>
        <dd className="type-numeric" ref={rmsRef} data-testid="dev-pitch-rms">
          {none}
        </dd>
        <dt className="type-label">{t('devPitch.label.clarity')}</dt>
        <dd className="type-numeric" ref={clarityRef} data-testid="dev-pitch-clarity">
          {none}
        </dd>
        <dt className="type-label">{t('devPitch.label.latency')}</dt>
        <dd className="type-numeric" ref={latencyRef} data-testid="dev-pitch-latency">
          {none}
        </dd>
      </dl>
      <output hidden ref={harnessRef} data-testid="dev-pitch-harness" data-latencies="[]" data-segments="[]" />
      <section aria-labelledby="dev-pitch-bench-title">
        <h2 className="type-title" id="dev-pitch-bench-title">
          {t('devPitch.bench.title')}
        </h2>
        <p className="type-body-md">{t('devPitch.bench.blurb')}</p>
        <p>
          <button
            type="button"
            className="button button--secondary"
            onClick={onBench}
            disabled={benchRunning}
            data-testid="dev-pitch-bench-run"
          >
            {benchRunning ? t('devPitch.bench.running') : t('devPitch.bench.run')}
          </button>
        </p>
        {bench && (
          <dl
            className="type-body-lg"
            data-testid="dev-pitch-bench"
            data-mean-ms={bench.meanMs}
            data-p95-ms={bench.p95Ms}
            data-max-ms={bench.maxMs}
            data-budget-ms={bench.budgetMs}
            data-load-pct={bench.loadPct}
            data-ok={String(bench.ok)}
          >
            <dt className="type-label">{t('devPitch.bench.label.mean')}</dt>
            <dd className="type-numeric">{ms(bench.meanMs)}</dd>
            <dt className="type-label">{t('devPitch.bench.label.percentile')}</dt>
            <dd className="type-numeric">{ms(bench.p95Ms)}</dd>
            <dt className="type-label">{t('devPitch.bench.label.max')}</dt>
            <dd className="type-numeric">{ms(bench.maxMs)}</dd>
            <dt className="type-label">{t('devPitch.bench.label.budget')}</dt>
            <dd className="type-numeric">{ms(bench.budgetMs)}</dd>
            <dt className="type-label">{t('devPitch.bench.label.load')}</dt>
            <dd className="type-numeric">{t('devPitch.bench.value.pct', { pct: bench.loadPct.toFixed(1) })}</dd>
            <dt className="type-label">{t('devPitch.bench.label.verdict')}</dt>
            <dd className="type-title" data-testid="dev-pitch-bench-verdict">
              {bench.ok ? t('devPitch.bench.verdict.ok') : t('devPitch.bench.verdict.risk')}
            </dd>
          </dl>
        )}
      </section>
    </Placeholder>
  );
}
