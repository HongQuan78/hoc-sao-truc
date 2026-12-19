// @vitest-environment node
/**
 * Proves the lint gate catches the violations the spine forbids (AD-1, AD-11):
 * a feature importing adapters/ or another feature, core importing React,
 * and a JSX string literal in a feature or ui component.
 */
import { ESLint } from 'eslint';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });

async function lint(relPath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: resolve(root, relPath) });
  return result.messages.map((m) => `${m.ruleId ?? 'fatal'}: ${m.message}`);
}

describe('lint gate', { timeout: 60_000 }, () => {
  it('fails when features/tuner imports adapters/', async () => {
    const messages = await lint(
      'src/features/tuner/Bad.tsx',
      "import { openDb } from '../../adapters/storage/db';\nexport const x = openDb;\n",
    );
    expect(messages.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });

  it('fails when app/ outside app/data imports adapters/storage (AD-8)', async () => {
    const messages = await lint('src/app/stores/Bad.ts', "import { openDb } from '../../adapters/storage/db';\nexport const x = openDb;\n");
    expect(messages.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });

  it('allows app/data to import adapters/storage (AD-8)', async () => {
    const messages = await lint('src/app/data/x.ts', "import { openDb } from '../../adapters/storage/db';\nexport const x = openDb;\n");
    expect(messages).toEqual([]);
  });

  it('fails when features/tuner imports features/library', async () => {
    const messages = await lint(
      'src/features/tuner/Bad.tsx',
      "import { LibraryScreen } from '../library/LibraryScreen';\nexport const x = LibraryScreen;\n",
    );
    expect(messages.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });

  it('allows a feature to import core, app, ui and its own files', async () => {
    const messages = await lint(
      'src/features/tuner/Good.tsx',
      [
        "import { ok } from '../../core/result';",
        "import { useT } from '../../app/i18n';",
        "import { Placeholder } from '../../ui';",
        "import { TunerScreen } from './TunerScreen';",
        'export const x = [ok, useT, Placeholder, TunerScreen];',
        '',
      ].join('\n'),
    );
    expect(messages).toEqual([]);
  });

  it('fails on a JSX string literal in a feature', async () => {
    const messages = await lint('src/features/tuner/Bad.tsx', 'export const X = () => <p>Xin chào</p>;\n');
    expect(messages.some((m) => m.startsWith('react/jsx-no-literals'))).toBe(true);
  });

  it('fails on a JSX string literal in ui', async () => {
    const messages = await lint('src/ui/Bad.tsx', "export const X = () => <p>{'Hello'}</p>;\n");
    expect(messages.some((m) => m.startsWith('react/jsx-no-literals'))).toBe(true);
  });

  it('fails when core imports React or adapters', async () => {
    const messages = await lint(
      'src/core/bad.ts',
      "import { useState } from 'react';\nimport { openDb } from '../adapters/storage/db';\nexport const x = [useState, openDb];\n",
    );
    expect(messages.some((m) => m.startsWith('no-restricted-imports'))).toBe(true);
    expect(messages.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });

  describe('AD-2: AudioContext and getUserMedia only in app/audio-engine and adapters/audio', () => {
    const banned: [string, string][] = [
      ['new AudioContext', 'export const c = new AudioContext();\n'],
      ['webkitAudioContext', 'export const c = new webkitAudioContext();\n'],
      ['globalThis.webkitAudioContext', 'export const C = (globalThis as Record<string, unknown>).webkitAudioContext;\n'],
      ['window.AudioContext', 'export const C = window.AudioContext;\n'],
      ['new OfflineAudioContext', 'export const c = new OfflineAudioContext(1, 128, 48000);\n'],
      ['new AudioWorkletNode', 'declare const ctx: BaseAudioContext;\nexport const n = new AudioWorkletNode(ctx, "x");\n'],
      [
        'new MediaStreamAudioSourceNode',
        'declare const ctx: AudioContext, s: MediaStream;\nexport const n = new MediaStreamAudioSourceNode(ctx, { mediaStream: s });\n',
      ],
      ['new MediaRecorder', 'declare const s: MediaStream;\nexport const r = new MediaRecorder(s);\n'],
      ['webkitGetUserMedia', 'export const g = (navigator as unknown as Record<string, unknown>).webkitGetUserMedia;\n'],
      ['navigator.mediaDevices', 'export const p = navigator.mediaDevices.getUserMedia({ audio: true });\n'],
      ['destructured mediaDevices', 'const { mediaDevices } = navigator;\nexport const m = mediaDevices;\n'],
      ["computed ['mediaDevices']", "export const g = navigator['mediaDevices'];\n"],
    ];
    for (const where of ['src/features/tuner/Bad.ts', 'src/app/practice/bad.ts', 'src/ui/Bad.ts', 'src/core/bad.ts']) {
      it.each(banned)(`fails on %s in ${where}`, async (_name, code) => {
        const messages = await lint(where, code);
        expect(messages.some((m) => /^no-restricted-(globals|syntax)/.test(m)), messages.join('\n')).toBe(true);
      });
    }

    it.each(['src/app/audio-engine/x.ts', 'src/adapters/audio/x.ts'])('allows them in %s', async (where) => {
      const messages = await lint(
        where,
        'export const c = new AudioContext();\nexport const p = navigator.mediaDevices.getUserMedia({ audio: true });\nexport const w = window.AudioContext;\n',
      );
      expect(messages).toEqual([]);
    });

    it('allows a feature to use the engine subscription', async () => {
      const messages = await lint(
        'src/features/tuner/Good.ts',
        "import { engine } from '../../app/audio-engine';\nexport const off = engine.pitch.subscribe(() => {});\n",
      );
      expect(messages).toEqual([]);
    });
  });

  describe('story 38: server ↔ web boundary', () => {
    it('fails when server/ imports src/app', async () => {
      const messages = await lint('server/src/routes/bad.ts', "import { useT } from '../../../src/app/i18n';\nexport const x = useT;\n");
      expect(messages.some((m) => m.startsWith('no-restricted-imports')), messages.join('\n')).toBe(true);
    });

    it.each([
      ['src/adapters', "import { openDb } from '../../../src/adapters/storage/db';\nexport const x = openDb;\n"],
      ['src/features', "import { TunerScreen } from '../../../src/features/tuner/TunerScreen';\nexport const x = TunerScreen;\n"],
      ['src/ui', "import { Placeholder } from '../../../src/ui';\nexport const x = Placeholder;\n"],
      ['src/content', "import vi from '../../../src/content/i18n/vi.json';\nexport const x = vi;\n"],
      ['src/test-fixtures', "import { x as y } from '../../../src/test-fixtures/x';\nexport const x = y;\n"],
      ['src/App', "import { App } from '../../../src/App';\nexport const x = App;\n"],
      ['react', "import { useState } from 'react';\nexport const x = useState;\n"],
      ['dexie', "import Dexie from 'dexie';\nexport const x = Dexie;\n"],
    ])('fails when server/ imports %s', async (_name, code) => {
      const messages = await lint('server/src/services/bad.ts', code);
      expect(messages.some((m) => m.startsWith('no-restricted-imports')), messages.join('\n')).toBe(true);
    });

    it('allows server/ to import src/core and its own files', async () => {
      const messages = await lint(
        'server/src/routes/good.ts',
        [
          "import { HEALTH_PATH } from '../../../src/core/api/health';",
          "import { ok } from '../../../src/core/result';",
          "import { createHealthService } from '../services/health';",
          'export const x = [HEALTH_PATH, ok, createHealthService];',
          '',
        ].join('\n'),
      );
      expect(messages).toEqual([]);
    });

    it('does not flag package subpaths named server (react-dom/server) in src/', async () => {
      const messages = await lint(
        'src/app/x.ts',
        "import { renderToString } from 'react-dom/server';\nexport const x = renderToString;\n",
      );
      expect(messages.filter((m) => m.startsWith('no-restricted-imports'))).toEqual([]);
    });

    it.each(['src/app/stores/bad.ts', 'src/core/bad.ts', 'src/features/tuner/Bad.ts', 'src/test-fixtures/bad.ts'])(
      'fails when %s imports server/',
      async (where) => {
        const up = '../'.repeat(where.split('/').length - 1);
        const messages = await lint(where, `import { buildApp } from '${up}server/src/app';\nexport const x = buildApp;\n`);
        expect(messages.some((m) => m.startsWith('no-restricted-imports')), messages.join('\n')).toBe(true);
      },
    );
  });

  it('allows ui to import core types only', async () => {
    const typeOnly = await lint('src/ui/Good.ts', "import type { Settings } from '../core/schemas';\nexport type X = Settings;\n");
    expect(typeOnly).toEqual([]);
    const value = await lint('src/ui/Bad.ts', "import { ok } from '../core/result';\nexport const x = ok;\n");
    expect(value.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });
});
