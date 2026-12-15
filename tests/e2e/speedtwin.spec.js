import { test, expect } from '@playwright/test';

test.describe('SpeedTwin v7 End-to-End Dashboard Workflow', () => {
  test('loads corridor dashboard, opens segment inspector, confirms verification, simulates scenario & budget, and runs validation', async ({
    page
  }) => {
    await page.goto('/');

    // Wait for corridor selector and KPI cards to populate
    await expect(page.getByRole('link', { name: /SpeedTwin v7/i })).toBeVisible();
    await expect(page.getByText(/Ranked Road Segments/i)).toBeVisible({ timeout: 20000 });

    // Click first ranked segment to open Segment Inspector Drawer
    const firstSegBtn = page.locator('button', { hasText: /NH332K-S|SH58CH-S/ }).first();
    await expect(firstSegBtn).toBeVisible({ timeout: 15000 });
    await firstSegBtn.click();
    await expect(page.getByText(/Selective Decision Rationale/i)).toBeVisible({ timeout: 10000 });
    await page.getByLabel('Close Segment Inspector').click();

    // Navigate to Verification Queue and confirm a pending task
    await page.getByRole('link', { name: 'Verification Queue' }).click();
    await expect(page.getByRole('heading', { name: /Intelligent Verification Queue/i })).toBeVisible();
    const verifyBtn = page.getByRole('button', { name: /Verify & Recalculate/i }).first();
    await expect(verifyBtn).toBeVisible({ timeout: 10000 });
    await verifyBtn.click();
    await page.getByRole('button', { name: /Confirm & Recalculate/i }).click();
    await expect(page.getByText(/Live Recalculation Complete/i)).toBeVisible({ timeout: 15000 });

    // Navigate to Scenarios & Budget
    await page.getByRole('link', { name: 'Scenarios & Budget' }).click();
    await page.getByRole('button', { name: /Run & Save What-If Scenario/i }).click();
    await expect(page.getByText(/HYPOTHETICAL SCENARIO SIMULATION/i).first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: /Corridor Budget Optimiser/i }).click();
    await page.getByRole('button', { name: /Optimise Allocation/i }).click();
    await expect(page.getByText(/MCKP Optimal vs 3 Baseline Strategies/i)).toBeVisible({ timeout: 15000 });

    // Navigate to Scientific Validation
    await page.getByRole('link', { name: 'Scientific Validation' }).click();
    await page.getByRole('button', { name: /Run Scientific Evaluation/i }).click();
    await expect(page.getByText(/Six-Component Architectural Ablation Study/i)).toBeVisible({ timeout: 25000 });

    // Navigate to Reports & Audit and Datasets & Settings
    await page.getByRole('link', { name: 'Reports & Audit' }).click();
    await expect(page.getByRole('link', { name: /PDF Engineering Report/i })).toBeVisible();

    await page.getByRole('link', { name: 'Datasets & Ingestion' }).click();
    await expect(page.getByRole('heading', { name: /Dataset Availability Gate/i })).toBeVisible();

    await page.getByRole('link', { name: 'Settings & Rules' }).click();
    await expect(page.getByRole('heading', { name: /Explicit Assumptions Registry/i })).toBeVisible();
  });
});
