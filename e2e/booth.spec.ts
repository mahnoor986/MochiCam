/// <reference types="node" />
import { expect, test } from '@playwright/test';

import { onboard, openCamera, PHONE, pixelOf, storedGallery, takeSingle, takeStrip } from './helpers';

test.use({ viewport: PHONE });

test.describe('first visit', () => {
  test('splash → camera → name → home, and the name is remembered', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('hi! i\'m mochi ♡')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('allowed')).toBeVisible();
    await page.getByText('next ♡').click();

    await expect(page.getByText('what should we call you? ♡')).toBeVisible();
    const done = page.getByText("that's me! ✨");
    await expect(done).toBeDisabled();
    await page.locator('input').first().fill('Mahnoor');
    await done.click();
    await expect(page.getByText('hi, mahnoor! ✨')).toBeVisible();

    // second visit goes straight home
    await page.reload();
    await expect(page.getByText('hi, mahnoor! ✨')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('hi! i\'m mochi ♡')).toHaveCount(0);
  });

  test('quick-pick names work and the name can be changed from home', async ({ page }) => {
    await page.goto('/');
    await page.getByText('next ♡').click({ timeout: 20_000 });
    await page.getByLabel('bestie').click();
    await page.getByText("that's me! ✨").click();
    await expect(page.getByText('hi, bestie! ✨')).toBeVisible();

    await page.getByLabel('settings').click(); // the pencil opens settings
    await page.getByLabel('change your name').click();
    await page.locator('input').first().fill('Sara');
    await page.getByText("that's me! ✨").click();
    // saving goes back to settings, where the new name shows; home greets with it too
    await expect(page.getByText('sara', { exact: true })).toBeVisible();
    await page.getByLabel('back', { exact: true }).click();
    await expect(page.getByText('hi, sara! ✨')).toBeVisible();
  });
});

test.describe('camera', () => {
  test('shows the preview, 16 filters and cycles the timer', async ({ page }) => {
    await onboard(page);
    await page.getByText('start booth ♡').click();
    await expect(page.getByLabel('take photo')).toBeVisible();
    await expect(page.locator('video')).toBeVisible();
    for (const f of ['original', 'peachy', 'strawberry milk', 'mint soda', 'lavender dream', 'cotton candy', 'soft b&w', 'sunset glow', 'baby blue', 'butter cream', 'matcha latte', 'cherry blossom', 'dreamy glow', 'vintage film', 'poppy pop', 'berry night']) {
      await expect(page.getByLabel(`${f} filter`)).toBeVisible();
    }
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      seen.push((await page.getByLabel(/^timer/).first().getAttribute('aria-label')) ?? '');
      await page.getByLabel(/^timer/).first().click();
    }
    expect(seen).toEqual(['timer 3 seconds', 'timer 5 seconds', 'timer 10 seconds', 'timer off']);
  });

  test('a 3 second timer counts down before it shoots', async ({ page }) => {
    await onboard(page);
    await page.getByText('start booth ♡').click();
    await page.getByLabel('take photo').click();
    await expect(page.locator('[aria-live="assertive"]', { hasText: '3' })).toBeVisible();
    await expect(page.locator('[aria-live="assertive"]', { hasText: 'say cheese' })).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('keep this one? ♡')).toBeVisible({ timeout: 10_000 });
  });

  test('leaving the camera during a countdown cancels the shot', async ({ page }) => {
    await onboard(page);
    await page.getByText('start booth ♡').click();
    await page.getByLabel('take photo').click();
    await expect(page.locator('[aria-live="assertive"]', { hasText: '3' })).toBeVisible();
    await page.getByLabel('close camera').click();
    await expect(page.getByText('start booth ♡')).toBeVisible();
    await page.waitForTimeout(4500);
    expect(await storedGallery(page)).toHaveLength(0);
  });

  test('single shot is saved, shows in the gallery, and bakes the filter in', async ({ page }) => {
    await onboard(page);
    await openCamera(page);

    await page.getByLabel('original filter').click();
    await takeSingle(page);
    await page.getByLabel('strawberry milk filter').click();
    await takeSingle(page);

    const items = await storedGallery(page);
    expect(items).toHaveLength(2);
    const [strawberry, original] = items; // newest first
    expect(strawberry.filter).toBe('strawberry');
    expect(original.filter).toBe('original');
    expect(strawberry.uri).toMatch(/^data:image\/jpeg/);

    // strawberry milk lays a pink tint over the photo, so red must go up and green must stay close
    const o = await pixelOf(page, original.uri, 320, 20);
    const s = await pixelOf(page, strawberry.uri, 320, 20);
    expect(s[0]).toBeGreaterThan(o[0] + 60);
    expect(s[2]).toBeGreaterThan(o[2] + 40);
  });

  test('soft b&w makes the photo grey', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await page.getByLabel('soft b&w filter').click();
    await takeSingle(page);
    const [item] = await storedGallery(page);
    const [r, g, b] = await pixelOf(page, item.uri, 320, 20);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(12);
  });

  test('booth mode cycles single → 4-cut → grid → wide → gif → single', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    const next = () => page.getByLabel('switch booth mode').click();
    await next();
    await expect(page.getByText('4-cut mode ✨')).toBeVisible();
    await expect(page.getByText('0/4')).toBeVisible();
    await next();
    await expect(page.getByText('grid mode ✨')).toBeVisible();
    await expect(page.getByText('0/4')).toBeVisible();
    await next();
    await expect(page.getByText('wide mode ✨')).toBeVisible();
    await next();
    await expect(page.getByText('gif mode ✨')).toBeVisible();
    await expect(page.getByText('0/6')).toBeVisible();
    await next();
    await expect(page.getByText('single mode ✨')).toBeVisible();
    await expect(page.getByText('0/4')).toHaveCount(0);
    await expect(page.getByText('0/6')).toHaveCount(0);
  });
});

test.describe('4-cut strip', () => {
  test('takes four shots and opens the strip editor', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeStrip(page);

    const [strip] = await storedGallery(page);
    expect(strip.type).toBe('strip');
    expect(strip.frame).toBe('hearts');
    await expect(page.getByText('auto-saved ✓')).toBeVisible();
    await expect(page.getByText("mahnoor's bestie day ♡").first()).toBeVisible();
  });

  test('frame, caption and toggles are saved, and the download is a jpeg', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeStrip(page);

    await page.getByLabel('clouds frame').click();
    await page.getByLabel('caption', { exact: true }).last().fill('best day ever');
    await page.getByLabel('date stamp').click();

    await expect.poll(async () => (await storedGallery(page))[0]?.frame).toBe('clouds');
    await expect.poll(async () => (await storedGallery(page))[0]?.caption).toBe('best day ever');
    // the exported image is rebuilt in the background after an edit
    await expect.poll(async () => (await storedGallery(page))[0]?.uri.length, { timeout: 20_000 }).toBeGreaterThan(5000);

    const download = page.waitForEvent('download');
    await page.getByText('share', { exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^mochicam-strip-.*\.jpg$/);
    const path = await file.path();
    const fs = await import('node:fs');
    const bytes = fs.readFileSync(path);
    expect(bytes.subarray(0, 3).toString('hex')).toBe('ffd8ff'); // jpeg magic number
    expect(bytes.length).toBeGreaterThan(20_000);
  });

  test('"again" goes back to the camera in 4-cut mode', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeStrip(page);
    await page.getByText('again! ✨').click();
    await expect(page.getByLabel('take photo')).toBeVisible();
    await expect(page.getByText('0/4')).toBeVisible();
  });
});

test.describe('gallery', () => {
  test('is empty at first', async ({ page }) => {
    await onboard(page);
    await page.getByLabel('open your gallery').click();
    await expect(page.getByText('gallery', { exact: true })).toBeVisible();
    await expect(page.getByLabel('open photo')).toHaveCount(0);
  });

  test('opens photos and strips, downloads, deletes, and survives a reload', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeSingle(page);
    await takeStrip(page);
    await page.getByLabel('back').first().click();
    await expect(page.getByText('2 memories · newest today')).toBeVisible();
    await page.getByLabel('open your gallery').click();

    await expect(page.getByLabel('open photo')).toHaveCount(1);
    await expect(page.getByLabel('open strip')).toHaveCount(1);

    // survives a reload
    await page.reload();
    await expect(page.getByLabel('open strip')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel('open photo')).toBeVisible();

    // download the photo from the viewer
    await page.getByLabel('open photo').click();
    const download = page.waitForEvent('download');
    await page.getByText('share', { exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/^mochicam-photo-.*\.jpg$/);

    // delete: keep it, then delete it
    await page.getByText('delete', { exact: true }).click();
    await expect(page.getByText('delete this one?')).toBeVisible();
    await page.getByText('keep it ♡').click();
    await expect(page.getByText('delete this one?')).toHaveCount(0);
    await page.getByText('delete', { exact: true }).click();
    await page.getByText('delete', { exact: true }).last().click();
    await expect(page.getByText('poof! deleted')).toBeVisible();
    await expect(page.getByLabel('open photo')).toHaveCount(0);
    await expect(page.getByLabel('open strip')).toHaveCount(1);
    expect(await storedGallery(page)).toHaveLength(1);

    // delete the last one → empty state
    await page.getByLabel('open strip').click();
    await page.getByText('delete', { exact: true }).click();
    await page.getByText('delete', { exact: true }).last().click();
    await expect(page.getByLabel('open strip')).toHaveCount(0);
    expect(await storedGallery(page)).toHaveLength(0);
  });

  test('a deep link reloads into the app', async ({ page }) => {
    await onboard(page);
    await page.goto('/gallery');
    await expect(page.getByText('gallery', { exact: true })).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('privacy and errors', () => {
  test('nothing leaves the browser while taking and saving photos', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!['localhost', ''].includes(u.hostname) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url());
    });
    await onboard(page);
    await openCamera(page);
    await takeSingle(page);
    await takeStrip(page);
    expect(external).toEqual([]);
  });

  test('no uncaught errors during the whole flow', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await onboard(page);
    await openCamera(page);
    await takeSingle(page);
    await takeStrip(page);
    await page.getByLabel('back').first().click();
    await page.getByLabel('open your gallery').click();
    expect(errors).toEqual([]);
  });
});
