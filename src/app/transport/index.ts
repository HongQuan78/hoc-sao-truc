/**
 * The app's one transport (AD-7), wired to the audio engine, the library and
 * the Tone voices. Features use `transport` actions and read
 * `useTransportStore`; they never touch the clock or the voices.
 */
import { createVoices } from '../../adapters/audio/voices';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { appError, type AppError } from '../../core/errors';
import { measureTimeline, tempoMap } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import { engine } from '../audio-engine';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useLibraryStore } from '../stores/library-store';
import { sampleUrls } from './samples';
import { createTransport, type LoadedSong, type Transport } from './transport';

export { useTransportStore, INITIAL_TRANSPORT_STATE, type TransportMode, type TransportState } from './store';
export { ANCHOR_KEEP_S, createTransport, LOOKAHEAD_S, START_DELAY_S, TEMPO_SAVE_DELAY_MS, TICK_MS, type AdvanceOutcome, type BeatAt, type LoadedSong, type Transport, type TransportDeps, type TransportEngine } from './transport';
export { SAMPLE_MIDIS, sampleFileOf, sampleUrls } from './samples';

/** The song's notes (cached ExpectedNotes for its transpose), its unrolled bars and its tempo map. */
async function loadSong(scoreId: string): Promise<Result<LoadedSong, AppError>> {
  const score = useLibraryStore.getState().scores.find((s) => s.id === scoreId);
  if (!score) return err(appError('content.schema', `no score ${scoreId}`));
  const notes = await useLibraryStore.getState().expectedNotes(scoreId);
  if (!notes.ok) return notes;
  const tree = parseXmlTree(score.musicXml);
  if (!tree.ok) return tree;
  const bars = measureTimeline(tree.value);
  if (!bars.ok) return bars;
  const tempos = tempoMap(tree.value);
  if (!tempos.ok) return tempos;
  const tempoPct = useLibraryStore.getState().prefs[scoreId]?.tempoPct;
  return ok({ tempos: tempos.value, notes: notes.value, bars: bars.value, tempoPct });
}

export const transport: Transport = createTransport({
  engine,
  loadVoices: (ctx) => createVoices(ctx, sampleUrls()),
  loadSong,
  recordError: recordErrorCode,
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
  requestFrame: (fn) => globalThis.requestAnimationFrame(fn),
  cancelFrame: (id) => globalThis.cancelAnimationFrame(id as number),
  // A failed write is recorded by the store; playback is unaffected.
  saveTempo: (scoreId, pct) => void useLibraryStore.getState().saveTempo(scoreId, pct),
});

// A tempo change made just before the page closes or reloads is still saved.
globalThis.addEventListener?.('pagehide', () => transport.flushTempo());
