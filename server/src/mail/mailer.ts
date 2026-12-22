/** One mail, ready to send. */
export type Mail = {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
};

/**
 * The only way out for mail (AD-17). `mail/smtp.ts` is the one adapter today;
 * the production provider is still open and will sit behind the same port.
 */
export type Mailer = {
  /** Resolves once the server accepted the mail; rejects otherwise. */
  send(mail: Mail): Promise<void>;
  close(): void;
};
