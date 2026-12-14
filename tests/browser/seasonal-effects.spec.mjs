import { test, expect } from '@playwright/test';

const snow = page => page.getByTestId('seasonal-snow');
test('winter snow is decorative, adapts to mobile and persists opt-out', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026,11,14,12));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(snow(page)).toBeVisible();
  await expect(snow(page)).toHaveCSS('pointer-events', 'none');
  await expect(snow(page).locator('span:visible')).toHaveCount(44);
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(snow(page).locator('span:visible')).toHaveCount(18);
  await page.goto('/settings');
  await page.getByRole('switch', { name: /Seasonal effects/ }).click();
  await expect(snow(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('switch', { name: /Seasonal effects/ })).toHaveAttribute('aria-checked', 'false');
  await expect(snow(page)).toHaveCount(0);
  await page.getByRole('switch', { name: /Seasonal effects/ }).click();
  await expect(snow(page)).toBeVisible();
  await page.getByRole('switch', { name: /Reduce animations/ }).click();
  await expect(snow(page)).toHaveCount(0);
});
test('system reduced motion and summer disable snow', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026,11,14,12));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(snow(page)).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(snow(page)).toBeVisible();
  await page.clock.setFixedTime(new Date(2027,6,14,12));
  await page.reload();
  await expect(snow(page)).toHaveCount(0);
});
