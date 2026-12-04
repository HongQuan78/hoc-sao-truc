import { useEffect, useState } from 'react';
import { useT } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { transport } from '../../app/transport';
import type { NoteKey } from '../../core/schemas';
import { TopBar } from '../../ui';
import { hasHint } from './has-hint';
import { NamingControls } from './NamingControls';
import { PracticeHistory } from './PracticeHistory';
import { HeadphoneHint } from './HeadphoneHint';
import { ResultsSheet } from './ResultsSheet';
import { SheetCanvas } from './SheetCanvas';
import { TransportBar } from './TransportBar';
import { useTransportShortcuts } from './use-transport-shortcuts';
import { WaitPanel } from './WaitPanel';
import { WhyHint } from './WhyHint';

/** Loads the song into the transport while mounted; leaving stops playback and releases everything. */
function useSongTransport(scoreId: string | null): void {
  useEffect(() => {
    if (!scoreId) return;
    void transport.load(scoreId);
    return () => transport.unload();
  }, [scoreId]);
}

function SongBody({ scoreId, onHint }: { scoreId: string; onHint: (key: NoteKey) => void }) {
  useSongTransport(scoreId);
  useTransportShortcuts(onHint);
  return null;
}

/**
 * The open "Vì sao?" hint (story 14). It never stacks with the Results
 * sheet: it does not open while the sheet is open, and it closes when the
 * sheet opens or its note loses its recorded non-green result (a new run).
 */
function useWhyHint(): [NoteKey | null, (key: NoteKey) => void, () => void] {
  const [key, setKey] = useState<NoteKey | null>(null);
  useEffect(() => {
    if (!key) return;
    const check = () => {
      const s = usePracticeStore.getState();
      if (s.sheetOpen || !hasHint(key)) setKey(null);
    };
    check();
    return usePracticeStore.subscribe(check);
  }, [key]);
  const open = (next: NoteKey) => {
    if (!usePracticeStore.getState().sheetOpen) setKey(next);
  };
  return [key, open, () => setKey(null)];
}

/**
 * Song (CAP-6, CAP-7, CAP-8): title, the "Tên nốt" row, the sheet with its
 * play cursor (and, in Chờ, its live colouring), the Chờ mic card, the
 * "Lần luyện" history, the transport bar with the Nghe · Chờ · Theo nhịp
 * switch, the Results sheet when a run ends (CAP-10), and the headphone hint
 * on the first Theo nhịp play (CAP-9), and the "Vì sao?" hint of a tapped
 * non-green note (CAP-11).
 */
export function SongScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  const id = params.id ?? '';
  const loaded = useLibraryStore((s) => s.loaded);
  const score = useLibraryStore((s) => s.scores.find((x) => x.id === id) ?? null);
  const [hintKey, openHint, closeHint] = useWhyHint();

  return (
    <>
      <TopBar href={hrefs.library()} label={t('nav.back')} variant="back" />
      <section className="song">
        {!loaded ? (
          <p className="type-body-md" role="status">
            {t('song.loading')}
          </p>
        ) : !score ? (
          <div className="stack song__missing">
            <h1 className="type-headline-lg">{t('song.notFound.title')}</h1>
            <p className="type-body-lg muted">{t('song.notFound.blurb')}</p>
            <a className="button button--primary" href={hrefs.library()}>
              {t('song.backToLibrary')}
            </a>
          </div>
        ) : (
          <>
            <SongBody key={`body:${score.id}`} scoreId={score.id} onHint={openHint} />
            <h1 className="type-headline-lg">{score.title}</h1>
            <NamingControls />
            <SheetCanvas key={`sheet:${score.id}`} score={score} onHint={openHint} />
            <WaitPanel />
            <PracticeHistory key={`history:${score.id}`} scoreId={score.id} />
            <TransportBar />
            <ResultsSheet />
            <HeadphoneHint />
            {hintKey && <WhyHint noteKey={hintKey} onClose={closeHint} />}
          </>
        )}
      </section>
    </>
  );
}
