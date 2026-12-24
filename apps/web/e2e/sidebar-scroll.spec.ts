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

async function assertSidebarPinnedDuringScroll(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await page.waitForLoadState('networkidle');

  const aside = page.locator('aside');
  const logoLink = aside.locator('a').first();
  const signOutBtn = aside.getByRole('button', { name: 'Sign out' });
  const navLinks = aside.locator('nav a');
  const main = page.locator('main');

  await expect(logoLink).toBeVisible();
  await expect(signOutBtn).toBeVisible();

  const initialLogoBox = await logoLink.boundingBox();
  const initialAsideBox = await aside.boundingBox();
  const initialMainBox = await main.boundingBox();
  expect(initialLogoBox).not.toBeNull();
  expect(initialAsideBox).not.toBeNull();
  expect(initialMainBox).not.toBeNull();
  // Sidebar must not overlap main content
  expect(initialAsideBox!.x + initialAsideBox!.width).toBeLessThanOrEqual(initialMainBox!.x + 1);

  // Scroll to middle and bottom of page
  const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate((y) => window.scrollTo(0, y), Math.floor(scrollHeight / 2));
  await page.waitForTimeout(150);
  const midLogoBox = await logoLink.boundingBox();
  expect(midLogoBox).not.toBeNull();
  expect(Math.abs(midLogoBox!.y - initialLogoBox!.y)).toBeLessThanOrEqual(2);

  await page.evaluate((y) => window.scrollTo(0, y), scrollHeight);
  await page.waitForTimeout(150);
  const bottomLogoBox = await logoLink.boundingBox();
  const bottomSignOutBox = await signOutBtn.boundingBox();
  expect(bottomLogoBox).not.toBeNull();
  expect(bottomSignOutBox).not.toBeNull();
  expect(Math.abs(bottomLogoBox!.y - initialLogoBox!.y)).toBeLessThanOrEqual(2);

  const navCount = await navLinks.count();
  expect(navCount).toBe(4);
  for (let i = 0; i < navCount; i++) {
    await expect(navLinks.nth(i)).toBeVisible();
  }
}

test.describe('ChronoSync Dashboard Sidebar Scroll Behavior', () => {
  test('SIDEBAR-01: Employee & Manager desktop sidebars remain fixed in viewport during scroll without overlap, and mobile drawer + logout work', async ({
    browser,
  }) => {
    // 1. Employee desktop scroll at standard & shorter heights
    const empContext = await browser.newContext({ viewport: { width: 1440, height: 620 } });
    const empPage = await empContext.newPage();
    const pageErrors: string[] = [];
    empPage.on('pageerror', (err) => pageErrors.push(err.message));

    await loginThroughUi(empPage, EMPLOYEE_EMAIL, DEMO_PASS);
    await expect(empPage).toHaveURL(/\/employee$/);

    await assertSidebarPinnedDuringScroll(empPage, '/employee/attendance');
    await empPage.screenshot({
      path: 'test-results/screenshots/sidebar-after-employee-scroll.png',
    });

    // Verify navigation + active state + logout
    await empPage.locator('aside nav a', { hasText: 'My Reports' }).click();
    await expect(empPage).toHaveURL(/\/employee\/reports$/);
    await expect(empPage.locator('aside nav a', { hasText: 'My Reports' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await empPage.locator('aside').getByRole('button', { name: 'Sign out' }).click();
    await expect(empPage).toHaveURL(/\/login$/);
    await empContext.close();

    // 2. Manager desktop scroll + shorter screen + mobile drawer
    const mgrContext = await browser.newContext({ viewport: { width: 1280, height: 600 } });
    const mgrPage = await mgrContext.newPage();
    mgrPage.on('pageerror', (err) => pageErrors.push(err.message));

    await loginThroughUi(mgrPage, MANAGER_EMAIL, DEMO_PASS);
    await expect(mgrPage).toHaveURL(/\/manager$/);

    await assertSidebarPinnedDuringScroll(mgrPage, '/manager/attendance');
    await mgrPage.screenshot({ path: 'test-results/screenshots/sidebar-after-manager-scroll.png' });

    // Short screen height (internal sidebar scroll support without clipping)
    await mgrPage.setViewportSize({ width: 1024, height: 420 });
    await expect(mgrPage.locator('aside a').first()).toBeVisible();
    await expect(mgrPage.locator('aside').getByRole('button', { name: 'Sign out' })).toBeVisible();

    // Mobile drawer preserved
    await mgrPage.setViewportSize({ width: 375, height: 812 });
    await expect(mgrPage.locator('aside')).toBeHidden();
    await mgrPage.getByRole('button', { name: 'Open navigation menu' }).click();
    const drawer = mgrPage.getByRole('dialog', { name: 'Mobile navigation' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await mgrPage.screenshot({ path: 'test-results/screenshots/sidebar-after-mobile-drawer.png' });
    await mgrPage.getByRole('button', { name: 'Close navigation menu' }).click();
    await expect(drawer).toHaveCount(0);

    await mgrContext.close();
    expect(pageErrors).toEqual([]);
  });
});
