/**
 * "Vì sao?" (CAP-11, story 14; EXPERIENCE.md → "Vì sao?" hint): a small
 * centred dialog for one recorded non-green note. It says what was heard
 * against the target, shows the played and target fingerings side by side
 * with the differing holes circled, gives one tip from hints.json, and links
 * "Học thêm" to the lesson its topic resolves to. Esc, ✕ and a tap outside
 * close it.
 */
import { loadChart } from '../../app/content/fingering';
import { bundledHints } from '../../app/content/hints';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { usePracticeStore } from '../../app/practice';
import { hrefs } from '../../app/router';
import { resultAt } from '../../app/sheet';
import { useSettingsStore } from '../../app/stores/settings-store';
import { hintFacts, hintFor, type HintFacts } from '../../core/hints';
import { fingeringNameOf, naming } from '../../core/music';
import type { FingeringChart, FingeringEntry, InstrumentProfile, NamingSettings, NoteKey } from '../../core/schemas';
import { Dialog, FEEDBACK_STYLE, FingeringDiagram, NoteBadge, OCTAVE_DOWN_GLYPH } from '../../ui';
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

function Fingering({ entry, caption, marked, testId }: { entry: FingeringEntry; caption: string; marked: readonly number[]; testId: string }) {
  const t = useT();
  return (
    <figure className="stack why-hint__fingering" data-testid={testId}>
      <FingeringDiagram holes={entry.holes} size={20} numbers marked={marked} label={t('fingering.aria', { name: renderToken(t, fingeringNameOf(entry)) })} />
      <figcaption className="type-caption muted">{caption}</figcaption>
    </figure>
  );
}

const signed = (cents: number) => (cents > 0 ? `+${cents}` : String(cents));

function lineOf(t: TFunction, facts: HintFacts, name: (midi: number) => string): string {
  return t(LINE_KEY[facts.context], {
    target: name(facts.targetMidi),
    played: facts.playedMidi === null ? '' : name(facts.playedMidi),
  });
}

export function WhyHint({ noteKey, onClose }: { noteKey: NoteKey; onClose: () => void }) {
  const t = useT();
  const result = usePracticeStore((s) => resultAt(s, noteKey));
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
    <Dialog title={t('song.hint.title')} closeLabel={t('song.hint.close')} onClose={onClose} closeOnBackdrop testId="why-hint">
      <div className="stack why-hint" data-state={facts.state} data-context={facts.context}>
        <div className="row">
          <NoteBadge
            kind={facts.state}
            word={t(style.wordKey)}
            glyph={facts.context === 'under' ? OCTAVE_DOWN_GLYPH : undefined}
            detail={cents === null ? undefined : t('song.results.centsValue', { cents: signed(cents) })}
          />
        </div>
        <p className="type-body-lg" data-testid="why-hint-line">
          {lineOf(t, facts, name)}
        </p>
        {(facts.targetEntry || facts.playedEntry || facts.playedOutOfRange) && (
          <div className="why-hint__compare">
            {facts.playedEntry && (
              <Fingering
                entry={facts.playedEntry}
                caption={t('song.hint.played', { note: name(facts.playedMidi!) })}
                marked={facts.differingHoles}
                testId="why-hint-played"
              />
            )}
            {facts.playedOutOfRange && (
              <p className="type-body-md why-hint__fingering" data-testid="why-hint-out-of-range">
                {t('song.hint.outOfRange', { played: name(facts.playedMidi!) })}
              </p>
            )}
            {facts.targetEntry && (
              <Fingering
                entry={facts.targetEntry}
                caption={t('song.hint.target', { note: name(facts.targetMidi) })}
                marked={facts.differingHoles}
                testId="why-hint-target"
              />
            )}
          </div>
        )}
        {facts.differingHoles.length > 0 && (
          <p className="type-caption muted">{t('song.hint.marked', { holes: facts.differingHoles.map((i) => i + 1).join(', ') })}</p>
        )}
        {hint && (
          <p className="type-body-md" data-testid="why-hint-tip">
            {t(hint.tipKey, facts.params)}
          </p>
        )}
        {lesson && (
          <a className="button button--secondary" href={hrefs.lesson(lesson.slug)} data-testid="why-hint-learn">
            {t('song.hint.learnMore', { lesson: t(lesson.titleKey) })}
          </a>
        )}
      </div>
    </Dialog>
  );
}
