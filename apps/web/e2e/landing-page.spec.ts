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

test.describe('ChronoSync Public Landing Page', () => {
  test('LAND-01: Public landing page content, illustrations, carousel rotation, responsive layout, and navigation', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Unauthenticated visitor sees public landing page (no redirect to /login)
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Attendance & Timesheet Management')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Every minute\s*accounted for\./i }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Track attendance, reconcile working hours, and manage your team with confidence.',
      ),
    ).toBeVisible();

    // Compact feature highlights & minimal footer
    await expect(page.getByText('Attendance Tracking', { exact: true })).toBeVisible();
    await expect(page.getByText('Manager Approvals', { exact: true })).toBeVisible();
    await expect(page.getByText('Verified Reporting', { exact: true })).toBeVisible();
    await expect(page.getByText('© 2026 ChronoSync.')).toBeVisible();

    // No visible pagination dots or Pause/Play button
    await expect(page.getByRole('tab')).toHaveCount(0);
    await expect(page.getByTestId('carousel-toggle')).toHaveCount(0);

    // Verify all 4 carousel illustrations load
    const carouselImages = page.locator('[data-testid^="carousel-slide-"] img');
    await expect(carouselImages).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      await expect
        .poll(async () =>
          carouselImages
            .nth(i)
            .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        )
        .toBe(true);
    }

    await expect(page.getByTestId('carousel-headline')).toHaveText('Smart Attendance Tracking');
    await page.screenshot({ path: 'test-results/screenshots/landing-desktop.png' });

    // Verify automatic 2500ms carousel transition to state 2
    await expect(page.getByTestId('carousel-headline')).toHaveText('Timesheet Reconciliation', {
      timeout: 5000,
    });
    await page.waitForTimeout(700);
    await page.screenshot({ path: 'test-results/screenshots/landing-carousel-state-2.png' });

    // Responsive tablet & mobile screenshots + overflow checks across all required viewports
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.screenshot({ path: 'test-results/screenshots/landing-tablet.png' });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: 'test-results/screenshots/landing-mobile.png' });

    const viewports = [
      { width: 320, height: 640 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflow, `Horizontal overflow on / at ${vp.width}px`).toBe(false);
    }

    // Navbar Sign In navigates to /login
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('link', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Return to / and verify Get Started navigates to /login
    await page.goto('/');
    await page.getByRole('link', { name: 'Get Started' }).click();
    await expect(page).toHaveURL(/\/login$/);

    expect(pageErrors).toEqual([]);
  });

  test('LAND-02: Reduced-motion preference disables automatic carousel rotation', async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByTestId('carousel-headline')).toHaveText('Smart Attendance Tracking');

    await page.waitForTimeout(3000);
    await expect(page.getByTestId('carousel-headline')).toHaveText('Smart Attendance Tracking');

    await context.close();
  });

  test('LAND-03: Authenticated employee and manager visiting / are redirected to their workspace', async ({
    browser,
  }) => {
    // Employee session redirect
    const empContext = await browser.newContext();
    const empPage = await empContext.newPage();
    await loginThroughUi(empPage, EMPLOYEE_EMAIL, DEMO_PASS);
    await expect(empPage).toHaveURL(/\/employee$/);
    await empPage.goto('/');
    await expect(empPage).toHaveURL(/\/employee$/);
    await empContext.close();

    // Manager session redirect
    const mgrContext = await browser.newContext();
    const mgrPage = await mgrContext.newPage();
    await loginThroughUi(mgrPage, MANAGER_EMAIL, DEMO_PASS);
    await expect(mgrPage).toHaveURL(/\/manager$/);
    await mgrPage.goto('/');
    await expect(mgrPage).toHaveURL(/\/manager$/);
    await mgrContext.close();
  });
});
