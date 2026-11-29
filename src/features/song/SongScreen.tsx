import { useEffect } from 'react';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { transport } from '../../app/transport';
import { TopBar } from '../../ui';
import { NamingControls } from './NamingControls';
import { PracticeHistory } from './PracticeHistory';
import { HeadphoneHint } from './HeadphoneHint';
import { ResultsSheet } from './ResultsSheet';
import { SheetCanvas } from './SheetCanvas';
import { TransportBar } from './TransportBar';
import { useTransportShortcuts } from './use-transport-shortcuts';
import { WaitPanel } from './WaitPanel';

/** Loads the song into the transport while mounted; leaving stops playback and releases everything. */
function useSongTransport(scoreId: string | null): void {
  useEffect(() => {
    if (!scoreId) return;
    void transport.load(scoreId);
    return () => transport.unload();
  }, [scoreId]);
}

function SongBody({ scoreId }: { scoreId: string }) {
  useSongTransport(scoreId);
  useTransportShortcuts();
  return null;
}

/**
 * Song (CAP-6, CAP-7, CAP-8): title, the "Tên nốt" row, the sheet with its
 * play cursor (and, in Chờ, its live colouring), the Chờ mic card, the
 * "Lần luyện" history, the transport bar with the Nghe · Chờ · Theo nhịp
 * switch, the Results sheet when a run ends (CAP-10), and the headphone hint
 * on the first Theo nhịp play (CAP-9).
 */
export function SongScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  const id = params.id ?? '';
  const loaded = useLibraryStore((s) => s.loaded);
  const score = useLibraryStore((s) => s.scores.find((x) => x.id === id) ?? null);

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
            <SongBody key={`body:${score.id}`} scoreId={score.id} />
            <h1 className="type-headline-lg">{score.title}</h1>
            <NamingControls />
            <SheetCanvas key={`sheet:${score.id}`} score={score} />
            <WaitPanel />
            <PracticeHistory key={`history:${score.id}`} scoreId={score.id} />
            <TransportBar />
            <ResultsSheet />
            <HeadphoneHint />
          </>
        )}
      </section>
    </>
  );
}
