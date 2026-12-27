/**
 * pnpm home:setup [https://money.example.com] — prepare the family's own server: settings with a fresh secret
 * in apps/api/.env.home and an empty database. Safe to run again: existing settings and data are kept.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, '.env.home');
const arg = process.argv.slice(2).find((a) => a !== '--');
let url = 'http://localhost:4300';
if (arg) {
  if (!/^https?:\/\//.test(arg) || !URL.canParse(arg)) {
    console.error('Give the full address, for example: pnpm home:setup https://money.example.com');
    process.exit(1);
  }
  url = new URL(arg).origin;
}

if (fs.existsSync(file)) {
  console.log(`Keeping the settings in ${file}${arg ? ' (edit APP_URL there to change the address)' : ''}`);
} else {
  const settings = `# Settings for the family's own server (pnpm home:start). Keep this file private.
NODE_ENV=production
PORT=4300
DATABASE_URL="file:./data/home.db"
# signs the sign-in sessions; changing it signs everyone out
JWT_SECRET="${randomBytes(48).toString('base64url')}"
# where the family opens the app; password reset links use it
APP_URL=${url}
SERVE_WEB=true
# requests arrive through one proxy on this computer (cloudflared)
TRUST_PROXY=1
# first = only the first family can sign up, then it closes by itself
SIGNUP=first
# optional: password reset emails. Without them, use: pnpm home:reset-link <email>
#SMTP_URL=smtps://user:app-password@smtp.example.com
#MAIL_FROM=FamilyDream <you@example.com>
`;
  fs.writeFileSync(file, settings, { mode: 0o600, flag: 'wx' });
  console.log(`Wrote ${file}`);
}
fs.mkdirSync(path.join(root, 'data'), { recursive: true, mode: 0o700 });
execFileSync('pnpm', ['run', 'db:migrate:deploy'], { cwd: root, stdio: 'inherit', env: { ...process.env, ENV_FILE: '.env.home' } });
console.log('\nReady. Next: pnpm home:build, then pnpm home:start');
