/**
 * The Import dialog's shared frame (key-import mock): the footer slot each
 * step fills, the radio choice list (part / track pick and the out-of-range
 * choice), format chips, the file row and small formatters.
 */
import { createContext, useContext, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { renderToken, type TFunction } from '../../app/i18n';
import { naming } from '../../core/music';
import type { NamingSettings } from '../../core/schemas';
import { FileIcon } from '../../ui';

/** The dialog footer element the current step renders its actions into. */
export const FooterSlot = createContext<HTMLElement | null>(null);

/** Renders a step's actions in the dialog footer (secondary on the left, the primary pushed right). */
export function ImportFooter({ children }: { children: ReactNode }) {
  const slot = useContext(FooterSlot);
  return slot ? createPortal(children, slot) : null;
}

/** "+2" / "−2" for the transpose option. */
export const signed = (k: number): string => (k > 0 ? `+${k}` : `−${Math.abs(k)}`);

export function keyLabel(t: TFunction, fifths: number): string {
  if (fifths > 0) return t('import.keySharps', { n: fifths });
  if (fifths < 0) return t('import.keyFlats', { n: -fifths });
  return t('import.keyNone');
}

export const noteName = (t: TFunction, midi: number, settings: NamingSettings): string => renderToken(t, naming(midi, settings, null));

/** "18 KB" / "2,1 MB" in the UI language. */
export function formatSize(t: TFunction, bytes: number, lang: string): string {
  const kb = Math.max(1, Math.round(bytes / 1024));
  if (kb < 1024) return t('import.size.kb', { n: kb });
  const mb = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(bytes / (1024 * 1024));
  return t('import.size.mb', { n: mb });
}

const EXTENSIONS_ALL = ['.musicxml', '.xml', '.mxl', '.mid', '.midi'];
const EXTENSIONS_SHORT = ['.musicxml', '.mxl', '.mid'];

/** The accepted formats as mono chips, an optional "MIDI: thử nghiệm" tag and the size limit. */
export function FormatChips({ t, full = false }: { t: TFunction; full?: boolean }) {
  return (
    <div className="format-chips">
      {(full ? EXTENSIONS_ALL : EXTENSIONS_SHORT).map((ext) => (
        <span key={ext} className="format-chips__chip">
          {ext}
        </span>
      ))}
      {full && <span className="format-chips__tag">{t('import.midiExperimental')}</span>}
      <span className="format-chips__limit">{t('import.maxSize')}</span>
    </div>
  );
}

/** A file's name and a status line ("18 KB · không mở được"); `error` uses the red frame. */
export function FileRow({ name, detail, error = false, children }: { name: string; detail: string; error?: boolean; children?: ReactNode }) {
  return (
    <div className={error ? 'import-file import-file--error' : 'import-file'} data-testid="import-file">
      <span className="import-file__icon" aria-hidden="true">
        <FileIcon />
      </span>
      <div className="import-file__text">
        <p className="import-file__name">{name}</p>
        <p className="import-file__detail">{detail}</p>
        {children}
      </div>
    </div>
  );
}

export type ChoiceOption<V> = {
  value: V;
  title: string;
  /** A short tag after the title ("Gợi ý", "Vừa tầm sáo"). */
  tag?: string;
  /** Lines under the title. */
  lines?: readonly { text: string; tone?: 'warn' }[];
  /** Decorative content on the right (a staff preview); hidden from assistive tech. */
  aside?: ReactNode;
};

type ChoiceListProps<V> = {
  label: string;
  options: readonly ChoiceOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** `list`: one per row (part / track pick). `grid`: two columns (the out-of-range choice). */
  layout?: 'list' | 'grid';
  testId?: string;
};

/**
 * A radio group of choice tiles (key-import mock → `.voice` / `.opt`): the
 * checked tile has a 2px ink border and a filled ring. Arrow keys, Home and
 * End move the selection and focus (one tab stop); Space or Enter selects.
 * Each radio is named by its title and described by its tag and lines.
 */
export function ChoiceList<V extends string | number>({ label, options, value, onChange, layout = 'list', testId }: ChoiceListProps<V>) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const selected = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const n = options.length;
    let next: number;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key === ' ' || e.key === 'Enter') next = i;
    else return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={`choice-list choice-list--${layout}`} data-testid={testId}>
      {options.map((o, i) => (
        <ChoiceTile
          key={String(o.value)}
          option={o}
          checked={i === selected}
          tileRef={(el) => {
            refs.current[i] = el;
          }}
          onSelect={() => onChange(o.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
        />
      ))}
    </div>
  );
}

function ChoiceTile<V>({
  option,
  checked,
  tileRef,
  onSelect,
  onKeyDown,
}: {
  option: ChoiceOption<V>;
  checked: boolean;
  tileRef: (el: HTMLDivElement | null) => void;
  onSelect: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const id = useId();
  const described = [option.tag ? `${id}-tag` : null, ...(option.lines ?? []).map((_, k) => `${id}-l${k}`)].filter(Boolean).join(' ');
  return (
    <div
      ref={tileRef}
      role="radio"
      aria-checked={checked}
      aria-labelledby={`${id}-title`}
      aria-describedby={described || undefined}
      tabIndex={checked ? 0 : -1}
      className="choice-tile"
      onClick={onSelect}
      onKeyDown={onKeyDown}
    >
      <span className="choice-tile__radio" aria-hidden="true" />
      <span className="choice-tile__text">
        <span className="choice-tile__head">
          <span id={`${id}-title`} className="choice-tile__title">
            {option.title}
          </span>
          {option.tag && (
            <span id={`${id}-tag`} className="choice-tile__tag">
              {option.tag}
            </span>
          )}
        </span>
        {(option.lines ?? []).map((line, k) => (
          <span key={k} id={`${id}-l${k}`} className="choice-tile__line" data-tone={line.tone}>
            {line.text}
          </span>
        ))}
      </span>
      {option.aside && (
        <span className="choice-tile__aside" aria-hidden="true">
          {option.aside}
        </span>
      )}
    </div>
  );
}
