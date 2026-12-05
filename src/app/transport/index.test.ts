import 'fake-indexeddb/auto';
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { parseScore } from '../../core/musicxml';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { bootStorage } from '../storage/boot';
import { useLibraryStore } from '../stores/library-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { INITIAL_TRANSPORT_STATE, START_DELAY_S, transport, useTransportStore } from './index';

/** The production transport and `loadSong`, with only the Tone voices and the AudioContext faked. */
const voices = vi.hoisted(() => ({ playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn(), create: vi.fn() }));
vi.mock('../../adapters/audio/voices', () => ({
  createVoices: (...args: unknown[]) => voices.create(...args),
}));

class FakeAudioContext extends EventTarget {
  static instances: FakeAudioContext[] = [];
  state = 'running';
  sampleRate = 48000;
  baseLatency = 0.005;
  outputLatency = 0.02;
  currentTime = 1;
  destination = {};
  constructor() {
    super();
    FakeAudioContext.instances.push(this);
  }
  resume = vi.fn(async () => {
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
  });
  suspend = vi.fn(async () => {});
}

const ok = <T,>(value: T) => ({ ok: true as const, value });
let counter = 0;

beforeEach(async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  voices.playNote.mockReset();
  voices.create.mockImplementation(async () => ok({ playNote: voices.playNote, click: voices.click, stopAll: voices.stopAll, dispose: voices.dispose }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  transport.dropVoices();
  await bootStorage(`transport-wiring-test-${++counter}`);
});

afterEach(() => {
  transport.unload();
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  vi.unstubAllGlobals();
});

describe('transport wiring: loadSong builds the tempo map (story 21)', () => {
  it('an imported multi-tempo score plays each section at its own tempo', async () => {
    const musicXml = FIXTURES['tempo-change.musicxml'];
    const tree = parseXmlTree(musicXml);
    if (!tree.ok) throw new Error('fixture');
    const parsed = parseScore(tree.value, 'tempo-change.musicxml');
    if (!parsed.ok) throw new Error('fixture');
    const saved = await useLibraryStore.getState().saveImport({ musicXml, meta: parsed.value.meta, notes: parsed.value.notes }, 0);
    if (!saved.ok) throw new Error('save');

    await transport.load(saved.value.id);
    expect(useTransportStore.getState().songStatus).toBe('ready');
    transport.play();
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    const ctx = FakeAudioContext.instances.at(-1)!;
    const t0 = ctx.currentTime + START_DELAY_S;
    // Beats 0–6 at 90, 6–8 at 100, 8–14 at 120: run the clock to beat ~11.
    while (ctx.currentTime < t0 + 6.8) {
      ctx.currentTime += 0.025;
      transport.tick();
    }
    const starts = voices.playNote.mock.calls.map((c) => c[1] as number);
    expect(starts.length).toBeGreaterThanOrEqual(11);
    expect(starts[1] - starts[0]).toBeCloseTo(60 / 90, 9); // beats 0 → 1
    expect(starts[8] - starts[7]).toBeCloseTo(0.5, 9); // beats 8 → 9
    expect(starts[7]).toBeCloseTo(t0 + 6 * (60 / 90) + 2 * 0.6, 9);
    expect(transport.beatAt(ctx.currentTime)?.msPerBeat).toBeCloseTo(500, 9);
  });
});
