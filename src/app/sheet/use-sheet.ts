/**
 * Mounts the sheet renderer into a container and keeps it in step with the
 * score, the naming settings, the active flute, the language and the theme
 * (CAP-6). Settings stay owned by `Settings` (AD-4): this hook only reads them.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { createSheetRenderer, type SheetColors, type SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { AppError } from '../../core/errors';
import type { FingeringChart, Score } from '../../core/schemas';
import { loadChart } from '../content/fingering';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useT } from '../i18n';
import { useActiveProfile } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { sheetCopy, type SheetLabels } from './render-copy';

/** Sheet zoom bounds and step (EXPERIENCE.md → sheet canvas: pinch / Ctrl+scroll, 50–200%). */
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
export const ZOOM_STEP = 0.1;
/** A zoom burst (Ctrl+wheel ticks, a pinch release) redraws once, this long after its last change. */
export const ZOOM_DEBOUNCE_MS = 150;

/** A zoom factor inside 50–200%, rounded to whole percents. */
export function clampZoom(f: number): number {
  if (!Number.isFinite(f)) return 1;
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, f)) * 100) / 100;
}

type SheetZoomState = { zoom: number; setZoom: (f: number) => void };

/** The one sheet zoom, shared by every song and kept in memory until a reload (story 22: no storage). */
export const useSheetZoomStore = create<SheetZoomState>()((set) => ({
  zoom: 1,
  setZoom: (f) => set({ zoom: clampZoom(f) }),
}));

export type SheetStatus = { state: 'loading' } | { state: 'ready' } | { state: 'error'; error: AppError };

/** The status plus the live renderer, for the cursor projection and tap seeking (story 7). */
export type SheetView = {
  status: SheetStatus;
  renderer: SheetRenderer | null;
  /** Bumped after every successful drawing (overlays re-measure then). */
  drawn: number;
  /** Which label line is which and the fingering diagram per note, for the drawing on screen. */
  labels: SheetLabels | null;
};

const TOKEN = { staff: '--color-staff-ink', label: '--color-staff-label', line: '--color-staff-line', meta: '--color-staff-meta' } as const;

/** The engraving colours from the theme tokens on <html> (DESIGN.md → staff-*; the Đêm twins under data-theme). */
export function readSheetColors(root: HTMLElement = document.documentElement): SheetColors {
  const style = getComputedStyle(root);
  const read = (name: string) => style.getPropertyValue(name).trim() || 'currentColor';
  return { staff: read(TOKEN.staff), label: read(TOKEN.label), line: read(TOKEN.line), meta: read(TOKEN.meta) };
}

const sameColors = (a: SheetColors, b: SheetColors) => a.staff === b.staff && a.label === b.label && a.line === b.line && a.meta === b.meta;

/** Theme colours, re-read whenever `<html data-theme>` changes (Ngày ↔ Đêm, or the OS when following it). */
function useSheetColors(): SheetColors {
  const [colors, setColors] = useState(readSheetColors);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setColors((prev) => {
        const next = readSheetColors(root);
        return sameColors(next, prev) ? prev : next;
      });
    });
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return colors;
}

/** The active flute's chart, or null without a profile or with an unreadable chart. */
function useActiveChart(): FingeringChart | null {
  const profile = useActiveProfile();
  const tong = profile?.tong;
  const holes = profile?.holes;
  return useMemo(() => {
    if (tong === undefined || holes === undefined) return null;
    const r = loadChart(tong, holes);
    if (!r.ok) recordErrorCode(r.error.code);
    return r.ok ? r.value : null;
  }, [tong, holes]);
}

/**
 * Draws `score` into `container` and re-renders when the labels or colours
 * change; disposes the renderer on unmount. Failures are recorded and come
 * back as an error status, never thrown (AD-12).
 */
export function useSheet(score: Score | null, container: RefObject<HTMLElement | null>): SheetStatus {
  return useSheetView(score, container).status;
}

/** `useSheet` that also hands back the renderer once a drawing is ready. */
export function useSheetView(score: Score | null, container: RefObject<HTMLElement | null>): SheetView {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const chart = useActiveChart();
  const colors = useSheetColors();
  const [renderer, setRenderer] = useState<SheetRenderer | null>(null);
  const [status, setStatus] = useState<SheetStatus>({ state: 'loading' });
  const [drawn, setDrawn] = useState(0);
  const zoom = useSheetZoomStore((s) => s.zoom);
  /** The zoom the renderer draws at (set before its first drawing, then by the zoom effect). */
  const appliedZoom = useRef<number | null>(null);

  const copy = useMemo(() => (score ? sheetCopy(score, { naming, chart, t }) : null), [score, naming, chart, t]);
  const [labels, setLabels] = useState<SheetLabels | null>(null);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let live = true;
    let created: SheetRenderer | null = null;
    void createSheetRenderer(host).then((r) => {
      if (!r.ok) {
        recordErrorCode(r.error.code);
        if (live) setStatus({ state: 'error', error: r.error });
        return;
      }
      created = r.value;
      // The first drawing already uses the session zoom.
      const initial = useSheetZoomStore.getState().zoom;
      appliedZoom.current = initial;
      void r.value.setZoom(initial);
      if (live) setRenderer(r.value);
      else r.value.dispose();
    });
    return () => {
      live = false;
      created?.dispose();
      setRenderer(null);
    };
  }, [container]);

  useEffect(() => {
    if (!copy) return;
    if (!copy.ok) {
      recordErrorCode(copy.error.code);
      setStatus({ state: 'error', error: copy.error });
      return;
    }
    if (!renderer) return;
    let current = true;
    setStatus((s) => (s.state === 'ready' ? s : { state: 'loading' }));
    void renderer.render(copy.value.xml, colors).then((r) => {
      if (!current) return;
      if (r.ok) {
        setLabels(copy.value.labels);
        setStatus({ state: 'ready' });
        setDrawn((n) => n + 1);
      }
      if (!r.ok) {
        recordErrorCode(r.error.code);
        setStatus({ state: 'error', error: r.error });
      }
    });
    return () => {
      current = false;
    };
  }, [renderer, copy, colors]);

  // A zoom change redraws once per burst; overlays re-measure on the `drawn` bump.
  // A pinch's live CSS scale on the canvas is cleared by the `drawn` bump, or here when no redraw comes.
  useEffect(() => {
    const clearLiveScale = () => {
      if (container.current) container.current.style.transform = '';
    };
    if (!renderer) return;
    if (appliedZoom.current === zoom) {
      // Back to the drawn zoom within a burst: nothing to redraw.
      clearLiveScale();
      return;
    }
    const timer = setTimeout(() => {
      // A redraw happened even if a newer zoom is already pending: the bump is always due.
      void renderer.setZoom(zoom).then((r) => {
        if (r.ok) {
          appliedZoom.current = zoom;
          setDrawn((n) => n + 1);
          return;
        }
        // Unknown drawing scale: the next zoom change is always tried again.
        appliedZoom.current = null;
        recordErrorCode(r.error.code);
        clearLiveScale();
      });
    }, ZOOM_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [renderer, zoom, container]);

  return { status, renderer: status.state === 'ready' ? renderer : null, drawn, labels };
}
