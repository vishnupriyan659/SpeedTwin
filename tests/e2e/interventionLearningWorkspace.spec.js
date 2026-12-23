import { test, expect } from '@playwright/test';

const API_PORT = process.env.IL_TEST_API_PORT || '5059';
const PREVIEW_PORT = process.env.IL_TEST_UI_PORT || '4179';
const API_BASE = `http://127.0.0.1:${API_PORT}`;

test.describe('SpeedTwin V11 Phase 6 — Isolated Self-Learning Digital Twin Workspace E2E', () => {
  test('Executes full closed-loop proposal, blocks self-approval, freezes SHA-256 baseline, evaluates DiD, runs 3-scenario demo, compares 5-strategy budget, and exports anonymised report', async ({
    page,
    context
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 850 });

    // Bridge API requests from preview (4179) or baked localhost:5000 to isolated test backend (5059)
    await context.route('**/api/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.port === PREVIEW_PORT || url.port === '5000') {
        const target = `${API_BASE}${url.pathname}${url.search}`;
        const resp = await route.fetch({ url: target });
        await route.fulfill({ response: resp });
        return;
      }
      await route.continue();
    });

    // 1. Open /intervention-learning and verify corridor recommendations load cleanly
    await page.goto('/intervention-learning', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('intervention-learning-workspace')).toBeVisible();
    await expect(page.getByTestId('il-honesty-summary')).toContainText('speedtwin-v11.6.0-baseline');
    await expect(page.getByTestId('il-recommendations-table')).toContainText(
      'No independently verified local effectiveness evidence is currently available'
    );

    // 2. Create an intervention proposal as Engineer A
    await page.getByTestId('il-create-proposal-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('INTERVENTION_RECOMMENDED');

    // 3. Submit for engineering review and verify self-approval by Engineer A is BLOCKED!
    await page.getByTestId('il-step-review-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('UNDER_ENGINEERING_REVIEW');
    await page.getByTestId('il-step-approve-btn').click();
    await expect(page.getByTestId('il-error-banner')).toContainText('SELF_APPROVAL_PROHIBITED');

    // 4. Switch to Independent Reviewer B -> Approve -> Freeze SHA-256 Baseline -> Implement -> Verify -> Evaluate DiD!
    await page.getByTestId('il-actor-select').selectOption('rev_auditor');
    await page.getByTestId('il-step-approve-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('APPROVED');

    await page.getByTestId('il-freeze-baseline-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('BASELINE_FROZEN');
    await expect(page.getByTestId('il-baseline-summary')).toContainText('SHA-256:');

    await page.getByTestId('il-step-inprogress-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('IMPLEMENTATION_IN_PROGRESS');
    await page.getByTestId('il-step-implemented-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('IMPLEMENTED');
    await page.getByTestId('il-step-verify-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('IMPLEMENTATION_VERIFIED');

    await page.getByTestId('il-evaluate-btn').click();
    await expect(page.getByTestId('il-case-status')).toHaveText('EFFECTIVENESS_EVALUATED');
    await expect(page.getByTestId('il-evaluation-card')).toContainText('METHOD_C_DIFFERENCE_IN_DIFFERENCES');
    await expect(page.getByTestId('il-evaluation-card')).toContainText('ELIGIBLE_FOR_SHADOW_LEARNING');

    // 5. Switch to Tab 2: 3-Scenario Hackathon Demo and verify permanent warning banner
    await page.getByTestId('il-tab-DEMO').click();
    await expect(page.getByTestId('il-demo-banner')).toContainText(
      'SIMULATED RESEARCH DEMONSTRATION — NOT REAL-WORLD INTERVENTION EVIDENCE'
    );
    await expect(page.getByText('Scenario A — Apparent Beneficial Outcome (Village Gateway)')).toBeVisible();

    // 6. Switch to Tab 3: 5-Strategy Budget & What-If Simulator
    await page.getByTestId('il-tab-BUDGET_LIBRARY').click();
    await expect(page.getByTestId('il-budget-results')).toContainText('4_EVIDENCE_INFORMED_OPTIMISATION');
    await expect(page.getByTestId('il-budget-results')).toContainText('5_CONSERVATIVE_UNCERTAINTY_AWARE_OPTIMISATION');
    await page.getByTestId('il-whatif-btn').click();
    await expect(page.getByTestId('il-whatif-result')).toContainText('HYPOTHETICAL_SCENARIO');

    // 7. Switch to Tab 5: Run 12 Scientific Experiments & Export Anonymised JSON
    await page.getByTestId('il-tab-EXPERIMENTS').click();
    await page.getByTestId('il-run-experiments-btn').click();
    await expect(page.getByTestId('il-experiments-results')).toContainText('C_didMonteCarloUnbiasednessAndCoverage');
    await page.getByTestId('il-export-json-btn').click();
    await expect(page.getByTestId('il-success-banner')).toContainText('Exported anonymised Phase 6 scientific report');

    expect(pageErrors).toEqual([]);
  });
});
