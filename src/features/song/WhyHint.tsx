/**
 * "Vì sao?" (CAP-11, story 14; DESIGN.md → "Vì sao?" popover, story 30): a
 * popover anchored to one recorded non-green note (centred without an
 * anchor). A `feedback-wrong-container` header strip says what was heard
 * against the target; then where the note is, the played and target
 * fingerings side by side, scaled to fit the 356px box, with the differing holes circled, one
 * tip from hints.json, and "Học thêm" to the lesson its topic resolves to.
 * Esc, ✕ and a click outside close it. Focus goes back to what had it when
 * it opened, or to the sheet after a pointer tap (nothing was focused).
 */
import { useState } from 'react';
import { loadChart } from '../../app/content/fingering';
import { bundledHints } from '../../app/content/hints';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { useTransportStore } from '../../app/transport';
import { hrefs } from '../../app/router';
import { resultAt } from '../../app/sheet';
import { useSettingsStore } from '../../app/stores/settings-store';
import { hintFacts, hintFor, type HintFacts } from '../../core/hints';
import { fingeringNameOf, naming } from '../../core/music';
import type { FingeringChart, FingeringEntry, InstrumentProfile, NamingSettings, NoteKey } from '../../core/schemas';
import { FEEDBACK_STYLE, FingeringDiagram, NoteBadge, OCTAVE_DOWN_GLYPH, Popover } from '../../ui';
import { useLearnMore } from './use-learn-more';

/** The run's chart: the snapshot profile's (tông, holes), or null without one. */
function chartOf(profile: InstrumentProfile | null): FingeringChart | null {
  if (!profile) return null;
  const r = loadChart(profile.tong, profile.holes);
  return r.ok ? r.value : null;
}

/** What-happened line key per context. */
const LINE_KEY: Record<HintFacts['context'], string> = {
  holeCovered: 'song.hint.heard',
  holeOpened: 'song.hint.heard',
  fingering: 'song.hint.heard',
  silent: 'song.hint.missed',
  sharp: 'song.hint.sharp',
  flat: 'song.hint.flat',
  over: 'song.hint.over',
  under: 'song.hint.under',
};

function Fingering({
  entry,
  caption,
  marked,
  testId,
  side,
}: {
  entry: FingeringEntry;
  caption: string;
  marked: readonly number[];
  testId: string;
  side: 'played' | 'target';
}) {
  const t = useT();
  return (
    <figure className={`why-hint__fingering why-hint__fingering--${side}`} data-testid={testId}>
      <figcaption className="why-hint__caption">{caption}</figcaption>
      <FingeringDiagram holes={entry.holes} size={20} numbers marked={marked} label={t('fingering.aria', { name: renderToken(t, fingeringNameOf(entry)) })} />
    </figure>
  );
}

/** "Ô {bar} · nốt {n}": the note's bar label and its 1-based place among the run's notes of that bar and pass. */
function useWhere(noteKey: NoteKey | null): { bar: string; n: number } | null {
  const noteKeys = usePracticeStore((s) => s.noteKeys);
  const bars = useTransportStore((s) => s.bars);
  if (!noteKey) return null;
  const [measure, , pass] = noteKey.split(':');
  const inBar = noteKeys.filter((k) => {
    const [m, , p] = k.split(':');
    return m === measure && p === pass;
  });
  const n = inBar.indexOf(noteKey) + 1;
  if (n === 0) return null;
  const bar = bars.find((b) => b.measureIndex === Number(measure))?.measureLabel ?? String(Number(measure) + 1);
  return { bar, n };
}

const signed = (cents: number) => (cents > 0 ? `+${cents}` : String(cents));

function lineOf(t: TFunction, facts: HintFacts, name: (midi: number) => string): string {
  return t(LINE_KEY[facts.context], {
    target: name(facts.targetMidi),
    played: facts.playedMidi === null ? '' : name(facts.playedMidi),
  });
}

export function WhyHint({ noteKey, anchor, onClose }: { noteKey: NoteKey; anchor: Element | null; onClose: () => void }) {
  const t = useT();
  const result = usePracticeStore((s) => resultAt(s, noteKey));
  const where = useWhere(result?.noteKey ?? null);
  // Captured while rendering, before the popover takes focus.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null));
  const returnFocus = () => (opener?.isConnected ? opener : document.getElementById('main'));
  const profile = usePracticeStore((s) => s.snapshot?.profile ?? null);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const chart = chartOf(profile);
  const facts = result ? hintFacts(result, chart) : null;
  const hints = bundledHints();
  const hint = facts && hints ? hintFor(facts, hints) : null;
  const lesson = useLearnMore(hint?.topic ?? null);
  if (!result || !facts) return null;

  const settings: NamingSettings = { ...namingSettings, fingeringNames: false };
  const name = (midi: number) => renderToken(t, naming(midi, settings, null));
  const style = FEEDBACK_STYLE[facts.state];
  const cents = facts.state === 'offpitch' && result.centsFromTarget !== null ? Math.round(result.centsFromTarget) : null;

  return (
    <Popover
      title={t('song.hint.title')}
      header={
        <span className="why-hint__lead" data-testid="why-hint-line">
          {lineOf(t, facts, name)}
        </span>
      }
      closeLabel={t('song.hint.close')}
      onClose={onClose}
      getAnchor={() => anchor}
      returnFocus={returnFocus}
      className="why-hint-popover"
      testId="why-hint"
    >
      <div className="why-hint" data-state={facts.state} data-context={facts.context}>
        <div className="why-hint__where">
          {where && <span data-testid="why-hint-where">{t('song.hint.where', { bar: where.bar, n: where.n })}</span>}
          <NoteBadge
            kind={facts.state}
            word={t(style.wordKey)}
            glyph={facts.context === 'under' ? OCTAVE_DOWN_GLYPH : undefined}
            detail={cents === null ? undefined : t('song.results.centsValue', { cents: signed(cents) })}
          />
        </div>
        {(facts.targetEntry || facts.playedEntry || facts.playedOutOfRange) && (
          <div className="why-hint__compare">
            {facts.playedEntry && (
              <Fingering
                entry={facts.playedEntry}
                caption={t('song.hint.played', { note: name(facts.playedMidi!) })}
                marked={facts.differingHoles}
                testId="why-hint-played"
                side="played"
              />
            )}
            {facts.playedOutOfRange && (
              <p className="why-hint__fingering why-hint__out" data-testid="why-hint-out-of-range">
                {t('song.hint.outOfRange', { played: name(facts.playedMidi!) })}
              </p>
            )}
            {facts.targetEntry && (
              <Fingering
                entry={facts.targetEntry}
                caption={t('song.hint.target', { note: name(facts.targetMidi) })}
                marked={facts.differingHoles}
                testId="why-hint-target"
                side="target"
              />
            )}
          </div>
        )}
        {facts.differingHoles.length > 0 && (
          <p className="why-hint__marked">{t('song.hint.marked', { holes: facts.differingHoles.map((i) => i + 1).join(', ') })}</p>
        )}
        {hint && (
          <p className="why-hint__tip" data-testid="why-hint-tip">
            {t(hint.tipKey, facts.params)}
          </p>
        )}
        <div className="why-hint__foot">
          {lesson && (
            <a className="button button--link" href={hrefs.lesson(lesson.slug)} data-testid="why-hint-learn">
              {t('song.hint.learnMore', { lesson: t(lesson.titleKey) })}
            </a>
          )}
          <span className="kbd-hint why-hint__esc">
            <kbd className="kbd">{t('song.kbd.esc')}</kbd>
            {t('song.hint.escClose')}
          </span>
        </div>
      </div>
    </Popover>
  );
}
