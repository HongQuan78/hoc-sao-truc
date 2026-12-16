// @vitest-environment node
/**
 * Accessibility floor (story 35): every declared text-on-fill or mark-on-paper
 * pair meets WCAG 2.2 AA in Ngày (light) and Đêm (dark). The colours come from
 * the generated tokens.css, so a DESIGN.md change that breaks a pair fails here
 * with the pair's name. Translucent tokens are composited over their backdrop
 * (surface unless stated) before measuring.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DESIGN_MD_PATH, generateTokensCss } from './gen-tokens.ts';

type Theme = 'light' | 'dark';
type Rgba = [number, number, number, number];

/** Body or label text. */
const TEXT = 4.5;
/** Large text, icons, glyphs, graphics and control boundaries. */
const NON_TEXT = 3;

type Pair = { fg: string; bg: string; backdrop?: string; min: number; use: string };

const SURFACES = ['surface', 'surface-stage', 'surface-container', 'surface-raised'];
const INKS = ['on-surface', 'on-surface-soft', 'on-surface-variant'];
const FEEDBACK = ['correct', 'offpitch', 'wrong', 'octave'];

const PAIRS: Pair[] = [
  ...INKS.flatMap((fg) => SURFACES.map((bg) => ({ fg, bg, min: TEXT, use: 'UI text' }))),
  { fg: 'primary-strong', bg: 'surface', min: TEXT, use: 'jade text' },
  ...['surface', 'surface-container', 'surface-raised'].map((backdrop) => ({
    fg: 'on-primary-container',
    bg: 'primary-container',
    backdrop,
    min: TEXT,
    use: 'tags, callouts, badges',
  })),
  { fg: 'on-tone', bg: 'primary-strong', min: TEXT, use: 'button-accent, hovered "Luyện bài"' },
  { fg: 'on-tone', bg: 'feedback-wrong', min: TEXT, use: 'button-destructive "Xoá"' },
  ...['correct', 'offpitch', 'octave'].map((tone) => ({
    fg: 'on-tone',
    bg: `feedback-${tone}`,
    min: NON_TEXT,
    use: 'feedback-mark glyph',
  })),
  ...FEEDBACK.flatMap((tone) => [
    { fg: `feedback-${tone}-text`, bg: `feedback-${tone}-container`, min: TEXT, use: 'feedback chip, row' },
    {
      fg: `feedback-${tone}-text`,
      bg: `feedback-${tone}-container`,
      backdrop: 'surface-raised',
      min: TEXT,
      use: 'feedback chip in a card, Results',
    },
    { fg: `feedback-${tone}-text`, bg: 'surface', min: TEXT, use: 'feedback caption' },
    { fg: `feedback-${tone}-text`, bg: 'staff-paper', min: TEXT, use: 'sheet feedback caption' },
  ]),
  ...['on-inverse-surface', 'on-inverse-surface-variant', 'on-inverse-surface-muted', 'on-inverse-surface-faint'].map(
    (fg) => ({ fg, bg: 'inverse-surface', min: TEXT, use: 'dock, toast, ink button' }),
  ),
  {
    fg: 'inverse-primary',
    bg: 'inverse-primary-container',
    backdrop: 'inverse-surface',
    min: TEXT,
    use: 'dock toggle on',
  },
  { fg: 'staff-ink', bg: 'staff-paper', min: TEXT, use: 'noteheads, tempo mark' },
  { fg: 'staff-line', bg: 'staff-paper', min: NON_TEXT, use: 'staff lines' },
  { fg: 'staff-label', bg: 'staff-paper', min: TEXT, use: 'note labels' },
  { fg: 'staff-meta', bg: 'staff-paper', min: TEXT, use: 'bar numbers' },
  { fg: 'staff-label', bg: 'cursor-wash', backdrop: 'staff-paper', min: TEXT, use: 'note label in the cursor wash' },
  { fg: 'primary-strong', bg: 'cursor-wash', backdrop: 'staff-paper', min: TEXT, use: 'current note label' },
  { fg: 'staff-label', bg: 'loop-region', backdrop: 'staff-paper', min: TEXT, use: 'note label in the loop region' },
  ...FEEDBACK.map((tone) => ({ fg: `feedback-${tone}`, bg: 'staff-paper', min: NON_TEXT, use: 'feedback mark tone' })),
  { fg: 'outline-strong', bg: 'surface', min: NON_TEXT, use: 'control boundary (switch off)' },
  { fg: 'focus-ring', bg: 'surface', min: NON_TEXT, use: 'focus ring' },
  { fg: 'on-primary', bg: 'primary', min: NON_TEXT, use: 'play glyph, brand flute (icon)' },
];

const pairName = (p: Pair) =>
  `${p.fg} on ${p.bg}${p.backdrop ? ` over ${p.backdrop}` : ''} (${p.use}, ≥ ${p.min}:1)`;

/** Resolved colour maps per theme: light, and light overlaid by the dark block. */
function themeColors(css: string): Record<Theme, Record<string, string>> {
  const split = css.indexOf(':root[data-theme="dark"]');
  if (split < 0) throw new Error('tokens.css has no :root[data-theme="dark"] block');
  const read = (block: string) => {
    const declared = [...block.matchAll(/--color-[\w-]+:[^;]*;/g)].map((m) => m[0]);
    const parsed = [...block.matchAll(/--color-([\w-]+):\s*(#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}));/g)];
    if (parsed.length !== declared.length) {
      const ok = new Set(parsed.map((m) => m[0]));
      throw new Error(`unparsed colour declarations: ${declared.filter((d) => !ok.has(d)).join(' ')}`);
    }
    return Object.fromEntries(parsed.map((m) => [m[1], m[2]]));
  };
  const light = read(css.slice(0, split));
  return { light, dark: { ...light, ...read(css.slice(split)) } };
}

function hex(value: string): Rgba {
  const n = value.slice(1);
  const c = (i: number) => parseInt(n.slice(i, i + 2), 16) / 255;
  return [c(0), c(2), c(4), n.length === 8 ? c(6) : 1];
}

function over(top: Rgba, below: Rgba): Rgba {
  const a = top[3];
  return [0, 1, 2].map((i) => top[i] * a + below[i] * (1 - a)).concat(1) as Rgba;
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(colors: Record<string, string>, p: Pair): number {
  const token = (name: string) => {
    const v = colors[name];
    if (!v) throw new Error(`unknown colour token "${name}" in pair ${pairName(p)}`);
    return hex(v);
  };
  const backdrop = token(p.backdrop ?? 'surface');
  const bg = over(token(p.bg), backdrop);
  const fg = over(token(p.fg), bg);
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every pair below its threshold, by name, with the measured ratio. */
function failures(colors: Record<string, string>): string[] {
  return PAIRS.filter((p) => contrast(colors, p) < p.min).map(
    (p) => `${pairName(p)}: ${contrast(colors, p).toFixed(2)}:1`,
  );
}

const markdown = readFileSync(DESIGN_MD_PATH, 'utf8');

describe('token contrast (WCAG 2.2 AA)', () => {
  const themes = themeColors(generateTokensCss(markdown));

  it.each(['light', 'dark'] as const)('every declared pair passes in %s', (theme) => {
    expect(failures(themes[theme])).toEqual([]);
  });

  it('measures known ratios (white on black 21:1, white on #0F9D6B about 3.5:1)', () => {
    const p = { fg: 'a', bg: 'b', min: 0, use: '' };
    expect(contrast({ a: '#FFFFFF', b: '#000000', surface: '#FFFFFF' }, p)).toBeCloseTo(21, 5);
    expect(contrast({ a: '#FFFFFF', b: '#0F9D6B', surface: '#FFFFFF' }, p)).toBeCloseTo(3.5, 1);
  });

  it('composites a translucent fill over its backdrop before measuring', () => {
    const p = { fg: 'a', bg: 'b', min: 0, use: '' };
    // A fully transparent fill is the backdrop itself.
    expect(contrast({ a: '#FFFFFF', b: '#00000000', surface: '#000000' }, p)).toBeCloseTo(21, 5);
  });

  it('names the pair when a value drops below its threshold', () => {
    const broken = markdown.replace(/^ {2}on-tone-dark: '#[0-9A-Fa-f]+'/m, "  on-tone-dark: '#FFFFFF'");
    expect(broken).not.toBe(markdown);
    const found = failures(themeColors(generateTokensCss(broken)).dark);
    expect(found.some((f) => f.startsWith('on-tone on primary-strong (button-accent'))).toBe(true);
  });
});
