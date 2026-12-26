import { defineConfig, devices } from '@playwright/test';

// Dedicated isolated E2E ports + forced ephemeral in-memory MongoDB so E2E tests
// NEVER collide with localhost:3000/:5000 dev servers and NEVER mutate MongoDB Atlas.
const E2E_API_PORT = Number(process.env.E2E_API_PORT || 5055);
const E2E_UI_PORT = Number(process.env.E2E_UI_PORT || 4175);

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
      port: E2E_API_PORT,
      reuseExistingServer: false,
      timeout: 120000,
      env: {
        ...process.env,
        PORT: String(E2E_API_PORT),
        HOST: '127.0.0.1',
        FORCE_MEMORY_DB: 'true',
        DEMO_MODE: 'true',
        CLIENT_URL: `http://127.0.0.1:${E2E_UI_PORT},http://localhost:${E2E_UI_PORT}`
      }
    },
    {
      command: `npm.cmd run dev --prefix new-frontend -- --host 127.0.0.1 --port ${E2E_UI_PORT} --strictPort --bypass-lock`,
      port: E2E_UI_PORT,
      reuseExistingServer: false,
      timeout: 60000,
      env: {
        ...process.env,
        VITE_SPEEDTWIN_API_BASE_URL: `http://127.0.0.1:${E2E_API_PORT}`
      }
    }
  ],
  use: {
    baseURL: `http://127.0.0.1:${E2E_UI_PORT}`,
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
