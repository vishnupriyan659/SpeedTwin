import { defineConfig } from '@playwright/test';

const BACKEND_PORT = process.env.IL_TEST_API_PORT || '5059';
const PREVIEW_PORT = process.env.IL_TEST_UI_PORT || '4179';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'interventionLearningWorkspace.spec.js',
  timeout: 120000,
  expect: { timeout: 25000 },
  workers: 1,
  retries: 0,
  use: {
    baseURL: `http://127.0.0.1:${PREVIEW_PORT}`,
    headless: true,
    serviceWorkers: 'allow',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  webServer: [
    {
      command: `node -e "process.env.FORCE_MEMORY_DB='true'; process.env.PORT='${BACKEND_PORT}'; import('./server/src/index.js')"`,
      url: `http://127.0.0.1:${BACKEND_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 90000
    },
    {
      command: `node final-frontend/node_modules/vite/bin/vite.js preview --config final-frontend/vite.config.ts --port ${PREVIEW_PORT} --host 127.0.0.1 --strictPort`,
      url: `http://127.0.0.1:${PREVIEW_PORT}/intervention-learning`,
      reuseExistingServer: false,
      timeout: 60000
    }
  ]
});
