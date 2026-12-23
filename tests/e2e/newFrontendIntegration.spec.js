import { test, expect } from '@playwright/test';

const E2E_API_PORT = process.env.E2E_API_PORT || '5055';
const E2E_UI_PORT = process.env.E2E_UI_PORT || '4175';
const API_BASE = process.env.E2E_API_BASE || `http://127.0.0.1:${E2E_API_PORT}/api`;
const UI_BASE = `http://127.0.0.1:${E2E_UI_PORT}/`;

test.describe('SpeedTwin V10 — Full new-frontend & Backend Integration Verification', () => {
  test.use({ reducedMotion: 'reduce' });

  test('1. Backend health, MongoDB corridors, Overview live render & zero uncaught console/page errors', async ({ page, request }) => {
    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => {
      console.log('BROWSER PAGEERROR:', err.stack || err.message);
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.log('BROWSER CONSOLE ERROR:', msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.url().startsWith(API_BASE) && res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // Verify backend health endpoint
    const healthRes = await request.get(`${API_BASE}/health`);
    expect(healthRes.status()).toBe(200);
    const health = await healthRes.json();
    expect(health.success).toBe(true);
    expect(health.database.connected).toBe(true);
    expect(health.services.registeredEndpointsCount).toBe(194);

    // Wait for real /api/corridors and /map-bundle network responses on page boot
    const corridorsPromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/corridors') && r.status() === 200
    );
    const bundlePromise = page.waitForResponse(
      (r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200
    );

    await page.goto('/');
    const corridorsRes = await corridorsPromise;
    const corridorsJson = await corridorsRes.json();
    expect(corridorsJson.corridors.length).toBeGreaterThanOrEqual(2);

    const bundleRes = await bundlePromise;
    const bundleJson = await bundleRes.json();
    expect(bundleJson.segments.length).toBeGreaterThan(50);

    // Verify SpeedTwin header & navigation appear cleanly
    await expect(page.getByText('SpeedTwin').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Overview' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Live Drive' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Analytics' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Strategy' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reports' })).toBeVisible();

    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-01-overview.png' });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('2. Authentication, RBAC enforcement (viewer blocked 403, provisioned engineer unlocked) & logout', async ({ page, request }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Provision an isolated engineer user via backend dev bootstrap key (never exposed in client code)
    const uniqueSuffix = Date.now();
    const engEmail = `e2e.eng.${uniqueSuffix}@speedtwin.test`;
    const engPass = 'SpeedTwinV10#Test';
    const provRes = await request.post(`${API_BASE}/auth/register`, {
      headers: { 'x-speedtwin-admin-key': 'speedtwin-local-bootstrap-dev' },
      data: {
        name: 'E2E Highway Engineer',
        email: engEmail,
        password: engPass,
        role: 'engineer',
        organisation: 'Tamil Nadu Highways QA'
      }
    });
    expect(provRes.status()).toBe(201);
    const provJson = await provRes.json();
    expect(provJson.user.role).toBe('engineer');

    // Public role escalation attempt MUST be strictly rejected with HTTP 403 Forbidden
    const escRes = await request.post(`${API_BASE}/auth/register`, {
      data: {
        name: 'Public Escalation Attempt',
        email: `e2e.esc.${uniqueSuffix}@speedtwin.test`,
        password: engPass,
        role: 'admin'
      }
    });
    expect(escRes.status()).toBe(403);

    // Normal public registration receives read-only viewer role
    const viewerEmail = `e2e.viewer.${uniqueSuffix}@speedtwin.test`;
    const viewerRes = await request.post(`${API_BASE}/auth/register`, {
      data: {
        name: 'Public Viewer User',
        email: viewerEmail,
        password: engPass
      }
    });
    expect(viewerRes.status()).toBe(201);
    const viewerJson = await viewerRes.json();
    expect(viewerJson.user.role).toBe('viewer');

    // Verify backend enforces 403 when viewer attempts privileged Budget Optimisation
    const corridorsRes = await request.get(`${API_BASE}/corridors`);
    const firstCorridorId = (await corridorsRes.json()).corridors[0]._id;
    const forbiddenBudget = await request.post(`${API_BASE}/budget/optimise`, {
      headers: { Authorization: `Bearer ${viewerJson.token}` },
      data: { corridorId: firstCorridorId, budgetINR: 2500000, persistPlan: false }
    });
    expect(forbiddenBudget.status()).toBe(403);

    // Log in as Engineer through the real new-frontend Profile Menu -> AuthModal UI
    await page.goto('/');
    await page.getByRole('button', { name: 'Reviewer profile' }).click();
    await page.getByRole('button', { name: /Sign In \/ Register/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('API Configured')).toBeVisible();

    await page.locator('input[type="email"]').fill(engEmail);
    await page.locator('input[type="password"]').fill(engPass);
    const loginPromise = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'));
    await page.getByRole('dialog').getByRole('button', { name: 'Sign In via Backend' }).click();
    const loginRes = await loginPromise;
    expect(loginRes.status()).toBe(200);

    // Login auto-closes AuthModal; reopen Reviewer profile popover to verify active session & click Sign Out (/api/auth/logout)
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10000 });
    await page.getByRole('button', { name: 'Reviewer profile' }).click();
    await expect(page.getByText('E2E Highway Engineer')).toBeVisible({ timeout: 10000 });
    const logoutPromise = page.waitForResponse((r) => r.url().endsWith('/api/auth/logout'));
    await page.getByRole('button', { name: /Sign Out/i }).click();
    const logoutRes = await logoutPromise;
    expect(logoutRes.status()).toBe(200);
    await expect(page.getByRole('button', { name: 'Reviewer profile' })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('3. Live Drive Mode: priority rural routes, real POST /api/nav/routes calculation & daytime map', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await page.getByRole('button', { name: 'Live Drive' }).click();
    await page.waitForTimeout(500);

    // Open Journey Planner button
    const routeBtn = page.getByRole('button', { name: /Route|Plan|Journey/i }).first();
    await routeBtn.click();

    // Verify priority rural/highway quick picks exist
    await expect(page.getByText('Chengalpattu → Thirukazhukundram (SH-58)')).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('Koliyanur → Valavanur (NH-332)')).toBeVisible();
    await expect(page.getByText('Ambattur → Tiruvallur')).toBeVisible();

    // Calculate real SH-58 rural route via backend POST /api/nav/routes
    const navRoutePromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/nav/routes') && r.request().method() === 'POST',
      { timeout: 35000 }
    );
    await page.getByRole('button', { name: /Calculate Safety Route|Calculate Route/i }).click();
    const navRouteRes = await navRoutePromise;
    expect([200, 201]).toContain(navRouteRes.status());
    const navJson = await navRouteRes.json();
    expect(navJson.success).toBe(true);
    expect(Number(navJson.route.totalDistanceKm ?? navJson.route.distanceKm ?? 0)).toBeGreaterThan(5);
    expect(navJson.route.safetySegments.length).toBeGreaterThan(10);

    // Start Simulated Demo drive & capture daytime Live Drive screenshot
    const startDemoBtn = page.getByRole('button', { name: /Simulated Demo|Start Demo/i }).first();
    if (await startDemoBtn.isVisible()) {
      await startDemoBtn.click();
    }
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-02-live-drive.png' });

    expect(pageErrors).toEqual([]);
  });

  test('4. Analytics: all 5 PS1 innovations wired to real MongoDB ObjectId backend APIs', async ({ page, request }) => {
    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => {
      console.log('BROWSER PAGEERROR:', err.stack || err.message);
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.log('BROWSER CONSOLE ERROR:', msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.url().startsWith(API_BASE) && res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto('/');
    // Ensure corridors & live mapBundle finish loading so real ObjectIds are active
    await page.waitForResponse((r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200);
    await page.getByRole('button', { name: 'Analytics' }).click();
    await expect(page.getByText(/Live Backend|Connected API/i).first()).toBeVisible({ timeout: 10000 });

    // 4a. Speed Intelligence -> real /api/v10/speed/explain/:objectId
    const explainPromise = page.waitForResponse(
      (r) => /\/api\/v10\/speed\/explain\/[0-9a-f]{24}/.test(r.url()) && r.status() === 200
    );
    await page.getByRole('button', { name: /Speed Intelligence/i }).click();
    await explainPromise;

    // 4b. RoadAudit -> real GET /api/v9/roadaudit/assessments
    const raPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v9/roadaudit/assessments') && r.status() === 200
    );
    await page.getByRole('button', { name: /^RoadAudit/i }).click();
    await raPromise;
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-03-analytics-roadaudit.png' });

    // 4c. SpeedGuard -> real checkpoints + k>=3 heatmap
    const sgPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v9/speedguard/heatmap/') && r.status() === 200
    );
    await page.getByRole('button', { name: /^SpeedGuard/i }).click();
    await sgPromise;

    // 4d. SignAudit AI -> real inventory & validation
    const saPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v9/signaudit/inventory') && r.status() === 200
    );
    await page.getByRole('button', { name: /SignAudit/i }).click();
    await saPromise;

    // 4e. NightSight -> real NOAA solar + Open-Meteo weather + day-night SSD comparison
    const nsPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v9/nightsight/context') && r.status() === 200
    );
    await page.getByRole('button', { name: /^NightSight/i }).click();
    await nsPromise;
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-04-analytics-nightsight.png' });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('5. Strategy (Budget Optimiser + Self-Learning Digital Twin) & Reports (Scientific Validation + Server CSV Export)', async ({ page, request }) => {
    const pageErrors = [];
    const serverErrors = [];
    page.on('pageerror', (err) => {
      console.log('BROWSER PAGEERROR:', err.stack || err.message);
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.log('BROWSER CONSOLE ERROR:', msg.text());
      }
    });
    page.on('response', (res) => {
      if (res.url().startsWith(API_BASE) && res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // Provision & sign in as engineer so privileged Budget Optimise succeeds
    const engEmail = `e2e.strat.${Date.now()}@speedtwin.test`;
    const engPass = 'SpeedTwinV10#Test';
    await request.post(`${API_BASE}/auth/register`, {
      headers: { 'x-speedtwin-admin-key': 'speedtwin-local-bootstrap-dev' },
      data: { name: 'E2E Strategy Reviewer', email: engEmail, password: engPass, role: 'authority_reviewer' }
    });

    await page.goto('/');
    await page.waitForResponse((r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200);

    // Sign in via Profile Menu -> AuthModal
    await page.getByRole('button', { name: 'Reviewer profile' }).click();
    await page.getByRole('button', { name: /Sign In \/ Register/i }).click();
    await page.locator('input[type="email"]').fill(engEmail);
    await page.locator('input[type="password"]').fill(engPass);
    const stratLoginPromise = page.waitForResponse((r) => r.url().endsWith('/api/auth/login') && r.status() === 200);
    await page.getByRole('dialog').getByRole('button', { name: 'Sign In via Backend' }).click();
    await stratLoginPromise;
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10000 });

    // Open Strategy Workspace (verifies ZERO ReferenceError & real MongoDB IDs!)
    await page.getByRole('button', { name: 'Strategy' }).click();
    await expect(page.getByText(/Live Backend|Connected API/i).first()).toBeVisible({ timeout: 10000 });

    // Open Budget Optimiser & trigger real POST /api/budget/optimise
    await page.getByRole('button', { name: /Budget Optimiser/i }).click();
    const optBtn = page.getByRole('button', { name: 'Run Optimisation' });
    await expect(optBtn).toBeVisible({ timeout: 10000 });
    const optPromise = page.waitForResponse(
      (r) => r.url().endsWith('/api/budget/optimise') && r.request().method() === 'POST'
    );
    await optBtn.click();
    const optRes = await optPromise;
    expect(optRes.status()).toBe(200);
    const optJson = await optRes.json();
    expect(optJson.success).toBe(true);
    expect(optJson.totalCostINR).toBeLessThanOrEqual(2500000);

    // Open Self-Learning Digital Twin & verify live endpoints
    const twinKbPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v10/self-learning/knowledge-base') && r.status() === 200
    );
    const auditPromise = page.waitForResponse(
      (r) => r.url().includes('/api/audit') && r.status() === 200
    );
    await page.getByRole('button', { name: /Digital Twin|Self-Learning/i }).click();
    await Promise.all([twinKbPromise, auditPromise]);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-05-strategy-digital-twin.png' });

    // Open Reports -> Scientific Validation -> live /api/v10/validation/comprehensive
    await page.getByRole('button', { name: 'Reports' }).click();
    const valPromise = page.waitForResponse(
      (r) => r.url().includes('/api/v10/validation/comprehensive') && r.status() === 200
    );
    await page.getByRole('button', { name: /Scientific Validation/i }).click();
    const valRes = await valPromise;
    const valJson = await valRes.json();
    expect(valJson.success).toBe(true);
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'docs/screenshots/new-frontend-06-reports-validation.png' });

    // Open Data Exports -> test real server-generated CSV archive (/api/corridors/:id/export/csv)
    await page.getByRole('button', { name: /Data Exports/i }).click();
    const csvPromise = page.waitForResponse(
      (r) => /\/api\/corridors\/[0-9a-f]{24}\/export\/csv/.test(r.url()) && r.status() === 200
    );
    await page.getByRole('button', { name: /Request Archive CSV/i }).click();
    const csvRes = await csvPromise;
    expect(csvRes.headers()['content-type']).toContain('text/csv');

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('6. Mobile responsive layout (390x844) & failed-request error handling (no silent mock fallback)', async ({ browser }) => {
    // 6a. Mobile viewport check on Overview & Live Drive
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce'
    });
    const mobilePage = await mobileCtx.newPage();
    const mobileErrors = [];
    mobilePage.on('pageerror', (err) => mobileErrors.push(err.message));

    await mobilePage.goto(UI_BASE);
    await mobilePage.waitForTimeout(1000);
    const overflowX = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflowX).toBeLessThanOrEqual(4);
    await mobilePage.screenshot({ path: 'docs/screenshots/new-frontend-07-mobile-overview.png' });
    expect(mobileErrors).toEqual([]);
    await mobileCtx.close();

    // 6b. Failed backend API request must NOT silently substitute mock corridors
    const failCtx = await browser.newContext({ reducedMotion: 'reduce' });
    const failPage = await failCtx.newPage();
    await failPage.route('**/api/corridors', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: 'Simulated 503 backend outage' })
      })
    );
    await failPage.goto(UI_BASE);
    await expect(failPage.getByText(/Simulated 503 backend outage|Failed to load corridors/i)).toBeVisible({
      timeout: 12000
    });
    await failCtx.close();
  });
});
