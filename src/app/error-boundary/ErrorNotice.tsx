import { useT } from '../i18n';
import type { AppError } from '../../core/errors';

/**
 * An AppError rendered as its i18n title + next step (AD-12), as an inline
 * `err` notice (ui/Notice markup). Never the raw detail. `nextKey` swaps in a
 * context-specific next step (e.g. MIDI import).
 */
export function ErrorNotice({ error, nextKey }: { error: AppError; nextKey?: string }) {
  const t = useT();
  return (
    <div className="notice notice--err notice--inline" role="alert" data-code={error.code}>
      <span className="notice__icon" aria-hidden="true" />
      <div className="notice__text">
        <p className="notice__title">{t(`error.${error.code}.title`)}</p>
        <p>{t(nextKey ?? `error.${error.code}.next`)}</p>
      </div>
    </div>
  );
}
