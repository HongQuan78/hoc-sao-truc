/** A tiny SMTP server that keeps what it is sent: enough of RFC 5321 for nodemailer, nothing more. */
import { createServer, type Socket } from 'node:net';

export type ReceivedMail = { readonly from: string; readonly to: readonly string[]; readonly subject: string; readonly text: string };

export type SmtpSink = {
  readonly url: string;
  readonly mails: readonly ReceivedMail[];
  /** Resolves with mail number `index` (0-based) once it arrived. */
  mail(index: number): Promise<ReceivedMail>;
  close(): Promise<void>;
};

const WAIT_MS = 5_000;

function decodeQuotedPrintable(value: string): string {
  const bytes = value
    .replace(/=\r\n/g, '')
    .replace(/((?:=[0-9A-F]{2})+)/g, (run) => Buffer.from(run.replaceAll('=', ''), 'hex').toString('utf8'));
  return bytes;
}

function decodeBody(encoding: string, body: string): string {
  if (/base64/i.test(encoding)) return Buffer.from(body, 'base64').toString('utf8');
  return /quoted-printable/i.test(encoding) ? decodeQuotedPrintable(body) : body;
}

/** `=?UTF-8?Q?…?=` and `=?UTF-8?B?…?=` words; adjacent words join without the space between them. */
function decodeHeader(value: string): string {
  return value.replace(/\?=\s+=\?/g, '?==?').replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_, kind: string, word: string) =>
    kind.toLowerCase() === 'b' ? Buffer.from(word, 'base64').toString('utf8') : decodeQuotedPrintable(word.replaceAll('_', ' ')),
  );
}

const header = (head: string, name: string): string =>
  new RegExp(`^${name}:\\s*((?:.|\\r\\n[ \\t])*)`, 'im').exec(head)?.[1]?.replace(/\r\n[ \t]/g, ' ') ?? '';

function parse(raw: string, from: string, to: string[]): ReceivedMail {
  const split = raw.indexOf('\r\n\r\n');
  const head = raw.slice(0, split);
  const boundary = /boundary="?([^";]+)"?/i.exec(header(head, 'content-type'))?.[1];
  const parts = boundary === undefined ? [raw] : raw.slice(split).split(`--${boundary}`);
  const plain = parts.find((part) => /content-type:\s*text\/plain/i.test(part))?.replace(/^\r\n/, '') ?? raw;
  const at = plain.indexOf('\r\n\r\n');
  return {
    from,
    to,
    subject: decodeHeader(header(head, 'subject')),
    text: decodeBody(header(plain.slice(0, at), 'content-transfer-encoding'), plain.slice(at + 4)),
  };
}

export async function startSmtpSink(): Promise<SmtpSink> {
  const mails: ReceivedMail[] = [];
  const sockets = new Set<Socket>();

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.setEncoding('utf8');
    let buffer = '';
    let inData = false;
    let from = '';
    let to: string[] = [];
    socket.write('220 sink ESMTP\r\n');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          mails.push(parse(buffer.slice(0, end).replace(/^\.\./gm, '.'), from, to));
          buffer = buffer.slice(end + 5);
          inData = false;
          to = [];
          socket.write('250 stored\r\n');
          continue;
        }
        const end = buffer.indexOf('\r\n');
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const address = /<([^>]*)>/.exec(line)?.[1] ?? '';
        if (/^MAIL FROM/i.test(line)) from = address;
        if (/^RCPT TO/i.test(line)) to.push(address);
        if (/^DATA/i.test(line)) {
          inData = true;
          socket.write('354 go\r\n');
        } else if (/^QUIT/i.test(line)) {
          socket.end('221 bye\r\n');
        } else {
          socket.write('250 ok\r\n');
        }
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;

  return {
    url: `smtp://127.0.0.1:${port}`,
    mails,
    async mail(index) {
      const deadline = Date.now() + WAIT_MS;
      for (;;) {
        const mail = mails[index];
        if (mail) return mail;
        if (Date.now() > deadline) throw new Error(`mail ${index} did not arrive within ${WAIT_MS} ms (${mails.length} so far)`);
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
