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

  it('allows ui to import core types only', async () => {
    const typeOnly = await lint('src/ui/Good.ts', "import type { Settings } from '../core/schemas';\nexport type X = Settings;\n");
    expect(typeOnly).toEqual([]);
    const value = await lint('src/ui/Bad.ts', "import { ok } from '../core/result';\nexport const x = ok;\n");
    expect(value.some((m) => m.startsWith('boundaries/dependencies'))).toBe(true);
  });
});
