/**
 * Mounts the sheet renderer into a container and keeps it in step with the
 * score, the naming settings, the active flute, the language and the theme
 * (CAP-6). Settings stay owned by `Settings` (AD-4): this hook only reads them.
 */
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { createSheetRenderer, type SheetColors, type SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { AppError } from '../../core/errors';
import type { FingeringChart, Score } from '../../core/schemas';
import { loadChart } from '../content/fingering';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { useT } from '../i18n';
import { useActiveProfile } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { sheetXml } from './render-copy';

export type SheetStatus = { state: 'loading' } | { state: 'ready' } | { state: 'error'; error: AppError };

/** The status plus the live renderer, for the cursor projection and tap seeking (story 7). */
export type SheetView = {
  status: SheetStatus;
  renderer: SheetRenderer | null;
  /** Bumped after every successful drawing (overlays re-measure then). */
  drawn: number;
};

const TOKEN = { staff: '--color-staff-ink', label: '--color-on-surface' } as const;

/** The staff and lyric colours from the theme tokens on <html>. */
export function readSheetColors(root: HTMLElement = document.documentElement): SheetColors {
  const style = getComputedStyle(root);
  const read = (name: string) => style.getPropertyValue(name).trim() || 'currentColor';
  return { staff: read(TOKEN.staff), label: read(TOKEN.label) };
}

/** Theme colours, re-read whenever `<html data-theme>` changes (Ngày ↔ Đêm, or the OS when following it). */
function useSheetColors(): SheetColors {
  const [colors, setColors] = useState(readSheetColors);
  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      setColors((prev) => {
        const next = readSheetColors(root);
        return next.staff === prev.staff && next.label === prev.label ? prev : next;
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

  const xml = useMemo(() => (score ? sheetXml(score, { naming, chart, t }) : null), [score, naming, chart, t]);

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
    if (!xml) return;
    if (!xml.ok) {
      recordErrorCode(xml.error.code);
      setStatus({ state: 'error', error: xml.error });
      return;
    }
    if (!renderer) return;
    let current = true;
    setStatus((s) => (s.state === 'ready' ? s : { state: 'loading' }));
    void renderer.render(xml.value, colors).then((r) => {
      if (!current) return;
      if (r.ok) {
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
  }, [renderer, xml, colors]);

  return { status, renderer: status.state === 'ready' ? renderer : null, drawn };
}
