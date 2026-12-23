import { test, expect, type Page } from '@playwright/test';

const DEMO_PASS = 'DemoPass123!';
const IDLE_EMP = 'dinesh.idle@chronosync.demo';
const HISTORY_EMP = 'kasun.emp@chronosync.demo';
const MANAGER_EMAIL = 'nadia.manager@chronosync.demo';

async function loginThroughUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('ChronoSync Employee Workspace (Real API + PostgreSQL)', () => {
  test('WEB-01, WEB-02, WEB-03, WEB-04: Auth, protected routes, and role redirect', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // WEB-03: Unauthenticated users cannot access protected employee pages
    await page.goto('/employee');
    await expect(page).toHaveURL(/\/login$/);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'test-results/screenshots/login-desktop.png' });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: 'test-results/screenshots/login-mobile.png' });
    await page.setViewportSize({ width: 1440, height: 900 });

    // WEB-02: Invalid credentials show a friendly error
    await loginThroughUi(page, IDLE_EMP, 'WrongPass999!');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Invalid email or password' }),
    ).toBeVisible();

    // WEB-01 & WEB-04: Employee logs in and redirects to /employee
    await loginThroughUi(page, IDLE_EMP, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);
    await expect(page.getByText('Dinesh Jayawardena').first()).toBeVisible();

    // WEB-19: Employee cannot navigate into manager workspace
    await page.goto('/manager');
    await expect(page).toHaveURL(/\/employee$/);

    // WEB-18: Logout clears the current frontend session
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/employee');
    await expect(page).toHaveURL(/\/login$/);

    // Verify Manager role redirects to /manager workspace
    await loginThroughUi(page, MANAGER_EMAIL, DEMO_PASS);
    await expect(page).toHaveURL(/\/manager$/);
    await expect(page.getByText('Engineering Overview')).toBeVisible();
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/\/login$/);

    expect(pageErrors).toEqual([]);
  });

  test('WEB-05, WEB-06, WEB-07, WEB-08, WEB-09, WEB-10: Attendance lifecycle, duplicate prevention, and refresh persistence', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await loginThroughUi(page, IDLE_EMP, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);

    // WEB-05: Clock in
    const clockInBtn = page.getByTestId('btn-clock-in');
    await expect(clockInBtn).toBeEnabled();
    await clockInBtn.click();
    await expect(page.getByText('Clocked in successfully.')).toBeVisible();
    await expect(page.getByText('Working', { exact: true })).toBeVisible();

    // WEB-06: Duplicate clock-in is prevented (button disabled) and API rejects duplicate
    await expect(clockInBtn).toBeDisabled();
    const dupRes = await page.evaluate(async () => {
      const r = await fetch('http://localhost:4000/attendance/clock-in', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      return r.status;
    });
    expect(dupRes).toBe(409);

    // WEB-10: Refresh restores persisted attendance state and live timer
    await page.reload();
    await expect(page.getByText('Working', { exact: true })).toBeVisible();
    await expect(page.getByTestId('live-timer-display')).toBeVisible();

    // Capture desktop overview screenshot while working (after data loads)
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByText('2026-12-12', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/employee-overview-desktop.png' });

    // WEB-07 & WEB-08: Start break -> clock-out disabled -> end break
    await page.getByTestId('btn-break-start').click();
    await expect(page.getByText('On Break', { exact: true })).toBeVisible();
    await expect(page.getByTestId('btn-clock-out')).toBeDisabled();
    await expect(page.getByTestId('live-break-timer')).toBeVisible();

    await page.getByTestId('btn-break-end').click();
    await expect(page.getByText('Working', { exact: true })).toBeVisible();

    // WEB-09: Clock out via confirmation dialog
    await page.getByTestId('btn-clock-out').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Clock Out' }).click();
    await expect(page.getByText('Clocked out successfully. Session finalized.')).toBeVisible();
    await expect(page.getByText('Idle', { exact: true })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('WEB-11, WEB-12, WEB-13, WEB-14, WEB-15, WEB-16, WEB-17: History, filters, zero vs incomplete, corrections, audit, CSV', async ({
    page,
  }) => {
    // Part A: dinesh.idle has 2026-12-10 (0m completed) and 2026-12-12 (completed)
    await loginThroughUi(page, IDLE_EMP, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);

    await page.getByRole('link', { name: 'My Attendance' }).click();
    await expect(page).toHaveURL(/\/employee\/attendance$/);

    // WEB-11 & WEB-13: 2026-12-10 displays 0m (not —)
    await expect(page.getByRole('cell', { name: '2026-12-10', exact: true })).toBeVisible();
    await expect(page.getByText('0m', { exact: true }).first()).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'test-results/screenshots/attendance-history.png' });

    // WEB-12: Filter by date
    await page.getByLabel('From date').fill('2026-12-12');
    await page.getByLabel('To date').fill('2026-12-12');
    await expect(page.getByRole('cell', { name: '2026-12-12', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: '2026-12-10', exact: true })).toHaveCount(0);

    // WEB-16: View audit history
    await page.getByRole('button', { name: 'Audit' }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Attendance Audit Timeline');
    await expect(page.getByRole('dialog')).toContainText('Clock In');
    await page.screenshot({ path: 'test-results/screenshots/audit-timeline.png' });
    await page.getByRole('button', { name: 'Close dialog' }).click();

    // WEB-14 & WEB-15: Submit correction through UI and verify Pending status
    await page.getByRole('button', { name: 'Correct' }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Request Attendance Correction');
    await page.getByLabel('Proposed Clock-Out').fill('2026-12-12T17:30');
    await page
      .getByLabel('Reason for correction')
      .fill('Worked 30m extra for release verification.');
    await page.screenshot({ path: 'test-results/screenshots/correction-submission.png' });
    await page.getByRole('button', { name: 'Submit Correction' }).click();
    await expect(
      page.getByText('Correction request submitted and queued for manager review.'),
    ).toBeVisible();

    await page.getByRole('link', { name: 'My Corrections' }).click();
    await expect(page).toHaveURL(/\/employee\/corrections$/);
    await expect(page.getByText('Worked 30m extra for release verification.')).toBeVisible();
    await expect(page.locator('span', { hasText: 'Pending' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Details' }).first().click();
    await expect(page.getByRole('dialog')).toContainText('Correction Request Details');
    await expect(page.getByRole('dialog')).toContainText('+30 min');
    await page.screenshot({ path: 'test-results/screenshots/correction-detail.png' });
    await page.getByRole('button', { name: 'Close dialog' }).click();

    // WEB-17: CSV download contains actual filtered employee records
    await page.getByRole('link', { name: 'My Reports' }).click();
    await expect(page).toHaveURL(/\/employee\/reports$/);
    await page.getByLabel('From date').fill('2026-12-12');
    await page.getByLabel('To date').fill('2026-12-12');
    await expect(page.getByRole('cell', { name: '2026-12-12', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/reports.png' });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('btn-export-csv').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^chronosync-attendance-self-.*\.csv$/);
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    const csvText = Buffer.concat(chunks).toString('utf8');
    expect(csvText).toContain('2026-12-12');
    expect(csvText).toContain('480');

    // Sign out and check kasun.emp incomplete session renders em dash (—), not 0
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await loginThroughUi(page, HISTORY_EMP, DEMO_PASS);
    await page.getByRole('link', { name: 'My Attendance' }).click();
    await expect(page.getByTitle('Incomplete session').first()).toHaveText('—');
  });

  test('WEB-20: Responsive viewports (320, 375, 390, 768, 1024, 1440) have no horizontal overflow', async ({
    page,
  }) => {
    await loginThroughUi(page, IDLE_EMP, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);

    const viewports = [
      { width: 320, height: 640 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const route of [
        '/employee',
        '/employee/attendance',
        '/employee/corrections',
        '/employee/reports',
      ]) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(hasOverflow, `Horizontal overflow detected on ${route} at ${vp.width}px`).toBe(
          false,
        );
      }
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/employee');
    await expect(page.getByText('2026-12-12', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/employee-overview-mobile.png' });

    // Mobile drawer opens and navigates
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Mobile navigation' })).toBeVisible();
    await page
      .getByRole('dialog', { name: 'Mobile navigation' })
      .getByRole('link', { name: 'My Attendance' })
      .click();
    await expect(page).toHaveURL(/\/employee\/attendance$/);
  });
});
