import { test, expect, type Page } from '@playwright/test';

const DEMO_PASS = 'DemoPass123!';
const EMPLOYEE_EMAIL = 'kasun.emp@chronosync.demo';
const MANAGER_EMAIL = 'nadia.manager@chronosync.demo';

async function loginThroughUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('ChronoSync Date Range Selection & Validation', () => {
  test('DATE-01: Employee attendance & reports enforce min To date, clear invalid To on From change, block invalid requests, and support Clear filters + CSV', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const invalidApiRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('from=2026-12-15') && url.includes('to=2026-12-10')) {
        invalidApiRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginThroughUi(page, EMPLOYEE_EMAIL, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);

    // 1. Employee My Attendance
    await page.goto('/employee/attendance');
    const attFrom = page.locator('#att-from');
    const attTo = page.locator('#att-to');

    await attFrom.fill('2026-12-15');
    await expect(attTo).toHaveAttribute('min', '2026-12-15');

    // Manually entering an earlier To date shows inline feedback & clears invalid To
    await attTo.fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();
    await expect(attTo).toHaveValue('');
    await expect(attTo).toHaveAttribute('aria-invalid', 'true');

    // Same-day range is accepted
    await attTo.fill('2026-12-15');
    await expect(page.getByText('To date cannot be earlier than From date.')).toHaveCount(0);
    await expect(attTo).toHaveValue('2026-12-15');

    // Later To date is accepted & preserved when From moves to another valid earlier date
    await attTo.fill('2026-12-18');
    await attFrom.fill('2026-12-14');
    await expect(attTo).toHaveValue('2026-12-18');

    // Changing From date past existing To date automatically clears To date
    await attFrom.fill('2026-12-20');
    await expect(attTo).toHaveValue('');
    await expect(attTo).toHaveAttribute('min', '2026-12-20');

    // Clear filters resets both values and removes min constraint
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(attFrom).toHaveValue('');
    await expect(attTo).toHaveValue('');
    expect(await attTo.getAttribute('min')).toBeNull();

    // 2. Employee My Reports & CSV export
    await page.goto('/employee/reports');
    const repFrom = page.locator('#rep-from');
    const repTo = page.locator('#rep-to');

    await repFrom.fill('2026-12-15');
    await expect(repTo).toHaveAttribute('min', '2026-12-15');

    await repTo.fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();
    await expect(page.getByTestId('btn-export-csv')).toBeDisabled();
    await page.screenshot({ path: 'test-results/screenshots/date-range-validation-error.png' });

    // Valid range enables CSV export and triggers valid download
    await repTo.fill('2026-12-15');
    await expect(page.getByTestId('btn-export-csv')).toBeEnabled();
    await page.screenshot({ path: 'test-results/screenshots/date-range-valid-filter.png' });

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('btn-export-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.csv');

    expect(invalidApiRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('DATE-02: Manager Overview, Team Attendance, Corrections, and Reports enforce date-range rules and backend rejects crafted invalid requests', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const invalidApiRequests: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('from=2026-12-15') && url.includes('to=2026-12-10')) {
        invalidApiRequests.push(url);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginThroughUi(page, MANAGER_EMAIL, DEMO_PASS);
    await expect(page).toHaveURL(/\/manager$/);

    // 1. Manager Overview
    await page.locator('#mgr-ov-from').fill('2026-12-15');
    await expect(page.locator('#mgr-ov-to')).toHaveAttribute('min', '2026-12-15');
    await page.locator('#mgr-ov-to').fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();
    await page.locator('#mgr-ov-to').fill('2026-12-15');
    await expect(page.getByText('To date cannot be earlier than From date.')).toHaveCount(0);

    // 2. Manager Team Attendance
    await page.goto('/manager/attendance');
    await page.locator('#mgr-att-from').fill('2026-12-15');
    await expect(page.locator('#mgr-att-to')).toHaveAttribute('min', '2026-12-15');
    await page.locator('#mgr-att-to').fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.locator('#mgr-att-from')).toHaveValue('');
    expect(await page.locator('#mgr-att-to').getAttribute('min')).toBeNull();

    // 3. Manager Corrections
    await page.goto('/manager/corrections');
    await page.locator('#mgr-corr-from').fill('2026-12-15');
    await expect(page.locator('#mgr-corr-to')).toHaveAttribute('min', '2026-12-15');
    await page.locator('#mgr-corr-to').fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();

    // 4. Manager Reports & CSV export
    await page.goto('/manager/reports');
    await page.locator('#mgr-rep-from').fill('2026-12-15');
    await expect(page.locator('#mgr-rep-to')).toHaveAttribute('min', '2026-12-15');
    await page.locator('#mgr-rep-to').fill('2026-12-10');
    await expect(page.getByText('To date cannot be earlier than From date.')).toBeVisible();
    await expect(page.getByTestId('btn-mgr-export-csv')).toBeDisabled();

    await page.locator('#mgr-rep-to').fill('2026-12-15');
    await expect(page.getByTestId('btn-mgr-export-csv')).toBeEnabled();

    // 5. Verify backend rejects manually crafted invalid date-range requests safely (400)
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
    const invalidTeamResp = await page.request.get(
      `${apiBase}/attendance/team?from=2026-12-20&to=2026-12-10`,
    );
    expect(invalidTeamResp.status()).toBe(400);
    const invalidBody = (await invalidTeamResp.json()) as { code?: string };
    expect(invalidBody.code).toBe('INVALID_TIME_INTERVAL');

    expect(invalidApiRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
