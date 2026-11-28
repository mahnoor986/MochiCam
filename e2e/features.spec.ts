import { expect, test, type Page } from '@playwright/test';

import { onboard, openCamera, shootStrip, storedGallery, takeSingle } from './helpers';

/** cycles the booth mode button n times (single → 4-cut → grid → wide → gif) */
async function modeClicks(page: Page, n: number) {
  for (let i = 0; i < n; i++) await page.getByLabel('switch booth mode').click();
}

async function twoPhotos(page: Page) {
  await onboard(page);
  await openCamera(page);
  await page.getByLabel('original filter').click();
  await takeSingle(page);
  await page.getByLabel('strawberry milk filter').click();
  await takeSingle(page);
}

test.describe('keep or toss', () => {
  test('tossing a photo saves nothing', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await page.getByLabel('take photo').click();
    await expect(page.getByText('keep this one? ♡')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'toss it' }).click();
    await expect(page.getByText('keep this one? ♡')).toHaveCount(0);
    expect(await storedGallery(page)).toHaveLength(0);
  });

  test('a 4-cut can be kept as four separate photos', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await shootStrip(page);
    await page.getByRole('button', { name: 'keep as 4 photos' }).click();
    await expect(page.getByText('saved 4 photos!')).toBeVisible();
    await expect(page.getByLabel('take photo')).toBeVisible(); // stays in the booth
    const items = await storedGallery(page);
    expect(items).toHaveLength(4);
    expect(items.every((i) => i.type === 'photo')).toBe(true);
  });

  test('a 4-cut can be kept as both the strip and four photos', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await shootStrip(page);
    await page.getByRole('button', { name: 'keep both ✨' }).click();
    await expect(page.getByText('your strip!')).toBeVisible({ timeout: 20_000 });
    const items = await storedGallery(page);
    expect(items).toHaveLength(5);
    expect(items.filter((i) => i.type === 'strip')).toHaveLength(1);
    expect(items.filter((i) => i.type === 'photo')).toHaveLength(4);
  });
});

test.describe('collage and gif modes', () => {
  for (const [name, clicks, label] of [
    ['grid', 2, 'grid mode ✨'],
    ['wide', 3, 'wide mode ✨'],
  ] as const) {
    test(`${name} mode makes one collage photo`, async ({ page }) => {
      await onboard(page);
      await openCamera(page);
      await modeClicks(page, clicks);
      await expect(page.getByText(label)).toBeVisible();
      await page.getByLabel('take photo').click();
      await expect(page.getByText('keep this one? ♡')).toBeVisible({ timeout: 45_000 });
      await page.getByRole('button', { name: 'save', exact: true }).click();
      const [item] = await storedGallery(page);
      expect(item.type).toBe('photo');
      expect(item.uri).toMatch(/^data:image\/jpeg/);
    });
  }

  test('gif mode makes a looping gif', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await modeClicks(page, 4);
    await expect(page.getByText('gif mode ✨')).toBeVisible();
    await page.getByLabel('take photo').click();
    await expect(page.getByText('keep this loop? ♡')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByRole('button', { name: 'decorate ✨' })).toHaveCount(0);
    await page.getByRole('button', { name: 'save', exact: true }).click();
    const [item] = await storedGallery(page);
    expect(item.uri).toMatch(/^data:image\/gif/);
  });
});

test.describe('gallery tools', () => {
  test('favorites and search narrow the grid', async ({ page }) => {
    await twoPhotos(page);
    await page.getByLabel('close camera').click();
    await page.getByLabel('open your gallery').click();
    await expect(page.getByLabel('open photo')).toHaveCount(2);

    // heart the newest photo
    await page.getByLabel('open photo').first().click();
    await page.getByLabel('add to favorites').click();
    await page.getByLabel('close', { exact: true }).click();
    await page.getByLabel('♡ favorites').click();
    await expect(page.getByLabel('open photo')).toHaveCount(1);
    await page.getByLabel('all', { exact: true }).click();
    await expect(page.getByLabel('open photo')).toHaveCount(2);

    // search by filter name
    await page.getByLabel('search gallery').fill('strawberry');
    await expect(page.getByLabel('open photo')).toHaveCount(1);
    await page.getByLabel('search gallery').fill('nothing like this');
    await expect(page.getByText('nothing matches')).toBeVisible();
    await page.getByLabel('search gallery').fill('');
    await expect(page.getByLabel('open photo')).toHaveCount(2);

    // sort flips the order without losing photos
    await page.getByLabel('newest first ↓').click();
    await expect(page.getByLabel('oldest first ↑')).toBeVisible();
    await expect(page.getByLabel('open photo')).toHaveCount(2);
  });

  test('select, delete, and undo brings them back', async ({ page }) => {
    await twoPhotos(page);
    await page.getByLabel('close camera').click();
    await page.getByLabel('open your gallery').click();

    await page.getByLabel('select photos').click();
    await page.getByLabel('select', { exact: true }).first().click();
    await page.getByLabel('select', { exact: true }).first().click();
    await expect(page.getByText('2 picked')).toBeVisible();
    await page.getByLabel('delete selected').click();
    await expect(page.getByText('delete 2 photos?')).toBeVisible();
    await page.getByRole('button', { name: 'delete', exact: true }).last().click();

    await expect(page.getByText('poof! deleted')).toBeVisible();
    await expect(page.getByLabel('open photo')).toHaveCount(0);
    await page.getByLabel('undo delete').click();
    await expect(page.getByLabel('open photo')).toHaveCount(2);
    await expect.poll(async () => (await storedGallery(page)).length).toBe(2);
  });

  test('download all gives a zip', async ({ page }) => {
    await twoPhotos(page);
    await page.getByLabel('close camera').click();
    await page.getByLabel('open your gallery').click();
    const download = page.waitForEvent('download');
    await page.getByLabel('download all').click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^mochicam-photos-.*\.zip$/);
    const fs = await import('node:fs');
    const bytes = fs.readFileSync((await file.path())!);
    expect(bytes.subarray(0, 4).toString('hex')).toBe('504b0304'); // zip magic number
    expect(bytes.length).toBeGreaterThan(10_000);
  });

  test('decorating adds stickers to the saved photo', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeSingle(page);
    const before = (await storedGallery(page))[0].uri;
    await page.getByLabel('close camera').click();
    await page.getByLabel('open your gallery').click();
    await page.getByLabel('open photo').click();
    await page.getByLabel('decorate photo').click();
    await page.getByLabel('add 💖 sticker').click();
    await page.getByRole('button', { name: 'done ♡' }).click();
    await expect.poll(async () => (await storedGallery(page))[0].uri).not.toBe(before);
  });
});

test.describe('settings', () => {
  test('default countdown and sound are remembered', async ({ page }) => {
    await onboard(page);
    await page.getByLabel('settings').click();
    await expect(page.getByText('settings', { exact: true })).toBeVisible();

    await page.getByLabel('no countdown').click();
    const sounds = page.getByRole('switch', { name: 'sounds' });
    await expect(sounds).toHaveAttribute('aria-checked', 'true');
    await sounds.click();
    await expect(sounds).toHaveAttribute('aria-checked', 'false');

    await page.reload();
    await expect(page.getByRole('switch', { name: 'sounds' })).toHaveAttribute('aria-checked', 'false', {
      timeout: 20_000,
    });
    await expect(page.getByText('off', { exact: true }).first()).toBeVisible();

    await page.goto('/camera');
    await expect(page.getByLabel('timer off')).toBeVisible({ timeout: 20_000 });
  });

  test('mochi\'s tummy and clear all', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeSingle(page);
    await page.getByLabel('close camera').click();
    await page.getByLabel('settings').click();
    await expect(page.getByText("mochi's tummy")).toBeVisible();
    await expect(page.getByText(/MB of photos/)).toBeVisible();
    await page.getByRole('button', { name: 'clear all' }).click();
    await expect(page.getByText('clear every photo?')).toBeVisible();
    await page.getByRole('button', { name: 'clear all' }).last().click();
    await expect.poll(async () => (await storedGallery(page)).length).toBe(0);
  });
});

test.describe('animal face filters', () => {
  test('loads the face model from the site itself and still saves the photo', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!['localhost', ''].includes(u.hostname) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) external.push(r.url());
    });
    await onboard(page);
    await openCamera(page);
    for (const f of ['no face fx', 'bunny', 'kitty', 'bear', 'puppy', 'fox', 'panda']) {
      await expect(page.getByLabel(`${f} face filter`)).toBeVisible();
    }
    await page.getByLabel('bunny face filter').click();
    await expect(page.getByText('say cheese! face magic is on ♡')).toBeVisible({ timeout: 60_000 });

    // the fake webcam has no face, so no sticker is drawn, but the photo is taken and saved as usual
    await page.getByLabel('take photo').click();
    await expect(page.getByText('keep this one? ♡')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'save', exact: true }).click();
    const [item] = await storedGallery(page);
    expect(item.uri).toMatch(/^data:image\/jpeg/);
    expect((item as { face?: string }).face).toBe('bunny');
    expect(external).toEqual([]); // the model and wasm come from this site, never another one
  });
});
