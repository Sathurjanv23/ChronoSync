import { test, expect } from '@playwright/test';

test.describe('ChronoSync Auth UI Redesign (Sign In & Account Access)', () => {
  test('AUTH-UI-01: Form validation, password toggle, account-access panel switch, responsive viewports, and 4 screenshots', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await expect(page.getByText('Track, Verify & Reconcile')).toBeVisible();

    // Capture Sign In desktop
    await page.screenshot({ path: 'test-results/screenshots/signin-desktop.png' });

    // Inline validation
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Please enter a valid work email address.')).toBeVisible();
    await expect(page.getByText('Password is required.')).toBeVisible();

    // Password visibility toggle
    const passwordInput = page.getByLabel('Password', { exact: true });
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Show password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // Switch to Account Access panel
    await page.getByRole('button', { name: 'Request account access' }).click();
    await expect(page.getByRole('heading', { name: 'New to ChronoSync?' })).toBeVisible();
    await expect(
      page.getByText(
        'Your organization manages your account. Contact your team administrator to request access.',
      ),
    ).toBeVisible();
    // Ensure no public registration inputs exist
    await expect(page.getByLabel('Work email')).toHaveCount(0);

    // Capture Account Access desktop
    await page.screenshot({ path: 'test-results/screenshots/account-access-desktop.png' });

    // Responsive check across 320..1920 + mobile screenshots
    const viewports = [
      { width: 320, height: 640 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];

    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: 'test-results/screenshots/account-access-mobile.png' });

    await page.getByRole('button', { name: 'Back to Sign In' }).click();
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
    await page.screenshot({ path: 'test-results/screenshots/signin-mobile.png' });

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(hasOverflow, `Horizontal overflow on /login at ${vp.width}px`).toBe(false);
    }

    expect(pageErrors).toEqual([]);
  });
});
