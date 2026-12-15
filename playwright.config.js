import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  timeout: 60000,
  reporter: 'list',
  webServer: [
    {
      command: 'node server/src/index.js',
      port: 5000,
      reuseExistingServer: false,
      timeout: 120000
    },
    {
      command: 'npm.cmd run preview --workspace=client -- --host 127.0.0.1',
      port: 4173,
      reuseExistingServer: false,
      timeout: 60000
    }
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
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
