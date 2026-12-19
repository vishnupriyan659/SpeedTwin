import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /visualLayoutRegression\.spec\.js/,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  timeout: 90000,
  reporter: 'list',
  use: {
    baseURL: process.env.VISUAL_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    headless: true
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'msedge' }
    }
  ]
});
