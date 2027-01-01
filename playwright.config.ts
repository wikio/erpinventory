import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  retries: process.env.CI ? 1 : 0,
  outputDir: 'test-results/playwright',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npm run start:server',
    // Test-only bootstrap fixture (throwaway local credentials for E2E runs).
    env: { SARI_AUTH_BOOTSTRAP_FILE: 'e2e/fixtures/auth-bootstrap.json' },
    url: 'http://127.0.0.1:3000/api/auth/captcha',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
