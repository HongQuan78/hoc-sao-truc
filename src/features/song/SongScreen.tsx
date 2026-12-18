import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useDataMode } from '../../app/data';
import { useT } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { transport } from '../../app/transport';
import type { NoteKey, Score } from '../../core/schemas';
import { Button, ButtonLink, LibraryIcon, MissingSongIcon, PlayIcon, Skeleton, UploadIcon, useDelayedVisibility } from '../../ui';
import { CountInPill } from './CountInPill';
import { hasHint } from './has-hint';
import { HeadphoneHint } from './HeadphoneHint';
import { ListeningAnnouncer } from './ListeningCallout';
import { MicPrompt } from './MicPrompt';
import { ResultsSheet } from './ResultsSheet';
import { SheetCanvas } from './SheetCanvas';
import { SheetSkeleton } from './SheetSkeleton';
import { SongPanel } from './SongPanel';
import { SongSubHeader } from './SongSubHeader';
import { TransportBar, TransportNotices } from './TransportBar';
import { useTransportShortcuts } from './use-transport-shortcuts';
import { WaitPanel } from './WaitPanel';
import { WhyHint } from './WhyHint';

const PANEL_ID = 'song-panel';
/** The panel is a drawer only at 1024–1279px (DESIGN.md → Breakpoints). */
const DRAWER_QUERY = '(min-width: 1024px) and (max-width: 1279.98px)';
const drawerMode = () => typeof window.matchMedia !== 'function' || window.matchMedia(DRAWER_QUERY).matches;

/** Loads the song into the transport while mounted; leaving stops playback and releases everything. */
function useSongTransport(scoreId: string | null): void {
  useEffect(() => {
    if (!scoreId) return;
    void transport.load(scoreId);
    return () => transport.unload();
  }, [scoreId]);
}

function SongBody({ scoreId, onHint }: { scoreId: string; onHint: (key: NoteKey, anchor?: Element | null) => void }) {
  useSongTransport(scoreId);
  useTransportShortcuts(onHint);
  return null;
}

type OpenHint = { key: NoteKey; anchor: Element | null };

/**
 * The open "Vì sao?" hint (story 14) and the element it points at: the
 * tapped note, or the cursor for V (story 30; null centres it). It never
 * stacks with the Results sheet: it does not open while the sheet is open,
 * and it closes when the sheet opens or its note loses its recorded
 * non-green result (a new run).
 */
function useWhyHint(): [OpenHint | null, (key: NoteKey, anchor?: Element | null) => void, () => void] {
  const [hint, setHint] = useState<OpenHint | null>(null);
  const key = hint?.key ?? null;
  useEffect(() => {
    if (!key) return;
    const check = () => {
      const s = usePracticeStore.getState();
      if (s.sheetOpen || !hasHint(key)) setHint(null);
    };
    check();
    return usePracticeStore.subscribe(check);
  }, [key]);
  const open = (next: NoteKey, anchor: Element | null = null) => {
    if (!usePracticeStore.getState().sheetOpen) setHint({ key: next, anchor });
  };
  return [hint, open, () => setHint(null)];
}

/**
 * The prompt slot above the dock reports its height to the stage as
 * `--song-prompt-h`, so the sheet's bottom clearance grows by it and the
 * prompt never covers a note (EXPERIENCE.md → Mic prompt in view).
 */
function usePromptClearance(stage: RefObject<HTMLElement | null>, slot: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = slot.current;
    if (!el) return;
    const write = () => {
      const h = el.offsetHeight;
      stage.current?.style.setProperty('--song-prompt-h', `${h > 0 ? h : 0}px`);
    };
    write();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(write);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stage, slot]);
}

/** The drawer (1024–1279px): `Esc` closes it and focus returns to "Bảng"; opening focuses its tab. */
function usePanelDrawer(panel: RefObject<HTMLElement | null>): { open: boolean; toggle: () => void } {
  const [open, setOpen] = useState(false);
  // Leaving 1024–1279px closes the drawer, so it does not reopen or keep a stale aria-expanded.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DRAWER_QUERY);
    if (typeof mq.addEventListener !== 'function') return;
    const onChange = () => {
      if (!mq.matches) setOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || !drawerMode() || document.querySelector('[role="dialog"]')) return;
      // Captured first, so the transport's Esc (stop) does not also run.
      e.preventDefault();
      setOpen(false);
      document.querySelector<HTMLElement>(`[aria-controls="${PANEL_ID}"]`)?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, panel]);
  return { open, toggle: () => setOpen((o) => !o) };
}

/**
 * The stage (DESIGN.md → Workspace surfaces): the grey stand with the sheet
 * paper (the `main` landmark), the count-in pill, and the floating dock with
 * its prompt slot (playback notices, the mic prompt) attached on top.
 */
function Stage({ children, bpm }: { children: ReactNode; bpm?: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  usePromptClearance(stage, slot);
  return (
    <div ref={stage} className="song-stage">
      <main id="main" tabIndex={-1} className="song-stage__scroll">
        {children}
      </main>
      <CountInPill />
      <div className="song-dock">
        <div ref={slot} className="song-dock__slot">
          <TransportNotices />
          <MicPrompt />
        </div>
        <TransportBar bpm={bpm} />
      </div>
    </div>
  );
}

function SongWorkspace({ score }: { score: Score }) {
  const [hint, openHint, closeHint] = useWhyHint();
  const panel = useRef<HTMLElement>(null);
  const drawer = usePanelDrawer(panel);
  return (
    <div className="song-workspace" data-drawer={drawer.open ? 'open' : undefined}>
      <SongBody key={`body:${score.id}`} scoreId={score.id} onHint={openHint} />
      <SongSubHeader score={score} panel={{ id: PANEL_ID, open: drawer.open, onToggle: drawer.toggle }} />
      <div className="song-body">
        <Stage bpm={score.originalTempoBpm}>
          <SheetCanvas key={`sheet:${score.id}`} score={score} onHint={openHint} />
        </Stage>
        <SongPanel ref={panel} score={score} id={PANEL_ID} open={drawer.open} />
      </div>
      <WaitPanel />
      <ListeningAnnouncer />
      <ResultsSheet bpm={score.originalTempoBpm} />
      <HeadphoneHint />
      {hint && <WhyHint key={hint.key} noteKey={hint.key} anchor={hint.anchor} onClose={closeHint} />}
    </div>
  );
}

/** The Song skeleton while the library loads: the real frame, the sheet skeleton, a disabled dock and the panel's tabs. */
function SongLoading() {
  const visible = useDelayedVisibility(true);
  return (
    <div className="song-workspace" aria-busy="true" data-testid="song-loading">
      <SongSubHeader score={null} />
      <div className="song-body">
        <Stage>
          <div className="sheet">{visible && <SheetSkeleton />}</div>
        </Stage>
        <aside className="song-panel" aria-hidden="true">
          <div className="song-panel__skeleton">
            {[72, 72, 80].map((w, i) => (
              <Skeleton key={i} width={`${w}px`} height="16px" />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

/**
 * Song (CAP-6 – CAP-11; DESIGN.md → Workspace surfaces, EXPERIENCE.md →
 * Song): the 76px sub-header with the title block and the position readout;
 * the grey stage with the sheet paper (`main`), the count-in pill and the
 * floating dock (one toolbar) with the mic prompt attached on top; the 304px
 * panel (`complementary`, tabs and the callout slot), a drawer at
 * 1024–1279px. The Results sheet when a run ends (CAP-10), the headphone hint
 * on the first Theo nhịp play (CAP-9), and the "Vì sao?" hint of a tapped
 * non-green note (CAP-11) are unchanged.
 */
export function SongScreen({ params }: { params: Record<string, string> }) {
  const id = params.id ?? '';
  const loaded = useLibraryStore((s) => s.loaded);
  const score = useLibraryStore((s) => s.scores.find((x) => x.id === id) ?? null);

  if (!loaded) return <SongLoading />;
  if (!score) return <SongNotFound />;
  return <SongWorkspace key={score.id} score={score} />;
}

/** At most this many starter songs are offered from the not-found state. */
const NOT_FOUND_STARTERS = 3;

/**
 * Song not found (key-states-errors mock; EXPERIENCE.md → Song, fixes audit
 * P2): the top bar stays, and a centred empty state says what happened, with
 * "Về thư viện" (primary), "Nhập bài" and links to the visible starter songs.
 * With every starter hidden the "Hoặc mở một bài mẫu" row is left out.
 */
function SongNotFound() {
  const t = useT();
  const canImport = useDataMode() !== 'unknown';
  const scores = useLibraryStore((s) => s.scores);
  const starters = useLibraryStore((s) => s.starters);
  const prefs = useLibraryStore((s) => s.prefs);
  const visible = Object.keys(starters)
    .filter((id) => !prefs[id]?.hidden)
    .map((id) => scores.find((s) => s.id === id))
    .filter((s): s is Score => s !== undefined)
    .slice(0, NOT_FOUND_STARTERS);
  return (
    <div className="song-workspace">
      <main id="main" tabIndex={-1} className="center-state" data-testid="song-not-found">
        <div className="center-state__card">
          <span className="center-state__art" aria-hidden="true">
            <MissingSongIcon />
          </span>
          <h1 className="center-state__title">{t('song.notFound.title')}</h1>
          <p className="center-state__body">{t('song.notFound.body')}</p>
          <div className="center-state__actions">
            <ButtonLink variant="primary-lg" href={hrefs.library()} icon={<LibraryIcon />}>
              {t('song.backToLibrary')}
            </ButtonLink>
            {canImport && (
              <Button variant="secondary" className="button--primary-lg" icon={<UploadIcon />} onClick={() => useLibraryStore.getState().openImport()}>
                {t('shell.import')}
              </Button>
            )}
          </div>
          {visible.length > 0 && (
            <nav className="center-state__alt" aria-labelledby="song-not-found-alt">
              <p id="song-not-found-alt" className="center-state__alt-label">
                {t('song.notFound.starters')}
              </p>
              <ul className="center-state__links">
                {visible.map((s) => (
                  <li key={s.id}>
                    <a className="center-state__link" href={hrefs.song(s.id)}>
                      <PlayIcon />
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </main>
    </div>
  );
}
