// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESIGN_MD_PATH, TOKENS_CSS_PATH, generateTokensCss } from './gen-tokens.ts';

describe('ui/tokens.css', () => {
  it('is in sync with DESIGN.md (run `npm run tokens` if this fails)', () => {
    const expected = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    const actual = readFileSync(TOKENS_CSS_PATH, 'utf8');
    expect(actual.replace(/\r\n/g, '\n')).toBe(expected);
  });

  it('maps *-dark twins under [data-theme="dark"]', () => {
    const css = generateTokensCss(readFileSync(DESIGN_MD_PATH, 'utf8'));
    const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"]'));
    expect(darkBlock).toContain('--color-surface: #10181D;');
    expect(css).toContain('--color-surface: #FAF8F3;');
  });
});
