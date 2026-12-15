import { test, expect } from '@playwright/test';

const snow = page => page.getByTestId('seasonal-snow');
test('winter snow accumulates on dock and mini player, adapts to mobile and persists opt-out', async ({ page }) => {
  test.setTimeout(60000);
  await page.clock.setFixedTime(new Date(2026,11,14,12));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(snow(page)).toBeVisible();
  await expect(snow(page)).toHaveCSS('pointer-events', 'none');
  await expect(snow(page)).toHaveAttribute('data-particle-count', '44');
  await expect(snow(page)).toHaveAttribute('data-snow-target', 'dock');
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth')), { timeout: 20000 }).toBeGreaterThan(0);
  // Depth can decrease naturally due to melting and resampling. Seed a broad
  // bank for persistence checks rather than comparing a single fragile peak.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('snow-regression-seeded')) return;
    sessionStorage.setItem('snow-regression-seeded', 'true');
    localStorage.setItem('radio:winter-snow:v1', JSON.stringify({season:'2026', pile:Array(200).fill(9)}));
  });
  await page.reload();
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-relief'))).toBeGreaterThan(3);
  const pile = page.getByTestId('seasonal-snow-pile');
  await expect(pile).toHaveCSS('pointer-events', 'none');
  const dock = page.locator('.radio-player-dock:not([aria-hidden="true"])');
  const before = await dock.boundingBox();
  const strip = await pile.boundingBox();
  expect(Math.abs(strip.y + strip.height - before.y)).toBeLessThan(2);
  expect(strip.height).toBeLessThanOrEqual(38);
  await dock.getByRole('button', { name: 'Mini player' }).click();
  await expect(snow(page)).toHaveAttribute('data-snow-target', 'mini');
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth'))).toBeGreaterThan(1);
  const mini = page.locator('.radio-player-mini');
  const miniBox = await mini.boundingBox();
  const miniStrip = await pile.boundingBox();
  expect(Math.abs(miniStrip.y + miniStrip.height - miniBox.y)).toBeLessThan(2);
  expect(miniStrip.width).toBeLessThan(miniBox.width);
  await mini.getByRole('button', { name: 'Return to dock' }).click();
  await expect(snow(page)).toHaveAttribute('data-snow-target', 'dock');
  await page.setViewportSize({ width: 375, height: 740 });
  await expect(snow(page)).toHaveAttribute('data-particle-count', '18');
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth'))).toBeGreaterThan(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('radio:winter-snow:v1') || '{}').pile?.some(v => v > 0) ?? false)).toBe(true);
  await page.reload();
  await expect(snow(page)).toHaveAttribute('data-snow-target', 'dock');
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth'))).toBeGreaterThan(1);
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

test('hidden tab pauses snow without erasing the accumulated bank', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026,11,14,12));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    localStorage.setItem('radio:winter-snow:v1', JSON.stringify({season:'2026', pile:Array(200).fill(9)}));
  });
  await page.goto('/');
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth'))).toBeGreaterThan(5);
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-relief'))).toBeGreaterThan(3);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(snow(page)).toHaveCount(1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-depth'))).toBeGreaterThan(5);
  await expect.poll(async () => Number(await snow(page).getAttribute('data-snow-relief'))).toBeGreaterThan(3);
});

test('snow weather sliders apply live, persist on reload and reset to defaults', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026,11,14,12));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/settings');
  const wind = page.locator('#settings-snowWind');
  const speed = page.locator('#settings-snowSpeed');
  const temperature = page.locator('#settings-snowTemperature');
  await expect(snow(page)).toHaveAttribute('data-snow-wind', '0');
  await wind.focus();
  await wind.press('Home');
  await speed.focus();
  await speed.press('End');
  await temperature.focus();
  await temperature.press('Home');
  await expect(snow(page)).toHaveAttribute('data-snow-wind', '-60');
  await expect(snow(page)).toHaveAttribute('data-snow-speed', '2');
  await expect(snow(page)).toHaveAttribute('data-snow-temperature', '-10');
  await page.reload();
  await expect(wind).toHaveValue('-60');
  await expect(speed).toHaveValue('2');
  await expect(temperature).toHaveValue('-10');
  await expect(snow(page)).toHaveAttribute('data-snow-temperature', '-10');
  await page.getByRole('button', { name: 'Reset snow settings' }).click();
  await expect(snow(page)).toHaveAttribute('data-snow-wind', '0');
  await expect(snow(page)).toHaveAttribute('data-snow-speed', '1');
  await expect(snow(page)).toHaveAttribute('data-snow-temperature', '2');
  await page.getByRole('switch', { name: /Reduce animations/ }).click();
  await expect(wind).toBeDisabled();
  await expect(snow(page)).toHaveCount(0);
});

test('automatic snowplow sweeps a deep bank and can be disabled', async ({ page }) => {
  test.setTimeout(60000);
  await page.clock.install({ time: new Date(2026,11,14,12) });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('plow-seeded')) return;
    sessionStorage.setItem('plow-seeded', 'yes');
    localStorage.setItem('radio:winter-snow:v1', JSON.stringify({season:'2026', pile:Array(200).fill(9)}));
    localStorage.setItem('radio:listener-preferences:v1', JSON.stringify({snowTemperature:0, snowPlow:true}));
  });
  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: /Automatic snowplow/ });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(snow(page)).toHaveAttribute('data-snow-plow', 'idle');
  await page.clock.runFor(22000);
  await expect(snow(page)).toHaveAttribute('data-snow-plow', 'active');
  await expect(page.getByTestId('seasonal-snow-pile')).toHaveCSS('pointer-events', 'none');
  await toggle.click();
  await expect(snow(page)).toHaveAttribute('data-snow-plow', 'idle');
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
});
