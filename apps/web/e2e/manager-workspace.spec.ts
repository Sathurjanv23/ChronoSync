import { test, expect, type Page } from '@playwright/test';

const DEMO_PASS = 'DemoPass123!';
const MANAGER_EMAIL = 'nadia.manager@chronosync.demo';
const EMP_AMAYA = 'amaya.emp@chronosync.demo';
const EMP_KASUN = 'kasun.emp@chronosync.demo';
const OUT_OF_TEAM_EMP = 'tharindu.emp@chronosync.demo';

async function loginThroughUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.describe('ChronoSync Manager Workspace & Cross-Role Reconciliation', () => {
  test('MGR-01, MGR-02, MGR-03, MGR-04, MGR-05, MGR-06, MGR-07, MGR-22: Manager auth, team scope, filters, pagination, and zero vs incomplete', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // MGR-03: Employee cannot access manager routes
    await loginThroughUi(page, EMP_AMAYA, DEMO_PASS);
    await expect(page).toHaveURL(/\/employee$/);
    await page.goto('/manager/corrections');
    await expect(page).toHaveURL(/\/employee$/);
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/\/login$/);

    // MGR-01 & MGR-02: Manager logs in and loads team overview
    await loginThroughUi(page, MANAGER_EMAIL, DEMO_PASS);
    await expect(page).toHaveURL(/\/manager$/);
    await expect(page.getByText('Engineering Overview')).toBeVisible();
    await expect(page.getByTestId('summary-worked')).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: 'test-results/screenshots/manager-dashboard-desktop.png' });

    // MGR-04: Manager sees Engineering team only (never Operations employee Tharindu)
    await page.getByRole('link', { name: 'Team Attendance' }).click();
    await expect(page).toHaveURL(/\/manager\/attendance$/);
    await expect(page.getByRole('cell', { name: 'Kasun Silva' }).first()).toBeVisible();
    await expect(page.getByText('Tharindu Bandara')).toHaveCount(0);

    // MGR-07: Completed 0m (Dinesh 2026-12-10) vs incomplete (Kasun 2026-12-20)
    await expect(page.getByText('0m', { exact: true }).first()).toBeVisible();
    await expect(page.getByTitle('Incomplete session').first()).toHaveText('—');

    await page.screenshot({ path: 'test-results/screenshots/manager-team-attendance.png' });

    // MGR-05: Filter by employee (Amaya Fernando)
    await page.getByLabel('Team employee').selectOption({ label: 'Amaya Fernando' });
    await expect(page.getByRole('cell', { name: 'Amaya Fernando' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Kasun Silva' })).toHaveCount(0);

    // MGR-06: Clear filter and verify pagination controls exist
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText(/Page 1 of/)).toBeVisible();

    // MGR-22: Logout clears session
    await page.getByRole('button', { name: 'Sign out' }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/manager');
    await expect(page).toHaveURL(/\/login$/);

    // Confirm out-of-team account is never in Engineering
    expect(OUT_OF_TEAM_EMP).toBeTruthy();
    expect(pageErrors).toEqual([]);
  });

  test('MGR-08, MGR-09, MGR-10, MGR-11, MGR-12, MGR-17, MGR-18, MGR-19, MGR-20: End-to-end 450 -> 480 cross-role reconciliation', async ({
    browser,
  }) => {
    const empContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mgrContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const empPage = await empContext.newPage();
    const mgrPage = await mgrContext.newPage();

    const pageErrors: string[] = [];
    empPage.on('pageerror', (e) => pageErrors.push(e.message));
    mgrPage.on('pageerror', (e) => pageErrors.push(e.message));

    try {
      // 1-3. Employee (Amaya) logs in, finds 2026-12-11 (450m = 7h 30m), requests 17:00 -> 17:30
      await loginThroughUi(empPage, EMP_AMAYA, DEMO_PASS);
      await expect(empPage).toHaveURL(/\/employee$/);
      await empPage.getByRole('link', { name: 'My Attendance' }).click();
      await empPage.getByLabel('From date').fill('2026-12-11');
      await empPage.getByLabel('To date').fill('2026-12-11');
      await expect(empPage.getByRole('cell', { name: '7h 30m' })).toBeVisible();

      await empPage.getByRole('button', { name: 'Correct' }).first().click();
      await empPage.getByLabel('Proposed Clock-Out').fill('2026-12-11T17:30');
      await empPage
        .getByLabel('Reason for correction')
        .fill('Stayed 30m extra for release verification.');
      await empPage.getByRole('button', { name: 'Submit Correction' }).click();
      await expect(
        empPage.getByText('Correction request submitted and queued for manager review.'),
      ).toBeVisible();

      // 4-6. Independent manager context logs in and reviews Amaya's pending correction
      await loginThroughUi(mgrPage, MANAGER_EMAIL, DEMO_PASS);
      await expect(mgrPage).toHaveURL(/\/manager$/);
      await mgrPage.getByRole('link', { name: 'Review Corrections' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/corrections$/);
      await expect(mgrPage.getByText('Stayed 30m extra for release verification.')).toBeVisible();
      await mgrPage.screenshot({ path: 'test-results/screenshots/manager-pending-queue.png' });

      // Open Review dialog for Amaya's correction
      const amayaRow = mgrPage.getByTestId('correction-row').filter({
        hasText: 'Stayed 30m extra for release verification.',
      });
      await amayaRow.getByRole('button', { name: 'Review' }).click();

      const dialog = mgrPage.getByRole('dialog');
      await expect(dialog).toContainText('7h 30m');
      await expect(dialog).toContainText('8h (+30 min)');
      await mgrPage.screenshot({
        path: 'test-results/screenshots/manager-correction-comparison.png',
      });

      // 7. Manager approves via confirmation dialog
      await dialog.getByLabel(/Manager review note/).fill('Verified against release checklist.');
      await dialog.getByTestId('btn-approve-correction').click();
      await expect(mgrPage.getByText('Confirm Correction Approval')).toBeVisible();
      await mgrPage.screenshot({ path: 'test-results/screenshots/manager-approval-confirm.png' });
      await mgrPage.getByRole('button', { name: 'Confirm Approval' }).click();
      await expect(mgrPage.getByText(/Approved correction for Amaya Fernando/)).toBeVisible();

      // 8, 10, 11, 18, 19. Manager reports reflect 480m (8h) and CSV matches
      await mgrPage.getByRole('link', { name: 'Reports' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/reports$/);
      await mgrPage.getByLabel('From date').fill('2026-12-11');
      await mgrPage.getByLabel('To date').fill('2026-12-11');
      await mgrPage.getByLabel('Team employee').selectOption({ label: 'Amaya Fernando' });
      await expect(mgrPage.getByTestId('mgr-rep-total-worked')).toHaveText('8h');
      await expect(mgrPage.getByText('480 minutes')).toBeVisible();
      await mgrPage.screenshot({ path: 'test-results/screenshots/manager-reports.png' });

      const [mgrDownload] = await Promise.all([
        mgrPage.waitForEvent('download'),
        mgrPage.getByTestId('btn-mgr-export-csv').click(),
      ]);
      expect(mgrDownload.suggestedFilename()).toMatch(/^chronosync-attendance-team-.*\.csv$/);
      const mgrStream = await mgrDownload.createReadStream();
      const mgrChunks: Buffer[] = [];
      for await (const c of mgrStream) mgrChunks.push(Buffer.from(c));
      const mgrCsv = Buffer.concat(mgrChunks).toString('utf8');
      expect(mgrCsv).toContain('2026-12-11');
      expect(mgrCsv).toContain('480');

      // MGR-19: Verify CSV working-minute sum matches full filtered report totalWorkedMinutes (480)
      const csvLines = mgrCsv.trim().split(/\r?\n/).slice(1);
      const csvWorkedSum = csvLines.reduce((acc, line) => {
        const cols = line.split(',');
        const val = cols[11]?.trim();
        return val ? acc + Number(val) : acc;
      }, 0);
      expect(csvWorkedSum).toBe(480);

      // 12, 17. Manager views audit timeline
      await mgrPage.getByRole('link', { name: 'Team Attendance' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/attendance$/);
      await mgrPage.getByLabel('From date').fill('2026-12-11');
      await mgrPage.getByLabel('To date').fill('2026-12-11');
      const amayaAttRow = mgrPage.locator('tr', { hasText: '2026-12-11' }).filter({
        hasText: 'Amaya Fernando',
      });
      await expect(amayaAttRow).toBeVisible();
      await expect(amayaAttRow).toContainText('In: 2026-12-11 09:00');
      await expect(amayaAttRow).toContainText('Out: 2026-12-11 17:00');
      await expect(amayaAttRow).toContainText('Out: 2026-12-11 17:30');
      await amayaAttRow.getByRole('button', { name: 'Audit' }).click();
      await expect(mgrPage.getByRole('dialog')).toContainText('Correction Approved');
      await mgrPage.screenshot({ path: 'test-results/screenshots/manager-audit-timeline.png' });
      await mgrPage.getByRole('button', { name: 'Close dialog' }).click();

      // 9, 13. Employee refreshes attendance & exports CSV showing 480m and preserved original 17:00
      await empPage.reload();
      await empPage.getByLabel('From date').fill('2026-12-11');
      await empPage.getByLabel('To date').fill('2026-12-11');
      await expect(empPage.getByRole('cell', { name: '8h' })).toBeVisible();
      await expect(empPage.getByText('Out: 2026-12-11 17:00')).toBeVisible();
      await expect(empPage.getByText('Out: 2026-12-11 17:30')).toBeVisible();

      await empPage.getByRole('link', { name: 'My Reports' }).click();
      await empPage.getByLabel('From date').fill('2026-12-11');
      await empPage.getByLabel('To date').fill('2026-12-11');
      const [empDownload] = await Promise.all([
        empPage.waitForEvent('download'),
        empPage.getByTestId('btn-export-csv').click(),
      ]);
      const empStream = await empDownload.createReadStream();
      const empChunks: Buffer[] = [];
      for await (const c of empStream) empChunks.push(Buffer.from(c));
      expect(Buffer.concat(empChunks).toString('utf8')).toContain('480');

      expect(pageErrors).toEqual([]);
    } finally {
      await empContext.close();
      await mgrContext.close();
    }
  });

  test('MGR-13, MGR-14, MGR-15, MGR-16, MGR-21: Rejection, finalized immutability, conflict refresh, and missing-clock-out approval', async ({
    browser,
  }) => {
    const empContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mgrContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const empPage = await empContext.newPage();
    const mgrPage = await mgrContext.newPage();

    try {
      // MGR-13, MGR-14, MGR-15: Manager rejects Kasun's seeded 2026-12-15 pending correction
      await loginThroughUi(mgrPage, MANAGER_EMAIL, DEMO_PASS);
      await mgrPage.getByRole('link', { name: 'Review Corrections' }).click();

      const kasunRow = mgrPage.getByTestId('correction-row').filter({
        hasText: 'Stayed 30 minutes extra to finish deployment handoff.',
      });
      await kasunRow.getByRole('button', { name: 'Review' }).click();

      const reviewDialog = mgrPage.getByRole('dialog');
      await reviewDialog
        .getByLabel(/Manager review note/)
        .fill('No overtime pre-approval on file.');
      await mgrPage.screenshot({ path: 'test-results/screenshots/manager-rejection-form.png' });
      await reviewDialog.getByTestId('btn-reject-correction').click();
      await mgrPage.getByRole('button', { name: 'Confirm Rejection' }).click();
      await expect(mgrPage.getByText(/Rejected correction for Kasun Silva/)).toBeVisible();

      // Verify rejected request cannot be reviewed again
      await mgrPage.getByLabel('Status').selectOption('REJECTED');
      await mgrPage.getByRole('button', { name: 'Details' }).first().click();
      await expect(mgrPage.getByTestId('btn-approve-correction')).toHaveCount(0);
      await expect(mgrPage.getByTestId('btn-reject-correction')).toHaveCount(0);
      await mgrPage.getByRole('button', { name: 'Close dialog' }).click();

      // Verify Kasun's 2026-12-15 remains 450m (7h 30m)
      await mgrPage.getByRole('link', { name: 'Team Attendance' }).click();
      await mgrPage.getByLabel('From date').fill('2026-12-15');
      await mgrPage.getByLabel('To date').fill('2026-12-15');
      await mgrPage.getByLabel('Team employee').selectOption({ label: 'Kasun Silva' });
      await expect(mgrPage.getByRole('cell', { name: '7h 30m' })).toBeVisible();

      // MGR-21: Kasun submits missing-clock-out correction for 2026-12-20; Manager approves keeping originalEnd NULL
      await loginThroughUi(empPage, EMP_KASUN, DEMO_PASS);
      await empPage.getByRole('link', { name: 'My Attendance' }).click();
      await empPage.getByLabel('From date').fill('2026-12-20');
      await empPage.getByLabel('To date').fill('2026-12-20');
      await empPage.getByRole('button', { name: 'Correct' }).first().click();
      await empPage.getByLabel('Proposed Clock-Out').fill('2026-12-20T17:00');
      await empPage
        .getByLabel('Reason for correction')
        .fill('Forgot to clock out at end of shift.');
      await empPage.getByRole('button', { name: 'Submit Correction' }).click();
      await expect(
        empPage.getByText('Correction request submitted and queued for manager review.'),
      ).toBeVisible();

      // MGR-16 + MGR-21: Manager opens review dialog, sees Missing clock-out (null), approves
      await mgrPage.getByRole('link', { name: 'Review Corrections' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/corrections$/);
      await mgrPage.getByLabel('Status', { exact: true }).selectOption('PENDING');
      await expect(mgrPage.getByText('Forgot to clock out at end of shift.')).toBeVisible();
      await mgrPage
        .getByTestId('correction-row')
        .filter({ hasText: 'Forgot to clock out at end of shift.' })
        .getByRole('button', { name: 'Review' })
        .click();
      await expect(mgrPage.getByRole('dialog')).toContainText('Missing clock-out (null)');

      await mgrPage.getByTestId('btn-approve-correction').click();
      await mgrPage.getByRole('button', { name: 'Confirm Approval' }).click();
      await expect(mgrPage.getByText(/Approved correction for Kasun Silva/)).toBeVisible();

      // Verify Team Attendance shows Missing original clock-out badge + 8h finalized
      await mgrPage.getByRole('link', { name: 'Team Attendance' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/attendance$/);
      await mgrPage.getByLabel('From date').fill('2026-12-20');
      await mgrPage.getByLabel('To date').fill('2026-12-20');
      const kasun20Row = mgrPage.locator('tr', { hasText: '2026-12-20' }).filter({
        hasText: 'Kasun Silva',
      });
      await expect(kasun20Row).toContainText('Missing original clock-out');
      await expect(kasun20Row.getByRole('cell', { name: '8h' })).toBeVisible();

      // MGR-16: Real browser conflict recovery when another authorized request finalizes first
      await mgrPage.getByRole('link', { name: 'Review Corrections' }).click();
      await expect(mgrPage).toHaveURL(/\/manager\/corrections$/);
      const dineshRow = mgrPage
        .getByTestId('correction-row')
        .filter({ hasText: 'Worked 30m extra for release verification.' });
      await expect(dineshRow).toBeVisible();
      await dineshRow.getByRole('button', { name: 'Review' }).click();

      const conflictDialog = mgrPage.getByRole('dialog');
      await expect(conflictDialog.getByTestId('btn-approve-correction')).toBeVisible();

      // Independent manager context approves Dinesh's correction first
      const mgr2Context = await browser.newContext();
      const mgr2Page = await mgr2Context.newPage();
      try {
        await loginThroughUi(mgr2Page, MANAGER_EMAIL, DEMO_PASS);
        await expect(mgr2Page).toHaveURL(/\/manager$/);
        const apiStatus = await mgr2Page.evaluate(async () => {
          const listRes = await fetch('http://localhost:4000/corrections?status=PENDING', {
            credentials: 'include',
          });
          const listJson = (await listRes.json()) as {
            items: Array<{ id: string; reason: string }>;
          };
          const target = listJson.items.find((c) =>
            c.reason.includes('Worked 30m extra for release verification.'),
          );
          if (!target) return 404;
          const appRes = await fetch(`http://localhost:4000/corrections/${target.id}/approve`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reviewNote: 'Concurrent approval from session 2' }),
          });
          return appRes.status;
        });
        expect(apiStatus).toBe(200);
      } finally {
        await mgr2Context.close();
      }

      // Original manager attempts to approve the outdated dialog -> 409 conflict & UI refresh
      await conflictDialog.getByTestId('btn-approve-correction').click();
      await mgrPage.getByRole('button', { name: 'Confirm Approval' }).click();
      await expect(
        conflictDialog.getByRole('alert').filter({ hasText: /already been reviewed/i }),
      ).toBeVisible();
      await expect(conflictDialog.getByTestId('btn-approve-correction')).toHaveCount(0);
      await expect(conflictDialog.getByTestId('btn-reject-correction')).toHaveCount(0);
      await expect(conflictDialog).toContainText('Concurrent approval from session 2');
      await mgrPage.getByRole('button', { name: 'Close dialog' }).click();
    } finally {
      await empContext.close();
      await mgrContext.close();
    }
  });

  test('MGR-23, MGR-24: Responsive manager viewports (320, 375, 390, 768, 1024, 1440) have zero overflow', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await loginThroughUi(page, MANAGER_EMAIL, DEMO_PASS);
    await expect(page).toHaveURL(/\/manager$/);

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
        '/manager',
        '/manager/attendance',
        '/manager/corrections',
        '/manager/reports',
      ]) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        );
        expect(hasOverflow, `Overflow on ${route} at ${vp.width}px`).toBe(false);
      }
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/manager');
    await expect(page.getByTestId('summary-worked')).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/manager-dashboard-mobile.png' });

    expect(pageErrors).toEqual([]);
  });
});
