/**
 * The sheet renderer port (AD-5, AD-13): OpenSheetMusicDisplay behind
 * `render`, `setZoom`, `keyAt`, `elementFor`, `measureAtPoint` and `dispose`. This is the only module that
 * imports OSMD, and it imports it dynamically, so OSMD stays in its own lazy
 * chunk (AD-10). Nothing here throws: failures come back as `sheet.render`.
 *
 * NoteKeys are computed from OSMD's source measure index and the entry's
 * timestamp in quarter beats, never from array order. OSMD does not unroll
 * repeats, so every key is the pass-0 key; `elementFor` ignores the pass.
 */
import type { EngravingRules, GraphicalNote, Instrument, Note, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { appError, type AppError } from '../../core/errors';
import { DIAGRAM_SLOT_TEXT, noteKeyOf } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import type { NoteKey } from '../../core/schemas';

/**
 * Theme colours read from the tokens by app/sheet: `staff-ink` (noteheads,
 * stems, beams, barlines, clefs), `staff-label` (note labels), and optionally
 * `staff-line` (the five lines) and `staff-meta` (bar numbers); those two fall
 * back to the ink.
 */
export type SheetColors = { staff: string; label: string; line?: string; meta?: string };

/** A client-px box. */
export type ClientBox = { left: number; right: number; top: number; bottom: number };

/**
 * Where one drawn bar's staff sits, in client px: `top` and `bottom` are the
 * top and bottom staff lines, `left` / `right` the bar's x-range, and
 * `labelsBottom` the lowest edge of the label rows drawn under it (the
 * bottom line when the bar has none).
 */
export type StaffBand = ClientBox & { labelsBottom: number };

/** What `keyAt` needs from a graphical note (OSMD's `GraphicalNote`). */
export type GraphicalNoteLike = Pick<GraphicalNote, 'sourceNote'>;

export type SheetRenderer = {
  /** Loads and draws a render copy (from `core/musicxml.buildRenderCopy`). Calls run one after another. */
  render: (xml: string, colors: SheetColors) => Promise<Result<void, AppError>>;
  /** The pass-0 NoteKey of a drawn note, or null for notes outside part 1 voice 1, grace notes, cue notes and rests. */
  keyAt: (note: GraphicalNoteLike) => NoteKey | null;
  /** Every graphical note of the current drawing (empty before the first successful render). */
  drawnNotes: () => GraphicalNote[];
  /** The SVG group of the note drawn for `key` (any pass), or null. */
  elementFor: (key: NoteKey) => Element | null;
  /** The SVG group of part 1's drawn measure `measureIndex` (0-based source measure), or null. */
  measureElementFor: (measureIndex: number) => Element | null;
  /**
   * The pass-0 NoteKey of the melody note drawn at (or nearest to, within
   * `NOTE_HIT_SLOP_PX`) a point in client coordinates; null for rests and blank space.
   */
  noteAtPoint: (clientX: number, clientY: number) => NoteKey | null;
  /**
   * Sets the drawing scale (OSMD `Zoom`, 1 = 100%) and redraws the loaded
   * sheet; queued after any pending `render`. Before a first render it only
   * stores the factor, which the first drawing then uses.
   */
  setZoom: (factor: number) => Promise<Result<void, AppError>>;
  /**
   * The source measure (0-based, part 1) drawn under a point in client
   * coordinates, or the nearest one: the nearest system line first, then the
   * nearest bar on that line. Null before a drawing.
   */
  measureAtPoint: (clientX: number, clientY: number) => number | null;
  /** One staff space (sp) in client px at the current drawing: 10 × zoom (DESIGN.md → staff). */
  staffSpace: () => number;
  /** The staff-line band of part 1's drawn bar `measureIndex` (0-based source measure), or null. */
  staffBandFor: (measureIndex: number) => StaffBand | null;
  /** The notehead drawn for `key` (any pass; the note's group when it has no separate head), or null. */
  headFor: (key: NoteKey) => Element | null;
  /** The label (lyric) text nodes drawn under the note for `key`, line 1 first; empty when it has none. */
  labelsFor: (key: NoteKey) => Element[];
  /** Removes OSMD's listeners and its drawing. The renderer can't be used afterwards. */
  dispose: () => void;
};

const FONT_FAMILY = 'Be Vietnam Pro';

/** One staff space in SVG user units: OSMD's unit, 10px at zoom 1 (DESIGN.md → staff: 1sp = 10px). */
export const SP = 10;

/**
 * Engraving rules for the sheet standard (DESIGN.md → Sheet engraving
 * standard), in staff spaces unless noted. Set before `load`, like the lyric
 * rules: OSMD reads some of them while it builds the graphic model.
 * - Lines 0.11sp, stems 0.13sp, ledger lines as the staff lines (VexFlow takes px at zoom 1).
 * - Eighths are beamed; bar numbers start each system (OSMD never numbers bar 1).
 * - One label line at the note-label size, its baseline about 3.6sp under the
 *   bottom line; the next line (the diagram slot) about 1.4sp under it.
 * - Systems sit at least 18sp apart (top line to top line), with room above
 *   for the feedback marks and below for the diagram row and its caption.
 */
export const ENGRAVING_RULES = {
  StaffLineWidth: 0.11,
  StemWidth: 0.13,
  LedgerLineWidth: 0.11 * SP,
  AutoBeamNotes: true,
  RenderMeasureNumbers: true,
  RenderMeasureNumbersOnlyAtSystemStart: true,
  MeasureNumberLabelHeight: 1.1,
  LyricsHeight: 1.3,
  VerticalBetweenLyricsDistance: 1.3,
  LyricsYOffsetToStaffHeight: 0.65,
  MinimumDistanceBetweenSystems: 14,
  MinSkyBottomDistBetweenSystems: 5,
  LyricsExtraXShiftForShortLyrics: 0,
} as const;

/** Barline widths in SVG user units (DESIGN.md: 0.16sp; the final bar is thin + thick). */
export const BARLINE = { thin: 0.16 * SP, thick: 0.5 * SP, gap: 0.4 * SP } as const;
/** Bar numbers' baseline above the top staff line, and the tempo mark's size (DESIGN.md → staff). */
const BAR_NUMBER_RAISE = 1.6 * SP;
const TEMPO_FONT_PX = 14;
const LABEL_WEIGHT = '500';
/** The longest a drawing waits for the label font before it draws with what it has. */
const FONT_WAIT_MS = 2000;

/**
 * Waits until the label font (both weights the sheet draws) has loaded, or a
 * short time has passed. OSMD and the label fit measure text while drawing; a
 * fallback face measures narrower than Be Vietnam Pro, and labels would then
 * collide once the real face arrives. A browser without a font API, or a
 * failed load, simply draws at once.
 */
async function labelFontReady(): Promise<void> {
  const fonts = (globalThis as { document?: { fonts?: { load(font: string, text?: string): Promise<unknown> } } }).document?.fonts;
  if (typeof fonts?.load !== 'function') return;
  const loads = Promise.all(['400', LABEL_WEIGHT].map((w) => fonts.load(`${w} 16px "${FONT_FAMILY}"`, 'Lá_'))).catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([loads, new Promise<void>((resolve) => (timer = setTimeout(resolve, FONT_WAIT_MS)))]);
  clearTimeout(timer);
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.05;
const numAttr = (el: Element, name: string) => Number(el.getAttribute(name) ?? NaN);
const setNum = (el: Element, name: string, v: number) => el.setAttribute(name, String(Math.round(v * 1000) / 1000));

/** The y of the first staff line drawn in a stave group (`M<x> <y>L…`), or null. */
function topLineY(staveGroup: Element | null | undefined): number | null {
  const d = staveGroup?.querySelector('path')?.getAttribute('d') ?? '';
  const m = /^M\s*-?[\d.]+[\s,]+(-?[\d.]+)/.exec(d.trim());
  return m ? Number(m[1]) : null;
}

/**
 * Rewrites VexFlow's barlines, which no rule reaches (1px and 3px fills):
 * a plain barline becomes 0.16sp, centred where it was; a final bar (thin
 * then thick) becomes 0.16sp + 0.5sp with a 0.4sp gap, ending where it ended;
 * any other thick line (repeats) becomes 0.5sp, centred.
 */
function engraveBarlines(root: ParentNode): void {
  const groups = new Map<Element, Element[]>();
  for (const rect of root.querySelectorAll('rect.vf-stavebarline, g.vf-stavebarline > rect')) {
    if (rect.hasAttribute('data-engraved')) continue;
    const owner = rect.classList.contains('vf-stavebarline') ? rect : (rect.parentElement ?? rect);
    groups.set(owner, [...(groups.get(owner) ?? []), rect]);
  }
  for (const rects of groups.values()) {
    const widths = rects.map((r) => numAttr(r, 'width'));
    // A final bar (thin + thick, no repeat dots) is re-spaced; a repeat end keeps VexFlow's spacing, so its dots stay clear.
    const owner = rects[0].parentElement;
    const dotted = Boolean(owner?.classList.contains('vf-stavebarline') && owner.querySelector('path'));
    if (!dotted && rects.length === 2 && near(widths[0], 1) && near(widths[1], 3) && numAttr(rects[0], 'x') < numAttr(rects[1], 'x')) {
      const end = numAttr(rects[1], 'x') + 3;
      setNum(rects[1], 'x', end - BARLINE.thick);
      setNum(rects[1], 'width', BARLINE.thick);
      setNum(rects[0], 'x', end - BARLINE.thick - BARLINE.gap - BARLINE.thin);
      setNum(rects[0], 'width', BARLINE.thin);
    } else {
      rects.forEach((r, i) => {
        const w = widths[i];
        const next = near(w, 1) ? BARLINE.thin : near(w, 3) ? BARLINE.thick : w;
        setNum(r, 'x', numAttr(r, 'x') + w / 2 - next / 2);
        setNum(r, 'width', next);
      });
    }
    for (const r of rects) r.setAttribute('data-engraved', '');
  }
}

/**
 * The post-render engraving pass (story 28): what OSMD's options and rules
 * can't set. Staff lines in `staff-line` at 0.11sp, stems at 0.13sp,
 * barlines per `engraveBarlines`, bar numbers in `staff-meta` (bar-number
 * type) 1.6sp above their system's top line, the tempo mark in Be Vietnam Pro
 * at body size, labels at weight 500, and the diagram-slot placeholders
 * hidden. Runs after every drawing (OSMD replaces its SVG each time).
 */
export function engraveSheet(root: ParentNode, colors: SheetColors): void {
  const line = colors.line ?? colors.staff;
  for (const stave of root.querySelectorAll('g.vf-stave')) {
    stave.setAttribute('stroke', line);
    setNum(stave, 'stroke-width', ENGRAVING_RULES.StaffLineWidth * SP);
  }
  for (const stem of root.querySelectorAll('.vf-stem')) setNum(stem, 'stroke-width', ENGRAVING_RULES.StemWidth * SP);
  for (const ledger of root.querySelectorAll('.vf-ledgers path')) setNum(ledger, 'stroke-width', ENGRAVING_RULES.LedgerLineWidth);
  engraveBarlines(root);
  for (const text of root.querySelectorAll('.osmd-measure-number text')) {
    text.setAttribute('fill', colors.meta ?? colors.staff);
    text.setAttribute('font-size', `${ENGRAVING_RULES.MeasureNumberLabelHeight * SP}px`);
    text.setAttribute('font-weight', LABEL_WEIGHT);
    // Its system is the staff line group drawn just before it.
    let system = text.parentElement?.previousElementSibling ?? null;
    while (system && !system.classList.contains('osmd-staffline')) system = system.previousElementSibling;
    const top = topLineY(system?.querySelector('g.vf-stave'));
    if (top !== null) setNum(text, 'y', top - BAR_NUMBER_RAISE);
  }
  for (const text of root.querySelectorAll('.vf-stavetempo text')) {
    text.setAttribute('font-family', FONT_FAMILY);
    text.setAttribute('font-size', `${TEMPO_FONT_PX}px`);
  }
  for (const text of root.querySelectorAll('.osmd-lyrics text')) {
    text.setAttribute('font-weight', LABEL_WEIGHT);
    if (text.textContent === DIAGRAM_SLOT_TEXT) text.setAttribute('visibility', 'hidden');
  }
}

/** How far from a drawn note a tap still selects it (touch targets, EXPERIENCE.md). */
export const NOTE_HIT_SLOP_PX = 22;

/** Distance from a point to a rectangle (0 inside). */
function distanceTo(r: { left: number; right: number; top: number; bottom: number }, x: number, y: number): number {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}

/** A drawn bar: its source measure, the system line it sits on, and its client rect. */
export type DrawnBar = { measureIndex: number; line: unknown; rect: { left: number; right: number; top: number; bottom: number } };

/**
 * The bar under or nearest a point: the line whose vertical span is nearest
 * (a point between two lines picks the closer one), then the bar on that line
 * nearest horizontally. Null for no bars.
 */
export function nearestBar(bars: readonly DrawnBar[], x: number, y: number): number | null {
  type Line = { top: number; bottom: number; bars: DrawnBar[] };
  const lines = new Map<unknown, Line>();
  for (const bar of bars) {
    const line = lines.get(bar.line);
    if (!line) lines.set(bar.line, { top: bar.rect.top, bottom: bar.rect.bottom, bars: [bar] });
    else {
      line.top = Math.min(line.top, bar.rect.top);
      line.bottom = Math.max(line.bottom, bar.rect.bottom);
      line.bars.push(bar);
    }
  }
  let bestLine: Line | null = null;
  let bestDy = Infinity;
  for (const line of lines.values()) {
    const dy = Math.max(line.top - y, 0, y - line.bottom);
    if (dy < bestDy) {
      bestDy = dy;
      bestLine = line;
    }
  }
  if (!bestLine) return null;
  let best: DrawnBar | null = null;
  let bestDx = Infinity;
  for (const bar of bestLine.bars) {
    const dx = Math.max(bar.rect.left - x, 0, x - bar.rect.right);
    if (dx < bestDx) {
      bestDx = dx;
      best = bar;
    }
  }
  return best?.measureIndex ?? null;
}

/**
 * Engraving rules against colliding label lines on narrow screens (story 22):
 * OSMD may widen a tight bar as much as its lyrics need (its default cap of
 * 2.5× lets a bar of four eighths with hole diagrams overlap at 390px), keeps
 * a clear gap between neighbouring labels, and lets no label run into the
 * next bar. The glyphs keep their size; a bar wider than the screen scrolls.
 * Set before `load`: the lyrics are measured while the graphic model is built.
 */
export const LYRIC_SPACING_RULES = {
  MaximumLyricsElongationFactor: 12,
  HorizontalBetweenLyricsDistance: 0.6,
  LyricOverlapAllowedIntoNextMeasure: 0,
} as const;

/**
 * The NoteKey (pass 0) of an OSMD source note, following the parser's rules
 * (AD-13): a tie continuation maps to its tie start, a lower chord note to its
 * chord (same voice entry), and anything the parser skips maps to null.
 */
export function keyOfSourceNote(note: Note | undefined, melody: Instrument | undefined): NoteKey | null {
  const entry = note?.ParentVoiceEntry;
  if (!note || !entry || !melody) return null;
  if (note.isRest() || note.IsGraceNote || entry.IsGrace || note.IsCueNote) return null;
  const voice = entry.ParentVoice;
  if (voice?.VoiceId !== 1 || voice.Parent !== melody) return null;
  const start = note.NoteTie?.StartNote ?? note;
  const startEntry = start.ParentVoiceEntry ?? entry;
  const measure = start.SourceMeasure ?? note.SourceMeasure;
  if (!measure) return null;
  return noteKeyOf(measure.measureListIndex, startEntry.Timestamp.RealValue * 4, 0);
}

/** `measureIndex:beatInMeasure` of a NoteKey (the pass dropped). */
export const passlessKey = (key: NoteKey): string => key.split(':').slice(0, 2).join(':');

/** The melody instrument: part 1, as the parser picks it. */
const melodyOf = (osmd: OpenSheetMusicDisplay): Instrument | undefined => osmd.Sheet?.Instruments[0];

const isTieContinuation = (note: Note): boolean => Boolean(note.NoteTie && note.NoteTie.StartNote !== note);

/** A drawn melody note: its SVG group and OSMD's graphical note. */
type Drawn = { element: Element; note: GraphicalNote };

/** What the staff geometry needs from a VexFlow stave (unscaled SVG user units). */
type VfStave = { getX(): number; getWidth(): number; getYForLine(line: number): number; getNumLines(): number };

/** The label text nodes OSMD drew under a note, line 1 first. */
function labelNodesOf(note: GraphicalNote): Element[] {
  const staffEntry = note.parentVoiceEntry?.parentStaffEntry;
  const lyrics = [...(staffEntry?.LyricsEntries ?? [])].sort(
    (a, b) => Number(a.LyricsEntry?.VerseNumber ?? 0) - Number(b.LyricsEntry?.VerseNumber ?? 0),
  );
  const out: Element[] = [];
  for (const lyric of lyrics) {
    const node = lyric.GraphicalLabel?.SVGNode as Element | undefined;
    if (!node?.isConnected) continue;
    out.push(node.matches?.('text') ? node : (node.querySelector?.('text') ?? node));
  }
  return out;
}

function svgGroupOf(note: GraphicalNote): Element | null {
  const withSvg = note as unknown as { getSVGGElement?: () => Element | undefined };
  try {
    return withSvg.getSVGGElement?.() ?? null;
  } catch {
    return null;
  }
}

/** Gap kept between two neighbouring labels of one lyric line (px). */
export const LYRIC_GAP_PX = 3;
/** How many times a drawing may be redrawn wider to clear colliding labels. */
const FIT_PASSES = 4;
/** The widest page a fit may ask for, as a multiple of the container's own width. */
const FIT_MAX_FACTOR = 4;

type LabelBox = { left: number; right: number; top: number; bottom: number };

/**
 * How much wider the note spacing must get so no two neighbouring labels of
 * one lyric line touch (`factor`, 1 = they already clear), and the spread of
 * that worst line (`span`: px between its first and last label centres, the
 * part of the page that stretches with the spacing). Labels on one line share
 * most of their height; per line, each label is compared with the next one
 * to its right: their centres must sit half their widths plus a gap apart.
 */
export function lyricSqueeze(boxes: readonly LabelBox[]): { factor: number; span: number } {
  const rows: LabelBox[][] = [];
  for (const b of [...boxes].filter((x) => x.right > x.left).sort((p, q) => p.top - q.top)) {
    const row = rows.find((r) => {
      const h = Math.min(r[0].bottom - r[0].top, b.bottom - b.top);
      return Math.min(r[0].bottom, b.bottom) - Math.max(r[0].top, b.top) > h / 2;
    });
    if (row) row.push(b);
    else rows.push([b]);
  }
  let factor = 1;
  let span = 0;
  const centre = (b: LabelBox) => (b.left + b.right) / 2;
  for (const row of rows) {
    row.sort((p, q) => p.left - q.left);
    for (let i = 1; i < row.length; i++) {
      const p = row[i - 1];
      const q = row[i];
      if (q.left >= p.right + LYRIC_GAP_PX - 0.5) continue;
      const apart = (q.left + q.right) / 2 - (p.left + p.right) / 2;
      const needed = (p.right - p.left + q.right - q.left) / 2 + LYRIC_GAP_PX;
      const f = apart > 1 ? needed / apart : FIT_MAX_FACTOR;
      if (f <= factor) continue;
      factor = f;
      span = centre(row[row.length - 1]) - centre(row[0]);
    }
  }
  return { factor, span };
}

/** The text of every lyric (label) OSMD laid out. */
function lyricTexts(osmd: OpenSheetMusicDisplay): Set<string> {
  const out = new Set<string>();
  for (const row of osmd.GraphicSheet?.MeasureList ?? []) {
    for (const measure of row ?? []) {
      for (const staffEntry of measure?.staffEntries ?? []) {
        for (const lyric of staffEntry.LyricsEntries ?? []) {
          const text = lyric.LyricsEntry?.Text?.trim();
          if (text) out.add(text);
        }
      }
    }
  }
  return out;
}

/** Every graphical note OSMD drew, in no particular order. */
function graphicalNotes(osmd: OpenSheetMusicDisplay): GraphicalNote[] {
  const out: GraphicalNote[] = [];
  for (const row of osmd.GraphicSheet?.MeasureList ?? []) {
    for (const measure of row ?? []) {
      for (const staffEntry of measure?.staffEntries ?? []) {
        for (const voiceEntry of staffEntry.graphicalVoiceEntries ?? []) out.push(...voiceEntry.notes);
      }
    }
  }
  return out;
}

/**
 * Creates a renderer drawing into `container`. Loads the OSMD chunk on first
 * use; a failed chunk load (e.g. offline without precache) is `sheet.render`.
 */
export async function createSheetRenderer(container: HTMLElement): Promise<Result<SheetRenderer, AppError>> {
  let osmd: OpenSheetMusicDisplay;
  /** Labels sit centred under their note (OSMD left-aligns lyrics by default). */
  let lyricsAlignment: Pick<EngravingRules, 'LyricsAlignmentStandard'> | null = null;
  try {
    const { OpenSheetMusicDisplay, TextAlignmentEnum } = await import('opensheetmusicdisplay');
    lyricsAlignment = { LyricsAlignmentStandard: TextAlignmentEnum.CenterBottom };
    osmd = new OpenSheetMusicDisplay(container, {
      autoResize: true,
      backend: 'svg',
      drawTitle: false,
      drawSubtitle: false,
      drawComposer: false,
      drawLyricist: false,
      drawCredits: false,
      drawPartNames: false,
      defaultFontFamily: FONT_FAMILY,
    });
  } catch (e) {
    return err(appError('sheet.render', `OSMD unavailable: ${String(e)}`));
  }

  let disposed = false;
  /** Whether a sheet is loaded and drawn (a zoom change then redraws it). */
  let loaded = false;
  /** The drawing scale; `load` resets OSMD's own, so it is applied again before every drawing. */
  let zoomFactor = 1;
  let queue: Promise<unknown> = Promise.resolve();

  /*
   * Every drawing (a render, a zoom, OSMD's own autoResize redraw) goes
   * through `fittedRender`: OSMD squeezes a bar wider than the page into it,
   * and it measures the hole-diagram glyphs narrower than the browser draws
   * them, so at phone widths labels can collide. When the drawn labels of a
   * lyric line touch, the drawing is redone on a wider page (never narrower
   * than the container); the sheet card then scrolls sideways (story 22).
   */
  /** The colours of the current sheet, for the post-render pass. */
  let colorsNow: SheetColors = { staff: 'currentColor', label: 'currentColor' };
  const plainRender = osmd.render.bind(osmd);
  const baseRender = () => {
    plainRender();
    engraveSheet(container, colorsNow);
  };
  function fittedRender(): void {
    container.style.width = '';
    baseRender();
    const own = container.offsetWidth;
    if (own <= 0) return;
    for (let pass = 0; pass < FIT_PASSES; pass++) {
      const texts = lyricTexts(osmd);
      if (texts.size === 0) return;
      const boxes = [...container.querySelectorAll('svg text')]
        .filter((t) => texts.has(t.textContent?.trim() ?? ''))
        .map((t) => t.getBoundingClientRect());
      const { factor, span } = lyricSqueeze(boxes);
      if (factor <= 1) return;
      const current = container.offsetWidth;
      // Only the spaced part of the page grows (margins, clef and key stay); a little extra avoids another pass.
      const grow = Math.max(span * (factor - 1) * 1.3, 8);
      const next = Math.min(Math.ceil(current + grow), own * FIT_MAX_FACTOR);
      if (next <= current) return;
      container.style.width = `${next}px`;
      baseRender();
    }
  }
  osmd.render = fittedRender;

  /** Passless key → drawn element and its graphical note, built lazily after each render. */
  let index: Map<string, Drawn> | null = null;

  const keyAt = (note: GraphicalNoteLike): NoteKey | null => {
    try {
      return keyOfSourceNote(note.sourceNote, melodyOf(osmd));
    } catch {
      return null;
    }
  };

  /** Passless key → drawn element, rebuilt after a render or an autoResize redraw. */
  function ensureIndex(): Map<string, Drawn> {
    // An autoResize redraw replaces the SVG: a detached cached element means the index is stale.
    const sample = index?.values().next().value;
    if (index && (!sample || sample.element.isConnected)) return index;
    const next = new Map<string, Drawn>();
    for (const note of graphicalNotes(osmd)) {
      const k = keyAt(note);
      if (!k || isTieContinuation(note.sourceNote)) continue;
      const short = passlessKey(k);
      if (next.has(short)) continue;
      const element = svgGroupOf(note);
      if (element) next.set(short, { element, note });
    }
    index = next;
    return next;
  }

  /** The SVG's scale (client px per user unit) and its client rect; the zoom before a drawing. */
  function svgScale(): { k: number; left: number; top: number } {
    const svg = container.querySelector('svg');
    const rect = svg?.getBoundingClientRect();
    const box = (svg as SVGSVGElement | null)?.viewBox?.baseVal;
    const k = rect && box && box.width > 0 && rect.width > 0 ? rect.width / box.width : zoomFactor;
    return { k, left: rect?.left ?? 0, top: rect?.top ?? 0 };
  }

  function staffBandFor(measureIndex: number): StaffBand | null {
    const measure = osmd.GraphicSheet?.MeasureList?.[measureIndex]?.[0];
    const stave = (measure as unknown as { getVFStave?: () => VfStave | undefined } | undefined)?.getVFStave?.();
    if (!measure || !stave || !measure.getSVGGElement?.()) return null;
    const { k, left, top } = svgScale();
    const x = stave.getX();
    const band = {
      left: left + x * k,
      right: left + (x + stave.getWidth()) * k,
      top: top + stave.getYForLine(0) * k,
      bottom: top + stave.getYForLine(stave.getNumLines() - 1) * k,
    };
    let labelsBottom = band.bottom;
    for (const staffEntry of measure.staffEntries ?? []) {
      for (const lyric of staffEntry.LyricsEntries ?? []) {
        const node = lyric.GraphicalLabel?.SVGNode as Element | undefined;
        const r = node?.isConnected ? node.getBoundingClientRect() : null;
        if (r && r.height > 0) labelsBottom = Math.max(labelsBottom, r.bottom);
      }
    }
    return { ...band, labelsBottom };
  }

  async function draw(xml: string, colors: SheetColors): Promise<Result<void, AppError>> {
    if (disposed) return err(appError('sheet.render', 'renderer disposed'));
    index = null;
    try {
      // Note colours are read at load time, so the colours are set before every load.
      osmd.setOptions({
        defaultColorMusic: colors.staff,
        defaultColorNotehead: colors.staff,
        defaultColorStem: colors.staff,
        defaultColorRest: colors.staff,
        defaultColorLabel: colors.label,
      });
      Object.assign(osmd.EngravingRules, LYRIC_SPACING_RULES, ENGRAVING_RULES, lyricsAlignment);
      colorsNow = colors;
      loaded = false;
      await osmd.load(xml);
      await labelFontReady();
      if (disposed) return err(appError('sheet.render', 'renderer disposed'));
      Object.assign(osmd.EngravingRules, ENGRAVING_RULES);
      osmd.EngravingRules.StaffLineColor = colors.line ?? colors.staff;
      osmd.EngravingRules.LedgerLineColorDefault = colors.staff;
      osmd.EngravingRules.DefaultColorLyrics = colors.label;
      osmd.Zoom = zoomFactor;
      osmd.render();
      loaded = true;
      // Built on demand from this drawing only (not one read mid-load from the previous sheet).
      index = null;
      return ok(undefined);
    } catch (e) {
      index = null;
      return err(appError('sheet.render', String(e)));
    }
  }

  function zoom(factor: number): Result<void, AppError> {
    if (disposed) return err(appError('sheet.render', 'renderer disposed'));
    if (!Number.isFinite(factor) || factor <= 0) return err(appError('sheet.render', `bad zoom ${factor}`));
    const previous = zoomFactor;
    try {
      if (zoomFactor === factor) return ok(undefined);
      zoomFactor = factor;
      if (!loaded) return ok(undefined);
      osmd.Zoom = factor;
      index = null;
      osmd.render();
      index = null;
      return ok(undefined);
    } catch (e) {
      index = null;
      // The redraw failed: keep the last scale, so the same zoom can be tried again.
      zoomFactor = previous;
      try {
        osmd.Zoom = previous;
      } catch {
        // OSMD is unusable; the next render reports it.
      }
      return err(appError('sheet.render', String(e)));
    }
  }

  /** Every drawn part-1 bar with its system line and client rect. */
  function drawnBars(): DrawnBar[] {
    const out: DrawnBar[] = [];
    (osmd.GraphicSheet?.MeasureList ?? []).forEach((row, measureIndex) => {
      const measure = row?.[0];
      const element = measure?.getSVGGElement?.();
      if (!measure || !element) return;
      out.push({ measureIndex, line: measure.ParentMusicSystem ?? measureIndex, rect: element.getBoundingClientRect() });
    });
    return out;
  }

  return ok({
    render: (xml, colors) => {
      const next = queue.then(() => draw(xml, colors));
      queue = next;
      return next;
    },
    setZoom: (factor) => {
      const next = queue.then(() => zoom(factor));
      queue = next;
      return next;
    },
    measureAtPoint: (x, y) => {
      if (disposed || !loaded) return null;
      try {
        return nearestBar(drawnBars(), x, y);
      } catch {
        return null;
      }
    },
    keyAt,
    drawnNotes: () => {
      if (disposed) return [];
      try {
        return graphicalNotes(osmd);
      } catch {
        return [];
      }
    },
    elementFor: (key) => {
      if (disposed) return null;
      return ensureIndex().get(passlessKey(key))?.element ?? null;
    },
    headFor: (key) => {
      if (disposed) return null;
      const element = ensureIndex().get(passlessKey(key))?.element;
      return element ? (element.querySelector('.vf-notehead') ?? element) : null;
    },
    labelsFor: (key) => {
      if (disposed) return [];
      const drawn = ensureIndex().get(passlessKey(key));
      try {
        return drawn ? labelNodesOf(drawn.note) : [];
      } catch {
        return [];
      }
    },
    staffSpace: () => SP * svgScale().k,
    staffBandFor: (measureIndex) => {
      if (disposed || !loaded) return null;
      try {
        return staffBandFor(measureIndex);
      } catch {
        return null;
      }
    },
    measureElementFor: (measureIndex) => {
      if (disposed) return null;
      try {
        const measure = osmd.GraphicSheet?.MeasureList?.[measureIndex]?.[0];
        return measure?.getSVGGElement?.() ?? null;
      } catch {
        return null;
      }
    },
    noteAtPoint: (x, y) => {
      if (disposed) return null;
      let best: { key: string; d: number } | null = null;
      for (const [short, { element }] of ensureIndex()) {
        const d = distanceTo(element.getBoundingClientRect(), x, y);
        if (d <= NOTE_HIT_SLOP_PX && (!best || d < best.d)) best = { key: short, d };
      }
      return best ? `${best.key}:0` : null;
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      index = null;
      try {
        osmd.clear();
      } catch {
        // Nothing drawn yet.
      }
      try {
        osmd.dispose();
      } catch {
        // Already released.
      }
    },
  });
}
