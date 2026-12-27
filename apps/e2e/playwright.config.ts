import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/*
 * Runs against the exported web app (pnpm home:build) served by the API, the same way the family's server
 * does it, but on its own port with a fresh copy of the demo family in the temp folder.
 */
const PORT = 4391;
// workers load this file again, so the folder name must not change within a run
process.env.E2E_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'familydream-e2e-'));
const dir = process.env.E2E_DIR;

export default defineConfig({
  testDir: './tests',
  // each file is independent of the others; tests inside a file may build on each other
  workers: 4,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', actionTimeout: 6_000, ...devices['Desktop Chrome'] },
  webServer: {
    command: 'pnpm run db:setup && pnpm exec tsx src/server.ts',
    cwd: path.resolve(import.meta.dirname, '../api'),
    url: `http://localhost:${PORT}/health`,
    timeout: 90_000,
    reuseExistingServer: false,
    env: {
      ENV_FILE: '.env.e2e-none', // ignore the developer's own settings
      NODE_ENV: 'development',
      PORT: String(PORT),
      HOST: '127.0.0.1',
      DATABASE_URL: `file:${dir}/e2e.db`,
      MAIL_OUTBOX_DIR: `${dir}/outbox`,
      SERVE_WEB: 'true',
    },
  },
});
