import type { ReactNode } from 'react';
import { useT } from '../../app/i18n';
import { BackIcon, Button } from '../../ui';

/** Kicker ("Bước 1/3 · Sáo của bạn"), headline and lead of a setup step. */
export function StepHeading({ kicker, title, lead, aside }: { kicker: string; title: string; lead: string; aside?: ReactNode }) {
  return (
    <>
      <div className="setup-kicker-row">
        <p className="setup-kicker">{kicker}</p>
        {aside}
      </div>
      <h1 className="setup-title type-headline-lg">{title}</h1>
      <p className="setup-lead">{lead}</p>
    </>
  );
}

export type FooterPrimary = {
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  disabledReason?: string;
  testId: string;
};

/**
 * The card footer: "Quay lại" on the left (omitted when there is nowhere to
 * go back to), then a note, any secondary actions and the one ink primary.
 */
export function SetupFooter({
  onBack,
  backDisabled,
  note,
  actions,
  primary,
}: {
  onBack?: () => void;
  /** Disables "Quay lại" while the step saves or waits (the busy primary says why). */
  backDisabled?: boolean;
  note?: string | null;
  actions?: ReactNode;
  primary?: FooterPrimary | null;
}) {
  const t = useT();
  return (
    <div className="setup-card__footer">
      {onBack && (
        <Button variant="ghost" icon={<BackIcon />} onClick={onBack} disabled={backDisabled} data-testid="setup-back">
          {t('setup.back')}
        </Button>
      )}
      <div className="setup-card__footer-end">
        {note && <span className="setup-caption">{note}</span>}
        {actions}
        {primary && (
          <Button
            variant="primary-lg"
            onClick={primary.onClick}
            disabled={primary.disabled}
            disabledReason={primary.disabledReason}
            data-testid={primary.testId}
          >
            {primary.label}
            {primary.icon}
          </Button>
        )}
      </div>
    </div>
  );
}
