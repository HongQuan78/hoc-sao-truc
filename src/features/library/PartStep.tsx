import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { activeRange, preferredPart, type PartsImport } from '../../app/library/import';
import { useActiveProfile } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { checkRange } from '../../core/music';
import type { Score } from '../../core/schemas';
import { Button, MiniStaff } from '../../ui';
import { ChoiceList, ImportFooter, noteName } from './import-frame';
import { ImportPreview, PREVIEW_NOTES } from './ImportPreview';

type PartsFlowProps = { parts: PartsImport; onSaved: (score: Score) => void; onChooseAnother: () => void };

/**
 * A MusicXML file with two or more parts that have notes: "Chọn bè giai điệu"
 * (each part's name, note count and range, with the best fit preselected),
 * then the preview of the chosen part. Only that part is saved.
 */
export function PartsFlow({ parts, onSaved, onChooseAnother }: PartsFlowProps) {
  const t = useT();
  const naming = useSettingsStore((s) => s.settings.naming);
  const profile = useActiveProfile();
  const range = useMemo(() => activeRange(profile), [profile]);
  const [selected, setSelected] = useState(() => (preferredPart(parts.parts, range) ?? parts.parts[0]).id);
  const [step, setStep] = useState<'pick' | 'preview'>('pick');
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef(step);

  // Back from the preview: focus the step heading rather than losing it to <body>. Only on a real
  // preview → pick change, so StrictMode's repeated mount effect does not focus it on first mount.
  useEffect(() => {
    if (step === 'pick' && previous.current === 'preview') heading.current?.focus();
    previous.current = step;
  }, [step]);

  const chosen = parts.parts.find((p) => p.id === selected) ?? parts.parts[0];
  if (step === 'preview') {
    return <ImportPreview key={chosen.id} draft={chosen.draft} onSaved={onSaved} onChooseAnother={onChooseAnother} onBack={() => setStep('pick')} />;
  }

  const options = parts.parts.map((p, i) => {
    const { meta, notes } = p.draft;
    const outside = range ? checkRange(notes, range).outOfRange.length : 0;
    const spelling = meta.keyFifths < 0 ? 'flat' : 'sharp';
    return {
      value: p.id,
      title: p.name.trim() || t('import.parts.unnamed', { n: i + 1 }),
      tag: range && outside === 0 ? t('import.parts.fits') : undefined,
      lines: [
        {
          text: t('import.midi.trackStats', {
            n: meta.noteCount,
            low: noteName(t, meta.lowestMidi, naming),
            high: noteName(t, meta.highestMidi, naming),
          }),
        },
        ...(outside > 0 ? [{ text: t('import.parts.outside', { n: outside }), tone: 'warn' as const }] : []),
      ],
      aside: (
        <MiniStaff
          notes={notes.slice(0, PREVIEW_NOTES).map((n) => ({ midi: n.midi, spelling }) as const)}
          label={t('import.previewLabel', { title: p.name.trim() || meta.title })}
        />
      ),
    };
  });

  return (
    <>
      <h3 className="import-step-title" ref={heading} tabIndex={-1}>
        {t('import.parts.title')}
      </h3>
      <p className="import-muted">{t('import.parts.hint', { file: parts.fileName, n: parts.parts.length })}</p>
      <ChoiceList label={t('import.parts.choice')} options={options} value={selected} onChange={setSelected} testId="import-parts" />
      <p className="import-note">{t('import.parts.note')}</p>
      <ImportFooter>
        <Button onClick={onChooseAnother}>{t('import.chooseAnother')}</Button>
        <span className="import-footer__spacer" />
        <Button variant="primary-lg" onClick={() => setStep('preview')}>
          {t('import.midi.next')}
        </Button>
      </ImportFooter>
    </>
  );
}
