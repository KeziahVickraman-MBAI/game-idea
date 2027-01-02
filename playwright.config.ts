import { defineConfig, devices } from '@playwright/test';

export const PORT = 8790;
export const ADS_PORT = 8791;
/** Asks phones to swap sockets every few seconds instead of every few minutes. */
export const SWAP_PORT = 8792;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', ...devices['Pixel 7'] },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    // The nearest thing to iOS Safari without a phone. Only tests tagged @webkit run here.
    { name: 'webkit', use: { ...devices['iPhone 14'] }, grep: /@webkit/ },
  ],
  webServer: [
    { command: `node scripts/serve.mjs ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: false, timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
    { command: `node scripts/serve.mjs ${ADS_PORT} --ads`, url: `http://localhost:${ADS_PORT}/`, reuseExistingServer: false, timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
    { command: `node scripts/serve.mjs ${SWAP_PORT}`, env: { SOCKET_LIFE: '{"easy":1000,"hard":3000}' }, url: `http://localhost:${SWAP_PORT}/`, reuseExistingServer: false, timeout: 60_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
  ],
});
