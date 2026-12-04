import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { appError } from '../../core/errors';
import { acceptRangeFor, DEFAULT_PITCH_CONFIG, midiToHz } from '../../core/pitch';
import { err, ok } from '../../core/result';
import { DEFAULT_SETTINGS, type FingeringChart, type InstrumentProfile } from '../../core/schemas';
import { bootStorage } from '../storage/boot';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { deriveEngineConfig, startConfigBridge } from './config-bridge';
import { createAudioEngine } from './engine';
import { engine as appEngine } from './index';

const profile = (id: string, tong: string, a4Hz: number): InstrumentProfile => ({
  id,
  name: id,
  fluteType: 'sao-truc',
  tong,
  holes: 6,
  a4Hz,
});

afterEach(() => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  useProfileStore.setState({ profiles: [], loaded: false });
});

describe('deriveEngineConfig (AD-2, AD-3, AD-4)', () => {
  it('keeps the defaults when there is no profile', () => {
    expect(deriveEngineConfig(DEFAULT_SETTINGS, [])).toEqual(DEFAULT_PITCH_CONFIG);
    // A dangling active id is the same as no profile.
    expect(deriveEngineConfig({ ...DEFAULT_SETTINGS, activeProfileId: 'gone' }, [profile('p', 'D', 443)])).toEqual(
      DEFAULT_PITCH_CONFIG,
    );
  });

  it('takes a4Hz from the active profile and acceptHz from its chart range ± one octave', () => {
    const settings = { ...DEFAULT_SETTINGS, activeProfileId: 'rê' };
    const cfg = deriveEngineConfig(settings, [profile('rê', 'D', 442)]);
    // Tông Rê: D5 (74) up two octaves to D7 (98); widened to D4..D8.
    expect(cfg.a4Hz).toBe(442);
    expect(cfg.acceptHz).toEqual(acceptRangeFor(74, 98, 442));
    expect(cfg.acceptHz.min).toBeCloseTo(midiToHz(62, 442), 9);
    expect(cfg.acceptHz.max).toBeCloseTo(midiToHz(110, 442), 9);
  });

  it('a chart that fails to load keeps the profile A4 and the default range', () => {
    const settings = { ...DEFAULT_SETTINGS, activeProfileId: 'x' };
    const cfg = deriveEngineConfig(settings, [profile('x', 'D', 441)], () => err(appError('content.schema')));
    expect(cfg.a4Hz).toBe(441);
    expect(cfg.acceptHz).toEqual(acceptRangeFor(60, 96, 441));
  });
});

describe('startConfigBridge', () => {
  it('switching between profiles at 440 and 443 moves engine.config.a4Hz without a reload', () => {
    const engine = createAudioEngine({
      createContext: () => err(appError('audio.context')),
      openMic: async () => err(appError('mic.denied')),
      createNode: () => {
        throw new Error('unused');
      },
      workletUrl: '',
      setAudioDiagnostics: () => {},
      recordError: () => {},
    });
    useProfileStore.setState({ profiles: [profile('a', 'D', 440), profile('b', 'G', 443)], loaded: true });
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, activeProfileId: 'a' } });
    const stop = startConfigBridge(engine);
    expect(engine.config.a4Hz).toBe(440);

    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, activeProfileId: 'b' } });
    expect(engine.config.a4Hz).toBe(443);
    expect(engine.config.acceptHz).toEqual(acceptRangeFor(67, 91, 443));

    // An A4 change on the active profile also flows through.
    useProfileStore.setState({ profiles: [profile('a', 'D', 440), profile('b', 'G', 444.5)] });
    expect(engine.config.a4Hz).toBe(444.5);
    stop();
  });

  it('uses the injected chart loader', () => {
    const chart: FingeringChart = {
      schemaVersion: 1,
      tong: 'D',
      holes: 6,
      entries: [{ midi: 70, holes: ['open', 'open', 'open', 'open', 'open', 'open'], register: 'base', nameKey: 'fingering.name.none' }],
    };
    const calls: unknown[] = [];
    useProfileStore.setState({ profiles: [profile('a', 'D', 440)] });
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, activeProfileId: 'a' } });
    const stop = startConfigBridge({ configure: (c) => calls.push(c) }, () => ok(chart));
    expect(calls).toEqual([{ a4Hz: 440, gateRms: 0.01, acceptHz: acceptRangeFor(70, 70, 440) }]);
    stop();
  });
});

describe('the exported engine and the real settings store', () => {
  it('follows a non-default Settings.noiseGateRms written through update()', async () => {
    try {
      await bootStorage('config-bridge-gate');
      expect(appEngine.config.gateRms).toBe(DEFAULT_SETTINGS.noiseGateRms);
      const r = await useSettingsStore.getState().update({ noiseGateRms: 0.02 });
      expect(r.ok).toBe(true);
      expect(appEngine.config.gateRms).toBe(0.02);
      const stored = await useStorageStore.getState().db!.Settings.toArray();
      expect(stored[0].noiseGateRms).toBe(0.02);
    } finally {
      useStorageStore.getState().db?.close();
      useStorageStore.setState({ db: null });
    }
  });
});

describe('a gate stored before boot (story 19)', () => {
  it('a stored Settings.noiseGateRms of 0.04 reaches the exported engine on the next boot', async () => {
    const dbName = 'config-bridge-gate-at-boot';
    try {
      // Session 1: store the gate, then close the database.
      await bootStorage(dbName);
      expect((await useSettingsStore.getState().update({ noiseGateRms: 0.04 })).ok).toBe(true);
      useStorageStore.getState().db?.close();
      useStorageStore.setState({ db: null });

      // A fresh page: in-memory settings are back to the defaults.
      useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
      expect(appEngine.config.gateRms).toBe(DEFAULT_SETTINGS.noiseGateRms);

      // Session 2: boot reads the stored row.
      await bootStorage(dbName);
      expect(useSettingsStore.getState().settings.noiseGateRms).toBe(0.04);
      expect(appEngine.config.gateRms).toBe(0.04);
    } finally {
      useStorageStore.getState().db?.close();
      useStorageStore.setState({ db: null });
    }
  });
});
