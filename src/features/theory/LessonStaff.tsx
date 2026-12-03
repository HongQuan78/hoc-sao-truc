import { useCallback } from 'react';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { useSettingsStore } from '../../app/stores/settings-store';
import { lessonAudio } from '../../app/theory/lesson-audio';
import { playbackMidi } from '../../core/lessons';
import { naming } from '../../core/music';
import type { NamingSettings, Spelling } from '../../core/schemas';
import { MiniStaff, type MiniStaffNote } from '../../ui';

/**
 * A written note's name under the learner's naming settings (never fingering
 * names here). A step's `spelling` overrides the learner's sharp/flat choice,
 * so a lesson about B♭ reads "Si♭" whatever the setting.
 */
export const noteNameOf = (t: TFunction, midi: number, settings: NamingSettings, spelling?: Spelling): string =>
  renderToken(t, naming(midi, { ...settings, fingeringNames: false, accidentals: spelling ?? settings.accidentals }, null));

/** Hook form of `noteNameOf`: `(midi, spelling?) => name`. */
export function useNoteName(): (midi: number, spelling?: Spelling) => string {
  const t = useT();
  const settings = useSettingsStore((s) => s.settings.naming);
  return useCallback((midi: number, spelling?: Spelling) => noteNameOf(t, midi, settings, spelling), [t, settings]);
}

/** The spelling a step's staff and names use: the step's own, else the learner's setting. */
export function useSpelling(spelling: Spelling | undefined): Spelling {
  const fromSettings = useSettingsStore((s) => s.settings.naming.accidentals);
  return spelling ?? fromSettings;
}

export type LessonStaffProps = {
  notes: readonly number[];
  showNames: boolean;
  /** The step's octave shift on the active flute (`stepShift`); null plays the written note an octave up. */
  shift: number | null;
  /** The step's spelling of black keys (defaults to the learner's setting). */
  spelling?: Spelling;
  /** Index of the note being asked for. */
  current?: number;
  tones?: readonly (MiniStaffNote['tone'] | undefined)[];
  /** Each note can be tapped to hear it (explain steps). */
  hearable?: boolean;
};

/** The lesson staff: names follow the learner's naming setting, and the accessible label never gives away hidden names. */
export function LessonStaff({ notes, showNames, shift, spelling, current, tones, hearable = false }: LessonStaffProps) {
  const t = useT();
  const name = useNoteName();
  const spelled = useSpelling(spelling);
  const staffNotes: MiniStaffNote[] = notes.map((midi, i) => ({
    midi,
    name: showNames ? name(midi, spelled) : undefined,
    current: current === i,
    tone: tones?.[i],
    spelling: spelled,
  }));
  const label = showNames
    ? t('lesson.staff.label', { notes: notes.map((m) => name(m, spelled)).join(', ') })
    : t('lesson.staff.count', { n: notes.length });
  return (
    <div className="lesson__staff stack">
      <MiniStaff
        notes={staffNotes}
        label={label}
        onNoteClick={hearable ? (i) => void lessonAudio.playNotes([playbackMidi(notes[i], shift)]) : undefined}
        noteLabel={(i) => t('lesson.staff.hear', { n: i + 1 })}
      />
      {hearable && <p className="type-caption muted">{t('lesson.staff.hint')}</p>}
    </div>
  );
}
