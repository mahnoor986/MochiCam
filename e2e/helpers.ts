import { expect, type Page } from '@playwright/test';

export const PHONE = { width: 390, height: 844 };
export const LAPTOP = { width: 1280, height: 800 };

/** splash → camera permission → name → home */
export async function onboard(page: Page, name = 'Mahnoor') {
  await page.goto('/');
  await page.getByText('next ♡').click({ timeout: 20_000 });
  await page.locator('input').first().fill(name);
  await page.getByText("that's me! ✨").click();
  await expect(page.getByText('start booth ♡')).toBeVisible();
}

/** turns the countdown off so captures are quick */
export async function timerOff(page: Page) {
  for (let i = 0; i < 4; i++) {
    const label = await page.getByLabel(/^timer/).first().getAttribute('aria-label');
    if (label === 'timer off') return;
    await page.getByLabel(/^timer/).first().click();
  }
}

export async function openCamera(page: Page) {
  await page.getByText('start booth ♡').click();
  await expect(page.getByLabel('take photo')).toBeVisible();
  await timerOff(page);
}

/** takes a single photo, answers "keep this one?" with save, and waits for it to be saved */
export async function takeSingle(page: Page) {
  await page.getByLabel('take photo').click();
  await expect(page.getByText('keep this one? ♡')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'save', exact: true }).click();
  await expect(page.getByText('saved to your gallery!')).toBeVisible();
}

/** from single mode: switches to 4-cut, takes the four shots and waits at the "keep these?" card */
export async function shootStrip(page: Page) {
  await page.getByLabel('switch booth mode').click();
  await expect(page.getByText('0/4')).toBeVisible();
  await page.getByLabel('take photo').click();
  await expect(page.getByText('keep these? ♡')).toBeVisible({ timeout: 30_000 });
}

/** switches to 4-cut, takes the four shots, keeps them as a strip and lands on the strip screen */
export async function takeStrip(page: Page) {
  await shootStrip(page);
  await page.getByRole('button', { name: 'keep as a strip' }).click();
  await expect(page.getByText('your strip!')).toBeVisible({ timeout: 30_000 });
}

export type StoredItem = { id: string; type: string; uri: string; filter: string; frame: string | null; caption: string };

/** the gallery index as stored in IndexedDB */
export async function storedGallery(page: Page): Promise<StoredItem[]> {
  return page.evaluate(async () => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const q = indexedDB.open('mochicam');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const raw: string | undefined = await new Promise((res) => {
      const q = db.transaction('kv').objectStore('kv').get('mochicam:e2e:gallery');
      q.onsuccess = () => res(q.result);
    });
    db.close();
    return JSON.parse(raw ?? '[]');
  });
}

/** [r, g, b] of one pixel of a data: image */
export async function pixelOf(page: Page, uri: string, x: number, y: number): Promise<number[]> {
  return page.evaluate(
    async ([src, px, py]) => {
      const img = new Image();
      img.src = src as string;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return Array.from(g.getImageData(px as number, py as number, 1, 1).data).slice(0, 3);
    },
    [uri, x, y] as const,
  );
}
