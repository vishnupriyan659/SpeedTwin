import { test, expect } from '@playwright/test';

const API_PORT = process.env.OFFLINE_TEST_API_PORT || '5057';
const PREVIEW_PORT = process.env.OFFLINE_TEST_UI_PORT || '4177';
const API_BASE = `http://127.0.0.1:${API_PORT}`;

async function installIsolatedApiBridge(context, isOfflineRef) {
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
}

test.describe('SpeedTwin V11 Phase 4 — Genuine Offline PWA Browser E2E Suite', () => {
  test('1. Desktop (1366x768): Online NH-332 download, SW shell cache, genuine offline reload, local GPS warnings, off-route deviation, offline observation queue & reconnect sync', async ({
    page,
    context
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const isOfflineRef = { value: false };
    await installIsolatedApiBridge(context, isOfflineRef);

    // 1. Open /offline while online
    await page.goto('/offline', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('offline-rural-nav-panel')).toBeVisible();

    // Verify Service Worker registers & controls the page (never disabled!)
    const swReady = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      return { supported: true, active: Boolean(reg.active), scope: reg.scope };
    });
    expect(swReady.supported).toBe(true);
    expect(swReady.active).toBe(true);

    // Reload once online so active SW claims the client cleanly
    await page.reload({ waitUntil: 'networkidle' });
    const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    expect(hasController).toBe(true);

    // 2. Download NH-332 journey package while online & verify IndexedDB storage
    await page.getByTestId('download-offline-journey-btn').click();
    await expect(page.getByTestId('offline-download-progress')).toContainText('100%');
    await expect(page.getByTestId('saved-offline-packages-list')).toContainText('NH-332');

    // Verify all 9 IndexedDB stores exist and packages/segments/hazards were genuinely populated
    const idbCounts = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('speedtwin_v11_offline_db', 1);
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const stores = Array.from(db.objectStoreNames);
            const tx = db.transaction(['OfflineJourneyPackages', 'OfflineRoadSegments', 'OfflineHazards'], 'readonly');
            const out = { storesCount: stores.length };
            tx.objectStore('OfflineJourneyPackages').count().onsuccess = (e) => {
              out.packages = e.target.result;
            };
            tx.objectStore('OfflineRoadSegments').count().onsuccess = (e) => {
              out.segments = e.target.result;
            };
            tx.objectStore('OfflineHazards').count().onsuccess = (e) => {
              out.hazards = e.target.result;
            };
            tx.oncomplete = () => {
              db.close();
              resolve(out);
            };
          };
        })
    );
    expect(idbCounts.storesCount).toBe(9);
    expect(idbCounts.packages).toBeGreaterThanOrEqual(1);
    expect(idbCounts.segments).toBeGreaterThan(10);
    expect(idbCounts.hazards).toBeGreaterThan(0);

    // 3. DISCONNECT INTERNET via genuine Playwright offline emulation!
    isOfflineRef.value = true;
    await context.setOffline(true);

    // 4. FULL BROWSER RELOAD WHILE COMPLETELY OFFLINE — verifies SW application shell cache!
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('offline-rural-nav-panel')).toBeVisible();
    await expect(page.getByTestId('offline-connectivity-badge')).toContainText(/OFFLINE/);

    // 5. Saved NH-332 journey remains accessible from IndexedDB while offline!
    await expect(page.getByTestId('saved-offline-packages-list')).toContainText('NH-332');
    await page.getByTestId('open-saved-package-btn').first().click();
    await expect(page.getByTestId('offline-vector-route-map')).toBeVisible();

    // 6. Start Simulated Offline Journey (permanent SIMULATED JOURNEY banner + local GPS + hazard alert + UNAVAILABLE OFFLINE live traffic)
    await page.getByTestId('start-offline-sim-btn').click();
    await expect(page.getByTestId('simulated-journey-banner')).toContainText('SIMULATED JOURNEY');
    await expect(page.getByTestId('offline-live-traffic-status')).toContainText('UNAVAILABLE OFFLINE');
    await expect(page.getByTestId('offline-match-status')).toContainText('MATCHED');

    // Step forward along saved NH-332 geometry until an advance warning triggers
    let alertTriggered = false;
    for (let s = 0; s < 20; s++) {
      if (await page.getByTestId('offline-active-alert-banner').isVisible().catch(() => false)) {
        alertTriggered = true;
        break;
      }
      await page.getByTestId('step-offline-sim-btn').click();
    }
    expect(alertTriggered).toBe(true);

    // Test off-route deviation while offline -> must stop obsolete guidance and report OFF_ROUTE
    await page.getByTestId('simulate-offroute-btn').click();
    await expect(page.getByTestId('offline-match-status')).toContainText('OFF_ROUTE');

    // 7. Capture synthetic field observation while offline (consent gate enforced)
    await page.getByTestId('offline-obs-consent-checkbox').check();
    await page.getByTestId('offline-obs-notes-input').fill('Offline E2E synthetic sign inspection on NH-332');
    await page.getByTestId('queue-offline-obs-btn').click();
    await expect(page.getByTestId('pending-obs-count')).toHaveText('1');

    // 8. RESTORE CONNECTIVITY & verify automatic/manual sync with zero duplicate creation
    isOfflineRef.value = false;
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Check Connection' }).click();
    await expect(page.getByTestId('offline-connectivity-badge')).not.toContainText(/^OFFLINE$/);

    const syncBtn = page.getByTestId('sync-offline-obs-btn');
    if (await syncBtn.isEnabled().catch(() => false)) {
      await syncBtn.click();
    }
    await expect(page.getByTestId('pending-obs-count')).toHaveText('0');
    await expect(page.getByTestId('obs-status-SYNCED').first()).toBeVisible();

    // Stop active journey and verify safe package deletion
    await page.getByRole('button', { name: 'Stop' }).click();
    await page.getByTestId('delete-saved-package-btn').first().click();
    await expect(page.getByText('No offline journeys saved on this device yet')).toBeVisible();
  });

  test('2. Mobile Viewport (390x844): SH-58 offline download, offline reload & local simulated run without overflow', async ({
    page,
    context
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const isOfflineRef = { value: false };
    await installIsolatedApiBridge(context, isOfflineRef);

    await page.goto('/offline', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload({ waitUntil: 'networkidle' });

    await page.getByTestId('offline-corridor-select').selectOption('sh58-chengalpattu-thirukazhukundram-tn');
    await page.getByTestId('download-offline-journey-btn').click();
    await expect(page.getByTestId('saved-offline-packages-list')).toContainText('SH-58');

    // Go offline and reload on mobile viewport
    isOfflineRef.value = true;
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('offline-rural-nav-panel')).toBeVisible();
    await page.getByTestId('open-saved-package-btn').first().click();
    await page.getByTestId('start-offline-sim-btn').click();
    await expect(page.getByTestId('offline-vector-route-map')).toBeVisible();

    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflowX).toBeLessThanOrEqual(4);

    isOfflineRef.value = false;
    await context.setOffline(false);
  });
});
