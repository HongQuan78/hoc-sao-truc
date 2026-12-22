import { createTransport } from 'nodemailer';
import type { Mailer } from './mailer';

/** A dead mail server must not hold a shutdown (or a socket) for minutes, nodemailer's default. */
const TIMEOUT_MS = 10_000;

export type SmtpOptions = { readonly url: string; readonly from: string };

/** The `Mailer` over SMTP (Mailpit in development). Connects per mail, nothing at start. */
export function createSmtpMailer({ url, from }: SmtpOptions): Mailer {
  const transport = createTransport({
    url,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
    // Mail content never names a file or URL to attach.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    async send({ to, subject, text, html }) {
      // An address object, so the recipient is never parsed as a list.
      await transport.sendMail({ from, to: { name: '', address: to }, subject, text, html });
    },
    close: () => transport.close(),
  };
}
