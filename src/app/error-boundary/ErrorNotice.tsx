import { useT } from '../i18n';
import type { AppError } from '../../core/errors';

/** An AppError rendered as its i18n title + next step (AD-12). Never the raw detail. */
export function ErrorNotice({ error }: { error: AppError }) {
  const t = useT();
  return (
    <div className="notice notice--error" role="alert" data-code={error.code}>
      <p className="type-title">{t(`error.${error.code}.title`)}</p>
      <p className="type-body-md">{t(`error.${error.code}.next`)}</p>
    </div>
  );
}
