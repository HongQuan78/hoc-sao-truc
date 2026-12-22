import { useEffect, useRef, type ReactNode } from 'react';
import { leaveAuthScreens, useAuthStore } from '../../app/auth';

/** Once somebody is signed in, the account screens have nothing to offer: back to where the learner was. */
export function useLeaveWhenSignedIn(): void {
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  useEffect(() => {
    if (signedIn) leaveAuthScreens();
  }, [signedIn]);
}

/** The 440px card on the stage (DESIGN.md → auth-card): title, one lead line, then the form. */
export function AuthCard({ title, lead, children, testId }: { title: string; lead?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <section className="auth-card" data-testid={testId}>
      <h1 className="auth-card__title">{title}</h1>
      {lead && <p className="auth-card__lead">{lead}</p>}
      {children}
    </section>
  );
}

/** A result screen in place of a form: an icon tile, then the title, which takes focus because the form it replaces is gone. */
export function AuthDone({ title, icon, children, testId }: { title: string; icon: ReactNode; children: ReactNode; testId: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="auth-card auth-card--done" data-testid={testId}>
      <span className="auth-card__tile" aria-hidden="true">
        {icon}
      </span>
      <h1 ref={heading} className="auth-card__title" tabIndex={-1}>
        {title}
      </h1>
      {children}
    </section>
  );
}
