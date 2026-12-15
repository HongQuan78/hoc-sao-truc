import { useState } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { lessonAudio } from '../../app/theory/lesson-audio';
import type { AppError } from '../../core/errors';
import { playbackMidi, stepShift } from '../../core/lessons';
import type { FingeringChart, ListenStep as ListenStepData } from '../../core/schemas';
import { ChoiceQuestion } from './ChoiceQuestion';
import { LessonStaff, useNoteName } from './LessonStaff';
import { optionLabel } from './options';
import { Button, ListenIcon } from '../../ui';

export type ListenStepProps = {
  step: ListenStepData;
  chart: FingeringChart | null;
  completed: boolean;
  onComplete: () => void;
};

/**
 * Exercise: Nghe & nhận. The app plays a short sample, replayable any number
 * of times, and the learner picks what they heard. Once answered, the notes
 * are also shown on the staff, so it never relies on hearing alone.
 */
export function ListenStep({ step, chart, completed, onComplete }: ListenStepProps) {
  const t = useT();
  const name = useNoteName();
  const [heard, setHeard] = useState(false);
  const [solved, setSolved] = useState(completed);
  const [error, setError] = useState<AppError | null>(null);
  /** One shift for the whole sample, so "higher / lower" stays true on every flute. */
  const shift = stepShift(step, chart);

  const play = () => {
    setHeard(true);
    const sound = step.sound.map((m) => (m === null ? null : playbackMidi(m, shift)));
    const timing = { beats: step.beats, bpm: step.bpm, legato: step.legato };
    void lessonAudio.playNotes(sound, timing).then((r) => setError(r.ok ? null : r.error));
  };

  return (
    <div className="listen-step" data-testid="listen-step">
      <div className="listen-step__play">
        <Button variant="secondary" icon={<ListenIcon />} onClick={play} className="listen-step__button" data-testid="listen-play">
          {t(heard ? 'lesson.listen.replay' : 'lesson.listen.play')}
        </Button>
      </div>
      {error && <ErrorNotice error={error} />}
      <ChoiceQuestion
        options={step.options.map((o) => optionLabel(t, (m) => name(m, step.spelling), o))}
        answer={step.answer}
        why={t(step.whyKey)}
        initiallySolved={completed}
        onAnswered={() => {
          setSolved(true);
          onComplete();
        }}
      />
      {solved && <LessonStaff notes={step.notes} showNames shift={shift} spelling={step.spelling} />}
    </div>
  );
}
