import { test, expect } from '@playwright/test';

/**
 * SpeedTwin V10 — Visual, Computed-CSS & Responsive Layout Regression Suite
 *
 * Detects:
 * 1. Uncompiled Tailwind v4 directives (@tailwind utilities / @theme default) in DOM styles
 * 2. Missing Tailwind utility styles (broken flex/height/spacing on header & controls)
 * 3. Duplicate visible navigation bars (desktop + tablet + mobile rendering simultaneously)
 * 4. Overlapping navigation items or horizontal viewport overflow
 * 5. Collapsed or missing MapLibre map containers
 * 6. Visual rendering across all 6 workspaces and 3 required viewports (1920x1080, 1366x768, 390x844)
 */

async function assertCssAndLayoutHealthy(page, { expectMode }) {
  const audit = await page.evaluate((mode) => {
    // 1. Check all <style> tags for uncompiled Tailwind v4 directives
    const styleTexts = Array.from(document.querySelectorAll('style')).map((s) => s.textContent || '');
    const combinedStyles = styleTexts.join('\n');
    const hasRawTailwindUtilities = combinedStyles.includes('@tailwind utilities');
    const hasRawThemeDefault = combinedStyles.includes('@theme default');
    const totalStyleBytes = combinedStyles.length;

    // 2. Check header computed layout
    const header = document.querySelector('header[data-speedtwin-nav-header="true"]');
    const headerStyle = header ? getComputedStyle(header) : null;
    const headerRect = header ? header.getBoundingClientRect() : null;

    // 3. Check visibility of all 3 responsive nav bars (must NEVER show more than 1 simultaneously!)
    const navs = ['Primary navigation', 'Compact navigation', 'Mobile navigation'].map((label) => {
      const el = document.querySelector(`nav[aria-label="${label}"]`);
      if (!el) return { label, exists: false, visible: false, display: 'missing', width: 0, height: 0 };
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      return { label, exists: true, visible, display: cs.display, top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
    });

    const visibleNavs = navs.filter((n) => n.visible);

    // 4. Check button overlap inside the active visible nav bar
    let navOverlapCount = 0;
    if (visibleNavs.length === 1) {
      const activeNavEl = document.querySelector(`nav[aria-label="${visibleNavs[0].label}"]`);
      const btns = Array.from(activeNavEl.querySelectorAll('button')).map((b) => b.getBoundingClientRect());
      for (let i = 0; i < btns.length; i++) {
        for (let j = i + 1; j < btns.length; j++) {
          const a = btns[i];
          const b = btns[j];
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 2 && overlapY > 2) navOverlapCount++;
        }
      }
    }

    // 5. Check horizontal overflow
    const overflowX = document.documentElement.scrollWidth - document.documentElement.clientWidth;

    // 6. Check body midnight-teal background
    const bodyBg = getComputedStyle(document.body).backgroundColor;

    // 7. Check MapLibre canvas dimensions (when present)
    const canvases = Array.from(document.querySelectorAll('canvas.maplibregl-canvas')).map((c) => {
      const r = c.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height) };
    });

    return {
      mode,
      hasRawTailwindUtilities,
      hasRawThemeDefault,
      totalStyleBytes,
      headerDisplay: headerStyle?.display || null,
      headerHeight: headerRect ? Math.round(headerRect.height) : 0,
      headerWidth: headerRect ? Math.round(headerRect.width) : 0,
      navs,
      visibleNavCount: visibleNavs.length,
      visibleNavLabels: visibleNavs.map((n) => n.label),
      navOverlapCount,
      overflowX,
      bodyBg,
      canvases
    };
  }, expectMode);

  // Hard assertions against CSS compilation failure
  expect(audit.hasRawTailwindUtilities, 'Raw @tailwind utilities found — @tailwindcss/vite did not compile CSS!').toBe(false);
  expect(audit.hasRawThemeDefault, 'Raw @theme default found — @tailwindcss/vite did not compile CSS!').toBe(false);
  expect(audit.totalStyleBytes, 'Compiled CSS payload too small — Tailwind utilities missing').toBeGreaterThan(50000);

  // Hard assertions on header styling & computed Tailwind classes
  expect(audit.headerDisplay).toBe('flex');
  expect(audit.headerHeight).toBeGreaterThanOrEqual(48);
  expect(audit.headerHeight).toBeLessThanOrEqual(72);
  expect(audit.bodyBg).toBe('rgb(3, 27, 35)'); // #031B23 midnight-teal

  // Hard assertions against duplicate visible navigation bars & overlapping items
  expect(audit.visibleNavCount, `Expected exactly 1 visible nav bar, saw: ${JSON.stringify(audit.navs)}`).toBe(1);
  if (expectMode === 'desktop') {
    expect(audit.visibleNavLabels).toEqual(['Primary navigation']);
  } else if (expectMode === 'mobile') {
    expect(audit.visibleNavLabels).toEqual(['Mobile navigation']);
    const mobileNav = audit.navs.find((n) => n.label === 'Mobile navigation');
    expect(mobileNav.top, 'Mobile bottom navigation is trapped at top overlapping header!').toBeGreaterThan(600);
  }
  expect(audit.navOverlapCount, 'Navigation buttons are overlapping').toBe(0);
  expect(audit.overflowX, 'Horizontal page overflow detected').toBeLessThanOrEqual(4);

  return audit;
}

test.describe('SpeedTwin V10 — Visual, Computed-CSS & Responsive Layout Verification (localhost:3000)', () => {
  test.use({ reducedMotion: 'reduce' });

  test('1. Desktop 1920x1080: Overview, Explore, Live Drive, Analytics, Strategy & Reports CSS/layout verification', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1920, height: 1080 });
    const bundlePromise = page.waitForResponse(
      (r) => /\/api\/corridors\/[0-9a-f]{24}\/map-bundle/.test(r.url()) && r.status() === 200
    );
    await page.goto('/');
    await bundlePromise;
    await page.waitForSelector('canvas.maplibregl-canvas', { timeout: 15000 });
    await page.waitForTimeout(900);

    // Overview check
    const overviewAudit = await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    expect(overviewAudit.canvases.length).toBeGreaterThanOrEqual(1);
    expect(overviewAudit.canvases[0].width, 'Overview map width collapsed').toBeGreaterThan(800);
    expect(overviewAudit.canvases[0].height, 'Overview map height collapsed').toBeGreaterThan(500);
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-overview.png' });

    // Explore workspace
    await page.getByRole('button', { name: 'Explore' }).click();
    await page.waitForTimeout(1000);
    await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-explore.png' });

    // Live Drive workspace (permanent daytime map)
    await page.getByRole('button', { name: 'Live Drive' }).click();
    await page.waitForTimeout(1000);
    const liveAudit = await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    const maxCanvasW = Math.max(...liveAudit.canvases.map((c) => c.width));
    const maxCanvasH = Math.max(...liveAudit.canvases.map((c) => c.height));
    expect(maxCanvasW, 'Live Drive map width collapsed').toBeGreaterThan(800);
    expect(maxCanvasH, 'Live Drive map height collapsed').toBeGreaterThan(500);
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-live-drive.png' });

    // Analytics workspace
    await page.getByRole('button', { name: 'Analytics' }).click();
    await page.waitForTimeout(800);
    await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-analytics.png' });

    // Strategy workspace
    await page.getByRole('button', { name: 'Strategy' }).click();
    await page.waitForTimeout(800);
    await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-strategy.png' });

    // Reports workspace
    await page.getByRole('button', { name: 'Reports' }).click();
    await page.waitForTimeout(800);
    await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1920-reports.png' });

    expect(pageErrors).toEqual([]);
  });

  test('2. Laptop 1366x768: Overview CSS, single desktop nav & non-collapsed map', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await page.waitForSelector('canvas.maplibregl-canvas', { timeout: 15000 });
    await page.waitForTimeout(900);

    const audit = await assertCssAndLayoutHealthy(page, { expectMode: 'desktop' });
    expect(audit.canvases[0].width).toBeGreaterThan(600);
    expect(audit.canvases[0].height).toBeGreaterThan(350);
    await page.screenshot({ path: 'docs/screenshots/visual-verify-1366-overview.png' });
    expect(pageErrors).toEqual([]);
  });

  test('3. Mobile 390x844: single mobile bottom nav, Overview & Live Drive responsive layout', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.waitForSelector('canvas.maplibregl-canvas', { timeout: 15000 });
    await page.waitForTimeout(900);

    const mobileOverviewAudit = await assertCssAndLayoutHealthy(page, { expectMode: 'mobile' });
    expect(mobileOverviewAudit.canvases[0].width).toBeGreaterThan(300);
    expect(mobileOverviewAudit.canvases[0].height).toBeGreaterThan(250);
    await page.screenshot({ path: 'docs/screenshots/visual-verify-390-overview.png' });

    // Tap Live Drive on mobile bottom navigation
    await page.locator('nav[aria-label="Mobile navigation"]').getByRole('button', { name: 'Live Drive' }).click();
    await page.waitForTimeout(1000);
    await assertCssAndLayoutHealthy(page, { expectMode: 'mobile' });
    await page.screenshot({ path: 'docs/screenshots/visual-verify-390-live-drive.png' });
    expect(pageErrors).toEqual([]);
  });
});
