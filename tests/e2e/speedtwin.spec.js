import { test, expect } from '@playwright/test';

test.describe('SpeedTwin v9 End-to-End Rural Authority, 5 PS1 Modules, Live Drive & Urban Scalability Suite', () => {
  test('Mode A: Rural Command Centre, 5-Tab Unified Inspector, Night Layer, Verification, Budget, Crashes & Validation', async ({
    page
  }) => {
    test.setTimeout(150000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(page.getByRole('link', { name: /SpeedTwin v9/i })).toBeVisible();
    await expect(page.getByText(/VILLUPURAM RURAL ROAD SAFETY COMMAND CENTRE/i)).toBeVisible({ timeout: 25000 });
    const firstSegBtn = page.locator('button', { hasText: /NH332K-S|SH58CH-S/ }).first();
    await expect(firstSegBtn).toBeVisible({ timeout: 25000 });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: 'docs/screenshots/v9-01-rural-command-centre.png' });

    // Open Unified 5-Tab Segment Inspector
    await firstSegBtn.click();
    await expect(page.getByText(/Selective Decision Rationale/i)).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'docs/screenshots/v9-02-unified-segment-inspector.png' });
    await page.getByLabel('Close Segment Inspector').click();

    // Switch Primary GIS Layer to 5. Night Visibility
    await page.getByRole('button', { name: /5\. Night Visibility/i }).click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'docs/screenshots/v9-03-command-centre-night-layer.png' });

    // Intelligent Field Verification Queue & Live Recalculation
    await page.getByRole('link', { name: 'Verification Queue' }).click();
    await expect(page.getByRole('heading', { name: /Intelligent Verification Queue/i })).toBeVisible();
    const verifyBtn = page.getByRole('button', { name: /Verify & Recalculate/i }).first();
    await expect(verifyBtn).toBeVisible({ timeout: 10000 });
    await verifyBtn.click();
    await page.getByRole('button', { name: /Confirm & Recalculate/i }).click();
    await expect(page.getByText(/Live Recalculation Complete/i)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'docs/screenshots/v9-13-verification-queue.png' });

    // Scenarios & 5-Category MCKP Budget Optimiser
    await page.getByRole('link', { name: 'Scenarios & Budget' }).click();
    await page.getByRole('button', { name: /Run & Save What-If Scenario/i }).click();
    await expect(page.getByText(/HYPOTHETICAL SCENARIO SIMULATION/i).first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: /Corridor Budget Optimiser/i }).click();
    await page.getByRole('button', { name: /Optimise Allocation/i }).click();
    await expect(page.getByText(/MCKP Optimal vs 3 Baseline Strategies/i)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'docs/screenshots/v9-14-mckp-budget-optimiser.png' });

    // Datasets & Authorised Historical Crash Alignment
    await page.getByRole('link', { name: 'Datasets & Crashes' }).click();
    await expect(page.getByRole('heading', { name: /Authorised Historical Crash Records/i })).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'docs/screenshots/v9-15-datasets-crash-import.png' });

    // Scientific Validation Suite (including Five-Module PS1 Verification Matrix)
    await page.getByRole('link', { name: 'Scientific Validation' }).click();
    await page.getByRole('button', { name: /Run Scientific Evaluation/i }).click();
    await expect(page.getByText(/SpeedTwin v8 Live Road Intelligence Validation/i)).toBeVisible({ timeout: 45000 });
    await expect(page.getByText(/Five-Module PS1 Rural/i)).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: 'docs/screenshots/v9-16-scientific-validation.png', fullPage: true });
  });

  test('PS1 Modules 1-5: Speed Intelligence, RoadAudit, SpeedGuard, SignAudit AI & NightSight interactive verification', async ({
    page
  }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByText(/Ranked Road Segments/i)).toBeVisible({ timeout: 25000 });

    // Module 1: Speed Intelligence
    await page.getByRole('link', { name: '1. Speed Intelligence' }).click();
    await expect(page.getByText(/Speed Intelligence/i).first()).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: 'docs/screenshots/v9-04-speed-intelligence.png' });

    // Module 2: RoadAudit + Before/After Design Simulator
    await page.getByRole('link', { name: '2. RoadAudit' }).click();
    await expect(page.getByText(/Before-and-After Rural Road Design Simulator/i)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'docs/screenshots/v9-05-roadaudit-geometry.png' });

    await page.getByRole('button', { name: /Compare Existing vs Proposed Road/i }).click();
    await expect(page.getByText(/Safety Priority Score/i)).toBeVisible({ timeout: 15000 });
    await page.locator('text=Before-and-After Rural Road Design Simulator').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'docs/screenshots/v9-06-roadaudit-design-simulator.png' });

    // Module 3: SpeedGuard + Patrol Optimiser + IndexedDB Offline Pack
    await page.getByRole('link', { name: '3. SpeedGuard' }).click();
    await expect(page.getByText(/Offline Rural Safety Mode/i)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: 'docs/screenshots/v9-07-speedguard-checkpoints.png' });

    await page.getByRole('button', { name: /Optimise Patrol Beats/i }).click();
    await page.getByRole('button', { name: /Download Active Corridor Offline Pack/i }).click();
    await expect(page.getByText(/Team-1/i)).toBeVisible({ timeout: 15000 });
    await page.locator('text=Offline Rural Safety Mode').scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/screenshots/v9-08-speedguard-patrol-optimiser.png' });

    // Module 4: SignAudit AI + Isolated Sample Sign OCR Benchmark
    await page.getByRole('link', { name: '4. SignAudit AI' }).click();
    await expect(page.getByText(/SignAudit AI — Rural Signage Inspection/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Insufficient Survey Coverage/i).first()).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: 'docs/screenshots/v9-09-signaudit-gap-map.png' });

    await page.getByRole('button', { name: /Test “40” Speed Sign OCR/i }).click();
    const demoBadge = page.getByText(/ISOLATED_SAMPLE_DEMO/i);
    await expect(demoBadge).toBeVisible({ timeout: 35000 });
    await demoBadge.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'docs/screenshots/v9-10-signaudit-cv-inference.png' });

    // Module 5: NightSight + Stopping Sight Distance (SSD) Physics Calculator
    await page.getByRole('link', { name: '5. NightSight' }).click();
    await expect(page.getByText(/NOAA Solar Declination Calculator/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Total Stopping SSD/i)).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'docs/screenshots/v9-11-nightsight-solar-weather.png' });

    await page.locator('text=Interactive Stopping Sight Distance (SSD) Engineering Calculator').scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/screenshots/v9-12-nightsight-ssd-calculator.png' });
  });

  test('Mode B (Live Drive Mode): Mocked GPS telemetry simulation, SpeedGuard proactive strip, permission denial & mobile layout', async ({
    browser
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      geolocation: { latitude: 11.9272, longitude: 79.546 },
      permissions: ['geolocation']
    });
    const page = await context.newPage();

    await page.goto('/drive');
    await expect(page.getByText(/1\. CURRENT VEHICLE SPEED/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/2\. RECORDED POSTED LIMIT/i)).toBeVisible();
    await expect(page.getByText(/3\. SAFE-SPEED BENCHMARK/i)).toBeVisible();
    await expect(page.getByText(/SpeedGuard:/i)).toBeVisible();

    // Check no horizontal overflow on 390px mobile viewport
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);

    // Start Synthetic Replay backup & verify persistent banner
    await page.getByRole('button', { name: /Synthetic Replay/i }).click();
    await expect(page.getByText(/SYNTHETIC REPLAY MODE/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/SYNTHETIC_DEMO/i).first()).toBeVisible({ timeout: 10000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'docs/screenshots/v9-17-live-drive-mobile.png', fullPage: true });

    // Navigate to Dynamic Road Explorer and scan NH-332
    await page.getByRole('link', { name: /Road Explorer/i }).click();
    await expect(page.getByRole('heading', { name: /Dynamic Road Explorer/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Scan Area/i }).click();
    await expect(page.getByText(/Safe-Speed Benchmark/i)).toBeVisible({ timeout: 15000 });

    await context.close();

    // Verify GPS permission denial handling in a denied-permission context
    const deniedCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const deniedPage = await deniedCtx.newPage();
    await deniedPage.addInitScript(() => {
      navigator.geolocation.watchPosition = (_ok, err) => {
        err({ code: 1, message: 'User denied Geolocation' });
      };
    });
    await deniedPage.goto('/drive');
    await deniedPage.getByRole('button', { name: /Start Live GPS/i }).click();
    await expect(deniedPage.getByText(/GPS: PERMISSION_DENIED/i)).toBeVisible({ timeout: 10000 });
    await deniedCtx.close();
  });

  test('Mode C (Urban Scalability Demo — Chennai): Real OSM roads, traffic signals, 8 demo hubs, incident crowdsource & screenshot', async ({
    page
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/chennai');

    await expect(page.getByRole('heading', { name: /Chennai City Real-Time Road/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Anna Salai/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Porur/i })).toBeVisible();

    // Wait for genuine Anna Salai OSM data & metrics to populate (1073 roads)
    await expect(page.getByText('1073')).toBeVisible({ timeout: 35000 });
    await page.waitForTimeout(2200);

    // Capture authentic screenshot of Chennai Urban Scalability Demo on Anna Salai
    await page.screenshot({ path: 'docs/screenshots/09-chennai-city-pilot.png', fullPage: false });

    // Verify incident filters & crowdsourced report submission alongside Guindy hub switch
    await page.getByRole('button', { name: /Guindy/i }).click();
    await expect(page.getByText('393')).toBeVisible({ timeout: 35000 });
    await page.getByRole('button', { name: /Incidents/i }).click();
    await page.getByRole('button', { name: /^Closures/i }).click();
    await page.getByRole('button', { name: /^All/i }).click();
    await page.getByPlaceholder(/Short hazard description/i).fill('Metro pillar lane drop near Guindy');
    await page.getByRole('button', { name: /Submit Unverified Hazard Report/i }).click();
    await expect(page.getByText(/UNVERIFIED_USER_REPORT/i).first()).toBeVisible({ timeout: 10000 });
  });

  test('V10 Phase 1: Clean Light Theme, 6 Genuine Rural Pilot Examples, Field Collection Workspace, Explainability & V10 Speed Validation', async ({
    page
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByText(/VILLUPURAM RURAL ROAD SAFETY COMMAND CENTRE/i)).toBeVisible({ timeout: 25000 });
    const firstSegBtn = page.locator('button', { hasText: /NH332K-S|SH58CH-S/ }).first();
    await expect(firstSegBtn).toBeVisible({ timeout: 25000 });
    await page.waitForTimeout(1800);
    await page.screenshot({ path: 'docs/screenshots/v10-01-light-command-centre.png' });

    // Open Unified Drawer & verify "Why this recommendation?" explainability
    await firstSegBtn.click();
    await expect(page.getByText(/Why this recommendation\?/i)).toBeVisible({ timeout: 20000 });
    await page.getByLabel('Close Segment Inspector').click();

    // Visit Speed Intelligence -> Zones & EN/TA Transitions -> 6 Rural Pilot Examples -> Field Collection Workspace
    await page.getByRole('link', { name: '1. Speed Intelligence' }).click();
    await expect(page.getByText(/Highway-to-Village & Road Characteristic Transitions/i)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'docs/screenshots/v10-02-speed-zones-transitions-enta.png' });

    await page.getByRole('button', { name: /6 Genuine Rural Pilot Examples/i }).click();
    await expect(page.getByText(/Six Separated Speed Categories & Provenance Metadata/i)).toBeVisible({ timeout: 20000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'docs/screenshots/v10-03-six-rural-pilot-examples.png' });

    await page.getByRole('button', { name: /Field Data Collection Workspace/i }).click();
    await expect(page.getByText(/Consented Field Speed Observation Session/i)).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/screenshots/v10-04-field-collection-workspace.png' });

    // Visit Scientific Validation -> V10 Leakage-Free Speed Validation panel
    await page.getByRole('link', { name: 'Scientific Validation' }).click();
    await page.getByRole('button', { name: /Run Scientific Evaluation/i }).click();
    await expect(page.getByText(/Leakage-Free Operating Speed Validation/i)).toBeVisible({ timeout: 45000 });
    await page.locator('text=Leakage-Free Operating Speed Validation').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'docs/screenshots/v10-05-v10-speed-validation.png' });

    // Visit Live Drive Mode -> verify explicit Mode Badge & EN/Tamil switcher
    await page.goto('/drive');
    await expect(page.getByText(/LIVE GPS MODE/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /EN \+ தமிழ்/i })).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'docs/screenshots/v10-06-live-drive-bilingual-light.png' });
  });
});
