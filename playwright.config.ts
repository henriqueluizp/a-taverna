import path from 'node:path';
import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const e2ePort = Number(process.env.E2E_PORT ?? 3410);
const e2eDbPath = path.join(os.tmpdir(), `a-taverna-e2e-${process.pid}.db`);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${e2ePort}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'node apps/server/dist/index.js',
    url: `http://127.0.0.1:${e2ePort}/api/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: String(e2ePort),
      DATABASE_PATH: e2eDbPath,
      BOT_DELAY_SCALE: '0.05',
      LOG_LEVEL: 'silent',
    },
  },
});
