import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const CI = !!process.env.CI;

/**
 * Browser tests for the web app. The API is replaced by `support/mock-api.ts`, so the only thing that runs
 * is the Vite dev server for the Vue app. Screenshots of each step land in `screenshots/` (see tests/fixtures.ts).
 */
export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI ? [['list'], ['html', { open: 'never' }], ['github']] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-GB',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: `pnpm --filter @dashboard/web exec vite --port ${PORT} --strictPort`,
    cwd: '../..',
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !CI,
    timeout: 60_000,
  },
});
