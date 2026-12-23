import { test, expect } from '@playwright/test';

const API_PORT = process.env.FV_TEST_API_PORT || '5058';
const PREVIEW_PORT = process.env.FV_TEST_UI_PORT || '4178';
const API_BASE = `http://127.0.0.1:${API_PORT}`;

test.describe('SpeedTwin V11 Phase 5 — Isolated Field Validation Workspace E2E (Online -> Offline -> Reload -> Sync -> Ablation)', () => {
  test('Complete field validation research workflow across intermittent connectivity & offline reload', async ({
    page,
    context
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const isOfflineRef = { value: false };

    await context.route('**/api/**', async (route) => {
      if (isOfflineRef.value) {
        await route.abort('internetdisconnected');
        return;
      }
      const url = new URL(route.request().url());
      if (url.port === PREVIEW_PORT || url.port === '5000') {
        const target = `${API_BASE}${url.pathname}${url.search}`;
        const resp = await route.fetch({ url: target });
        await route.fulfill({ response: resp });
        return;
      }
      await route.continue();
    });

    // 1. Open /field-validation online & let SW take control
    await page.goto('/field-validation', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('field-validation-workspace')).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByTestId('fv-dashboard-content')).toBeVisible();

    // 2. Configure Simulated Browser GPS Test with consent & passenger safety confirmed
    await page.getByTestId('fv-mode-select').selectOption('SIMULATED_BROWSER_TEST');
    await expect(page.getByTestId('fv-simulated-badge')).toBeVisible();
    await page.getByTestId('fv-consent-checkbox').check();
    await page.getByTestId('fv-safety-checkbox').check();
    await page.getByTestId('fv-start-btn').click();
    await page.getByTestId('fv-sim-gps-btn').click();
    await page.getByTestId('fv-sim-gps-btn').click();
    await expect(page.getByTestId('fv-sample-count')).toHaveText('2');

    // 3. Lose connectivity mid-experiment & record an offline ground-truth observation
    isOfflineRef.value = true;
    await context.setOffline(true);
    await page.getByTestId('fv-review-obs-btn').click();
    await expect(page.getByTestId('fv-review-card')).toBeVisible();
    await page.getByTestId('fv-confirm-save-obs-btn').click();
    await expect(page.getByTestId('fv-pending-count')).toHaveText('1');

    // 4. Reload /field-validation while completely offline -> SW shell boots & IndexedDB queue survives!
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('field-validation-workspace')).toBeVisible();
    await expect(page.getByTestId('fv-pending-count')).toHaveText('1');

    // 5. Reconnect & synchronise queued observations cleanly
    isOfflineRef.value = false;
    await context.setOffline(false);
    await page.getByTestId('fv-sync-btn').click();
    await expect(page.getByTestId('fv-pending-count')).toHaveText('0');
    await expect(page.getByTestId('fv-obs-status-SYNCED').first()).toBeVisible();

    // 6. Run 10-Configuration Ablation & Export Anonymised JSON Report
    await page.getByTestId('fv-run-ablation-btn').click();
    await expect(page.getByTestId('fv-ablation-results')).toContainText('10_ONLINE_VS_OFFLINE_NAVIGATION_PARITY');
    await page.getByTestId('fv-export-json-btn').click();
    await expect(page.getByTestId('fv-export-banner')).toContainText('Exported anonymised Phase 5 scientific report');
  });
});
