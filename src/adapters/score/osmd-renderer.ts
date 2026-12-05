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
import type { GraphicalNote, Instrument, Note, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { appError, type AppError } from '../../core/errors';
import { noteKeyOf } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import type { NoteKey } from '../../core/schemas';

/** Theme colours read from the tokens by app/sheet (`staff-ink`, `on-surface`). */
export type SheetColors = { staff: string; label: string };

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
  /** Removes OSMD's listeners and its drawing. The renderer can't be used afterwards. */
  dispose: () => void;
};

const FONT_FAMILY = 'Be Vietnam Pro';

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
  try {
    const { OpenSheetMusicDisplay } = await import('opensheetmusicdisplay');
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
  const baseRender = osmd.render.bind(osmd);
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

  /** Passless key → drawn element, built lazily after each render. */
  let index: Map<string, Element> | null = null;

  const keyAt = (note: GraphicalNoteLike): NoteKey | null => {
    try {
      return keyOfSourceNote(note.sourceNote, melodyOf(osmd));
    } catch {
      return null;
    }
  };

  /** Passless key → drawn element, rebuilt after a render or an autoResize redraw. */
  function ensureIndex(): Map<string, Element> {
    // An autoResize redraw replaces the SVG: a detached cached element means the index is stale.
    const sample = index?.values().next().value;
    if (index && (!sample || sample.isConnected)) return index;
    const next = new Map<string, Element>();
    for (const note of graphicalNotes(osmd)) {
      const k = keyAt(note);
      if (!k || isTieContinuation(note.sourceNote)) continue;
      const short = passlessKey(k);
      if (next.has(short)) continue;
      const element = svgGroupOf(note);
      if (element) next.set(short, element);
    }
    index = next;
    return next;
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
      Object.assign(osmd.EngravingRules, LYRIC_SPACING_RULES);
      loaded = false;
      await osmd.load(xml);
      if (disposed) return err(appError('sheet.render', 'renderer disposed'));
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
      return ensureIndex().get(passlessKey(key)) ?? null;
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
      for (const [short, element] of ensureIndex()) {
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
