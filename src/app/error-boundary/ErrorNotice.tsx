import { useT } from '../i18n';
import type { AppError } from '../../core/errors';

/**
 * An AppError rendered as its i18n title + next step (AD-12). Never the raw
 * detail. `nextKey` swaps in a context-specific next step (e.g. MIDI import).
 */
export function ErrorNotice({ error, nextKey }: { error: AppError; nextKey?: string }) {
  const t = useT();
  return (
    <div className="notice notice--error" role="alert" data-code={error.code}>
      <p className="type-title">{t(`error.${error.code}.title`)}</p>
      <p className="type-body-md">{t(nextKey ?? `error.${error.code}.next`)}</p>
    </div>
  );
}
