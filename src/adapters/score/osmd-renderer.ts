/**
 * The sheet renderer port (AD-5, AD-13): OpenSheetMusicDisplay behind
 * `render`, `keyAt`, `elementFor` and `dispose`. This is the only module that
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
  let queue: Promise<unknown> = Promise.resolve();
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
      await osmd.load(xml);
      if (disposed) return err(appError('sheet.render', 'renderer disposed'));
      osmd.EngravingRules.DefaultColorLyrics = colors.label;
      osmd.render();
      // Built on demand from this drawing only (not one read mid-load from the previous sheet).
      index = null;
      return ok(undefined);
    } catch (e) {
      index = null;
      return err(appError('sheet.render', String(e)));
    }
  }

  return ok({
    render: (xml, colors) => {
      const next = queue.then(() => draw(xml, colors));
      queue = next;
      return next;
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
