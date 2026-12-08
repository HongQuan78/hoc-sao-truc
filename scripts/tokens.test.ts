// @vitest-environment node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DESIGN_MD_PATH, TOKENS_CSS_PATH, generateTokensCss } from './gen-tokens.ts';

/** Token names retired by direction C (story 24). None may be emitted again. */
const RETIRED_VARIABLES = [
  '--color-accent-bamboo',
  '--color-accent-bamboo-glow',
  '--color-feedback-offpitch-fill',
  '--spacing-rail-width',
  '--spacing-transport-height',
  '--type-label-letter-spacing',
];

const UI_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../src/ui');

describe('ui/tokens.css', () => {
  it('is in sync with DESIGN.md (run `npm run tokens` if this fails)', () => {
    const expected = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    const actual = readFileSync(TOKENS_CSS_PATH, 'utf8');
    expect(actual.replace(/\r\n/g, '\n')).toBe(expected);
  });

  it('maps *-dark twins under [data-theme="dark"]', () => {
    const css = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"]'));
    expect(darkBlock).toContain('--color-surface: #0E1014;');
    expect(css).toContain('--color-surface: #FFFFFF;');
  });

  it('emits none of the retired variable names', () => {
    const css = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    for (const name of RETIRED_VARIABLES) {
      expect(css).not.toContain(`${name}:`);
    }
  });

  it('declares every CSS variable that base.css and PitchTrail.tsx read', () => {
    const tokens = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    const base = readFileSync(resolve(UI_DIR, 'base.css'), 'utf8');
    const trail = readFileSync(resolve(UI_DIR, 'PitchTrail.tsx'), 'utf8');
    const declared = new Set([...(tokens + base).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([
      ...[...base.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]),
      ...[...trail.matchAll(/(?:getPropertyValue|\bv)\(\s*'(--[\w-]+)'/g)].map((m) => m[1]),
    ]);
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((name) => !declared.has(name))).toEqual([]);
  });
});
