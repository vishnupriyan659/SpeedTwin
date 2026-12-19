import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /newFrontendIntegration\.spec\.js/,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  timeout: 90000,
  reporter: 'list',
  webServer: [
    {
      command: 'node server/src/index.js',
      port: 5000,
      reuseExistingServer: false,
      timeout: 120000
    },
    {
      command: 'npm.cmd run preview --prefix new-frontend -- --host 127.0.0.1 --port 4174',
      port: 4174,
      reuseExistingServer: false,
      timeout: 60000
    }
  ],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'on-first-retry',
    headless: true,
    viewport: { width: 1440, height: 900 }
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'msedge' }
    }
  ]
});
