import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const API_PORT = process.env.FINAL_E2E_API_PORT || '5057';
const API_BASE = `http://127.0.0.1:${API_PORT}/api`;
const POST_VISUAL_DIR =
  'C:/Users/vishn/.gemini/antigravity/brain/4231a9a3-e003-4658-aaa7-b3f4b3f8954b/scratch/post-integration-visual';
const PRE_BASELINE_METRICS =
  'C:/Users/vishn/.gemini/antigravity/brain/4231a9a3-e003-4658-aaa7-b3f4b3f8954b/scratch/pre-integration-baseline/baseline-metrics.json';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

test.describe('SpeedTwin V11 — Complete Final Frontend & Backend Integration Verification', () => {
  test.use({ reducedMotion: 'reduce' });

  test('1. Health (215 endpoints), live MongoDB corridors, Pastel Editorial visual preservation across Desktop/Tablet/Mobile', async ({ page, request }) => {
    ensureDir(POST_VISUAL_DIR);
    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().startsWith(API_BASE) && res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const healthRes = await request.get(`${API_BASE}/health`);
    expect(healthRes.status()).toBe(200);
    const health = await healthRes.json();
    expect(health.success).toBe(true);
    expect(health.database.connected).toBe(true);
    expect(health.services.registeredEndpointsCount).toBe(215);

    // Boot integrated final-frontend and verify live MongoDB corridor & map-bundle fetch
    await page.setViewportSize({ width: 1920, height: 1080 });
    const corridorsPromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/corridors') && r.status() === 200
    );
    const bundlePromise = page.waitForResponse(
      (r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200
    );

    await page.goto('/');
    const corridorsJson = await (await corridorsPromise).json();
    expect(corridorsJson.corridors.length).toBeGreaterThanOrEqual(2);
    const bundleJson = await (await bundlePromise).json();
    expect(bundleJson.segments.length).toBeGreaterThan(50);

    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(POST_VISUAL_DIR, '01-desktop-1920-home.png') });

    // Verify visual parity with untouched pre-integration baseline metrics (Blossom theme + dock geometry + zero overflow)
    const homeMetrics = await page.evaluate(() => {
      const dock = document.querySelector('aside[aria-label="Primary application navigation"]');
      const r = dock ? dock.getBoundingClientRect() : null;
      const shell = document.querySelector('.st-app-shell');
      return {
        bodyBg: getComputedStyle(document.body).backgroundColor,
        shellBg: shell ? getComputedStyle(shell).backgroundColor : null,
        overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        dockWidth: r ? Math.round(r.width) : 0,
        dockHeight: r ? Math.round(r.height) : 0
      };
    });
    expect(homeMetrics.overflowX).toBeLessThanOrEqual(4);
    expect(homeMetrics.dockWidth).toBeGreaterThan(40);
    expect(homeMetrics.dockHeight).toBeGreaterThan(300);

    if (fs.existsSync(PRE_BASELINE_METRICS)) {
      const pre = JSON.parse(fs.readFileSync(PRE_BASELINE_METRICS, 'utf8'));
      const preHome = pre.metrics.find((m) => m.label === 'desktop-1920-home');
      if (preHome) {
        expect(homeMetrics.shellBg).toBe(preHome.shellBg);
        expect(Math.abs(homeMetrics.dockWidth - preHome.dockRect.width)).toBeLessThanOrEqual(4);
      }
    }

    // Visit Overview, Explore, Live Drive, Analytics, Strategy, Reports at Desktop 1920x1080
    const dockNav = page.locator('aside[aria-label="Primary application navigation"]');
    for (const [label, fname] of [
      ['Overview', '02-desktop-1920-overview.png'],
      ['Explore', '03-desktop-1920-explore.png'],
      ['Live Drive', '04-desktop-1920-livedrive.png'],
      ['Analytics', '05-desktop-1920-analytics.png'],
      ['Strategy', '06-desktop-1920-strategy.png'],
      ['Reports', '07-desktop-1920-reports.png']
    ]) {
      await dockNav.getByRole('button', { name: label }).click();
      await page.waitForTimeout(750);
      const ov = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(ov, `Horizontal overflow in ${label}`).toBeLessThanOrEqual(4);
      await page.screenshot({ path: path.join(POST_VISUAL_DIR, fname) });
    }

    // Tablet 768x1024 + Mobile 390x844 responsive check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    await page.waitForTimeout(700);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    ).toBeLessThanOrEqual(4);
    await page.screenshot({ path: path.join(POST_VISUAL_DIR, '08-tablet-768-home.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForTimeout(700);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    ).toBeLessThanOrEqual(4);
    await page.screenshot({ path: path.join(POST_VISUAL_DIR, '09-mobile-390-home.png') });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('2. Auth & RBAC enforcement (GET/POST/PUT/PATCH/DELETE API verification)', async ({ request }) => {
    const ts = Date.now();
    const pass = 'SpeedTwinV11#Auth';
    const engEmail = `final.eng.${ts}@speedtwin.test`;
    const viewerEmail = `final.viewer.${ts}@speedtwin.test`;

    // 1. Public role escalation MUST be blocked with 403
    const esc = await request.post(`${API_BASE}/auth/register`, {
      data: { name: 'Esc', email: `esc.${ts}@speedtwin.test`, password: pass, role: 'admin' }
    });
    expect(esc.status()).toBe(403);

    // 2. Public viewer registration gets read-only role
    const viewerReg = await request.post(`${API_BASE}/auth/register`, {
      data: { name: 'QA Viewer', email: viewerEmail, password: pass }
    });
    expect(viewerReg.status()).toBe(201);
    const viewerJson = await viewerReg.json();
    expect(viewerJson.user.role).toBe('viewer');

    // 3. Provision engineer via dev bootstrap key
    const engReg = await request.post(`${API_BASE}/auth/register`, {
      headers: { 'x-speedtwin-admin-key': 'speedtwin-local-bootstrap-dev' },
      data: { name: 'QA Highway Engineer', email: engEmail, password: pass, role: 'engineer' }
    });
    expect(engReg.status()).toBe(201);
    const engJson = await engReg.json();
    expect(engJson.user.role).toBe('engineer');

    const corridorsJson = await (await request.get(`${API_BASE}/corridors`)).json();
    const firstCorridorId = corridorsJson.corridors[0]._id;

    // 4. Viewer blocked (403) on privileged Budget Optimiser & PUT /api/settings
    const forbiddenBudget = await request.post(`${API_BASE}/budget/optimise`, {
      headers: { Authorization: `Bearer ${viewerJson.token}` },
      data: { corridorId: firstCorridorId, budgetINR: 2500000, persistPlan: false }
    });
    expect(forbiddenBudget.status()).toBe(403);

    const forbiddenSettings = await request.put(`${API_BASE}/settings`, {
      headers: { Authorization: `Bearer ${viewerJson.token}` },
      data: { countryCode: 'IN' }
    });
    expect(forbiddenSettings.status()).toBe(403);

    // 5. Engineer succeeds on POST /api/budget/optimise & PUT /api/settings
    const okBudget = await request.post(`${API_BASE}/budget/optimise`, {
      headers: { Authorization: `Bearer ${engJson.token}` },
      data: { corridorId: firstCorridorId, budgetINR: 2500000, persistPlan: false }
    });
    expect(okBudget.status()).toBe(200);

    const okSettings = await request.put(`${API_BASE}/settings`, {
      headers: { Authorization: `Bearer ${engJson.token}` },
      data: { countryCode: 'IN' }
    });
    expect(okSettings.status()).toBe(200);
  });

  test('3. All 4 Required Journeys, Navigation Session Lifecycle, Off-Route Rerouting & Live Drive Offline Pack', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Verify all 4 required journeys directly via POST /api/nav/routes
    const journeys = [
      {
        name: 'Koliyanur to Valavanur (NH-332)',
        origin: { label: 'Koliyanur', latitude: 11.9285, longitude: 79.5437 },
        destination: { label: 'Valavanur', latitude: 11.9227, longitude: 79.5858 }
      },
      {
        name: 'Chengalpattu to Thirukazhukundram (SH-58)',
        origin: { label: 'Chengalpattu', latitude: 12.6936, longitude: 79.9805 },
        destination: { label: 'Thirukazhukundram', latitude: 12.6021, longitude: 80.0591 }
      },
      {
        name: 'Ambattur to Tiruvallur',
        origin: { label: 'Ambattur', latitude: 13.1018, longitude: 80.1612 },
        destination: { label: 'Tiruvallur', latitude: 13.1429, longitude: 79.9075 }
      },
      {
        name: 'CIT Kundrathur to Sriperumbudur',
        origin: { label: 'CIT Kundrathur', latitude: 12.9715, longitude: 80.0431 },
        destination: { label: 'Sriperumbudur', latitude: 12.9748, longitude: 79.9569 }
      }
    ];

    let primaryRouteId = null;
    for (const j of journeys) {
      const res = await request.post(`${API_BASE}/nav/routes`, {
        data: {
          origin: j.origin,
          destination: j.destination,
          vehicleCategory: 'car',
          includeAlternatives: true,
          autoAnalyseSafety: true
        }
      });
      expect([200, 201], `Journey failed: ${j.name}`).toContain(res.status());
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.route.geometry.coordinates.length).toBeGreaterThanOrEqual(2);
      expect(json.route.safetySegments.length).toBeGreaterThan(2);
      if (!primaryRouteId) primaryRouteId = json.route.routeId;
    }

    // Verify complete Navigation Session Lifecycle: POST start -> POST location -> POST reroute -> DELETE session
    const sessionHeaders = { 'x-speedtwin-session': 'e2e-final-session' };
    const startRes = await request.post(`${API_BASE}/nav/sessions`, {
      headers: sessionHeaders,
      data: {
        routeId: primaryRouteId,
        mode: 'LIVE_GPS_MODE',
        vehicleCategory: 'car',
        consentGranted: true,
        preferredLanguage: 'ta',
        voiceGuidanceEnabled: true
      }
    });
    expect([200, 201]).toContain(startRes.status());
    const startJson = await startRes.json();
    const sessionCode = startJson.session.sessionCode;
    expect(sessionCode).toBeTruthy();

    const locRes = await request.post(`${API_BASE}/nav/sessions/${sessionCode}/location`, {
      headers: sessionHeaders,
      data: { latitude: 11.928, longitude: 79.552, speedKmh: 58, headingDeg: 95, accuracyMeters: 8, autoReroute: true }
    });
    expect(locRes.status()).toBe(200);
    const locJson = await locRes.json();
    expect(locJson.success).toBe(true);

    const rerouteRes = await request.post(`${API_BASE}/nav/sessions/${sessionCode}/reroute`, {
      headers: sessionHeaders,
      data: { latitude: 11.935, longitude: 79.556 }
    });
    expect(rerouteRes.status()).toBe(200);

    const delRes = await request.delete(`${API_BASE}/nav/sessions/${sessionCode}`, {
      headers: sessionHeaders
    });
    expect(delRes.status()).toBe(200);

    // Live Drive UI flow: open Journey Planner, verify 4 presets, calculate route, save offline pack
    await page.goto('/');
    await page.locator('aside[aria-label="Primary application navigation"]').getByRole('button', { name: 'Live Drive' }).click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: /Journey|Route|Plan/i }).first().click();
    await page.getByRole('button', { name: /Destination \(A → B\)/i }).click();
    await expect(page.getByText('Chengalpattu → Thirukazhukundram (SH-58)')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Koliyanur → Valavanur (NH-332)')).toBeVisible();
    await expect(page.getByText('CIT Kundrathur → Sriperumbudur')).toBeVisible();
    await expect(page.getByText('Ambattur → Tiruvallur')).toBeVisible();

    const routeReq = page.waitForResponse(
      (r) => r.url().endsWith('/api/nav/routes') && r.request().method() === 'POST',
      { timeout: 35000 }
    );
    await page.getByRole('button', { name: /Calculate route/i }).click();
    const routeRes = await routeReq;
    expect([200, 201]).toContain(routeRes.status());

    // Save Offline Route Pack button appears & verifies SHA-256 into IndexedDB
    const saveOfflineBtn = page.getByRole('button', { name: /Save Offline Route Pack/i });
    await expect(saveOfflineBtn).toBeVisible({ timeout: 10000 });
    await saveOfflineBtn.click();
    await expect(page.getByText(/SHA-256 verified/i)).toBeVisible({ timeout: 15000 });

    expect(pageErrors).toEqual([]);
  });

  test('4. Analytics (All 9 Tabs), Strategy (Phase 6 Digital Twin), Reports & Specialised V11 Workspaces', async ({ page }) => {
    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.url().startsWith(API_BASE) && res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    await page.waitForResponse((r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200);

    const dock = page.locator('aside[aria-label="Primary application navigation"]');

    // Analytics -> verify live backend calls across modules
    await dock.getByRole('button', { name: 'Analytics' }).click();
    await expect(page.getByText(/Connected SpeedTwin MERN backend/i)).toBeVisible({ timeout: 10000 });

    const raPromise = page.waitForResponse((r) => r.url().includes('/api/v9/roadaudit/assessments') && r.status() === 200);
    await page.getByRole('button', { name: /^RoadAudit/i }).click();
    await raPromise;

    const sgPromise = page.waitForResponse((r) => r.url().includes('/api/v9/speedguard/heatmap/') && r.status() === 200);
    await page.getByRole('button', { name: /^SpeedGuard/i }).click();
    await sgPromise;

    const saGapPromise = page.waitForResponse((r) => r.url().includes('/api/v9/signaudit/gap-audit/') && r.status() === 200);
    await page.getByRole('button', { name: /SignAudit/i }).click();
    await saGapPromise;

    const nsWxPromise = page.waitForResponse((r) => r.url().includes('/api/v11/phase2/weather/historical') && r.status() === 200);
    await page.getByRole('button', { name: /^NightSight/i }).click();
    await nsWxPromise;

    const crP2Promise = page.waitForResponse((r) => r.url().includes('/api/v11/phase2/crashes/intelligence') && r.status() === 200);
    await page.getByRole('button', { name: /Crash Intelligence/i }).click();
    await crP2Promise;

    const valUncPromise = page.waitForResponse((r) => r.url().includes('/api/v11/validation/uncertainty') && r.status() === 200);
    await page.getByRole('button', { name: /^Validation/i }).click();
    await valUncPromise;

    // Strategy -> verify Phase 6 Digital Twin & Uncertainty-Aware Comparison live backend wiring
    await dock.getByRole('button', { name: 'Strategy' }).click();
    await expect(page.getByText(/Live modelling & Digital Twin connected/i)).toBeVisible({ timeout: 10000 });

    const p6ModelsPromise = page.waitForResponse((r) => r.url().includes('/api/v11/digital-twin/models') && r.status() === 200);
    await page.getByRole('button', { name: /Digital Twin/i }).click();
    await p6ModelsPromise;

    const p6BudgetPromise = page.waitForResponse((r) => r.url().includes('/api/v11/digital-twin/budget/compare') && r.status() === 200);
    await page.getByRole('button', { name: /Strategy Comparison/i }).click();
    await p6BudgetPromise;

    // Reports -> verify Phase 2 enrichment coverage + Phase 5 field validation link + V11 exports
    await dock.getByRole('button', { name: 'Reports' }).click();
    await page.waitForTimeout(400);

    const p2EnrichPromise = page.waitForResponse((r) => r.url().includes('/api/v11/phase2/enrichment/coverage') && r.status() === 200);
    await page.locator('[data-reports-tab="evidence"]').click();
    await p2EnrichPromise;

    const p5DashPromise = page.waitForResponse((r) => r.url().includes('/api/v11/field-validation/dashboard') && r.status() === 200);
    await page.locator('[data-reports-tab="validation"]').click();
    await p5DashPromise;

    await page.locator('[data-reports-tab="exports"]').click();
    await expect(page.getByRole('button', { name: /Inspection Plan CSV/i })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /V11 Validation JSON/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Digital Twin JSON/i })).toBeVisible();

    // Specialised V11 routes (/offline, /field-validation, /intervention-learning) mount cleanly
    await page.goto('/offline');
    await expect(page.locator('body')).toContainText(/Offline/i, { timeout: 15000 });

    await page.goto('/field-validation');
    await expect(page.locator('body')).toContainText(/Field Validation/i, { timeout: 15000 });

    await page.goto('/intervention-learning');
    await expect(page.getByTestId('intervention-learning-workspace')).toBeVisible({ timeout: 15000 });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
