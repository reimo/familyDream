import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env } from '../env';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Outgoing email. Real providers plug in here; dev/test use the outbox mailer or a capture. */
export interface Mailer {
  send(msg: MailMessage): Promise<void>;
}

type Log = (msg: string) => void;

/**
 * Dev mailer (development only — never the production default): logs the message so reset links
 * show in the API console, and writes it as an .eml file into `outboxDir` (skipped when outboxDir is '').
 */
export function createDevMailer(opts: { outboxDir?: string; log?: Log } = {}): Mailer {
  const outboxDir = opts.outboxDir ?? env.outboxDir;
  const log: Log = opts.log ?? ((m) => console.info(m));
  return {
    async send(msg) {
      log(`[mail] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
      if (!outboxDir) return;
      await fs.mkdir(outboxDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const safeTo = msg.to.replace(/[^a-zA-Z0-9@._-]/g, '_');
      const file = path.join(outboxDir, `${stamp}-${safeTo}.eml`);
      const boundary = `fd-${Math.random().toString(36).slice(2)}`;
      const headers = [
        `To: ${msg.to}`,
        'From: FamilyDream <no-reply@familydream.local>',
        `Subject: ${msg.subject}`,
        `Date: ${new Date().toUTCString()}`,
        'MIME-Version: 1.0',
      ];
      const body = msg.html
        ? [
            `Content-Type: multipart/alternative; boundary="${boundary}"`,
            '',
            `--${boundary}`,
            'Content-Type: text/plain; charset=utf-8',
            '',
            msg.text,
            `--${boundary}`,
            'Content-Type: text/html; charset=utf-8',
            '',
            msg.html,
            `--${boundary}--`,
          ]
        : ['Content-Type: text/plain; charset=utf-8', '', msg.text];
      await fs.writeFile(file, [...headers, ...body].join('\r\n'), 'utf8');
      log(`[mail] written to ${file}`);
    },
  };
}

/** any SMTP account works: a mail provider, or a personal mailbox with an app password */
export function createSmtpMailer(url: string, from: string): Mailer {
  const transport = nodemailer.createTransport(url);
  return {
    async send(msg) {
      await transport.sendMail({ from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
    },
  };
}

/** can a reset email really reach someone (or, in development, the outbox)? */
export const mailConfigured = () => current !== null || env.isDev || !!env.smtpUrl;

let current: Mailer | null = null;

/**
 * Production default when no real provider has been registered with setMailer(): never logs or stores
 * the message (it may hold a live reset link), just records that mail is not configured.
 */
function createUnconfiguredMailer(): Mailer {
  return {
    async send(msg) {
      console.error(`[mail] no mail provider configured; dropped "${msg.subject}" (set SMTP_URL and MAIL_FROM)`);
    },
  };
}

export function getMailer(): Mailer {
  return (current ??= env.smtpUrl ? createSmtpMailer(env.smtpUrl, env.mailFrom) : env.isDev ? createDevMailer() : createUnconfiguredMailer());
}

/** swap the mailer (tests capture messages; pass null to restore the default) */
export function setMailer(m: Mailer | null): void {
  current = m;
}
