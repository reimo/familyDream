/** pnpm home:reset-link <email> — a password reset link without email, for whoever runs the server */
import { createDb } from '../src/db';
import { env } from '../src/env';
import { RESET_TTL_MS } from '../src/handlers/account';
import { randomToken, sha256 } from '../src/lib/auth';

const email = process.argv.slice(2).find((a) => a !== '--')?.trim().toLowerCase();
if (!email) {
  console.error('Usage: pnpm home:reset-link <parent email>');
  process.exit(1);
}
const db = createDb(env.databaseUrl);
const user = await db.user.findUnique({ where: { email } });
if (!user || user.role !== 'PARENT') {
  console.error('No parent with that email.');
  process.exitCode = 1;
} else {
  const token = randomToken();
  await db.passwordResetToken.create({ data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) } });
  console.log(`Open this within 30 minutes to choose a new password for ${user.displayName}:\n${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`);
}
await db.$disconnect();
