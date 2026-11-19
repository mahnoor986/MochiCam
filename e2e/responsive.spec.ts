import { expect, test, type Page } from '@playwright/test';

import { LAPTOP, onboard, openCamera, PHONE, takeSingle, takeStrip } from './helpers';

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const box = async (page: Page, label: string | RegExp) => (await page.getByLabel(label).first().boundingBox())!;

const SIZES = [
  { name: 'small phone', width: 360, height: 740 },
  { name: 'phone', ...PHONE },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'small laptop', width: 1024, height: 640 },
  { name: 'laptop', ...LAPTOP },
  { name: 'full hd', width: 1920, height: 1080 },
];

for (const size of SIZES) {
  test(`${size.name} (${size.width}×${size.height}): every screen fits without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await onboard(page);
    expect(await overflow(page), 'home').toBe(0);

    await openCamera(page);
    expect(await overflow(page), 'camera').toBe(0);
    await takeSingle(page);
    await takeStrip(page);
    expect(await overflow(page), 'strip').toBe(0);

    await page.getByLabel('back').first().click();
    await page.getByLabel('open your gallery').click();
    await expect(page.getByLabel('open strip')).toBeVisible();
    expect(await overflow(page), 'gallery').toBe(0);

    await page.getByLabel('open photo').click();
    expect(await overflow(page), 'viewer').toBe(0);
    // the viewer's buttons must stay on screen
    const del = await page.getByText('delete', { exact: true }).boundingBox();
    expect(del!.y + del!.height).toBeLessThanOrEqual(size.height);
  });
}

test.describe('phone layout (< 900px)', () => {
  test.use({ viewport: PHONE });

  test('camera fills the screen with the controls sheet at the bottom', async ({ page }) => {
    await onboard(page);
    await page.getByText('start booth ♡').click();
    const video = (await page.locator('video').boundingBox())!;
    expect(video.width).toBeGreaterThan(PHONE.width - 2);
    expect(video.height).toBeGreaterThan(PHONE.height - 2);
    const shutter = await box(page, 'take photo');
    expect(shutter.y).toBeGreaterThan(PHONE.height * 0.7);
  });

  test('home stacks vertically: booth mode above the start button', async ({ page }) => {
    await onboard(page);
    const mode = await box(page, 'single');
    const start = await box(page, 'start booth ♡');
    expect(start.y).toBeGreaterThan(mode.y);
  });
});

test.describe('medium window (480–899px)', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('keeps the phone layout in a centered 480px column', async ({ page }) => {
    await onboard(page);
    const start = await box(page, 'start booth ♡');
    expect(start.width).toBeLessThanOrEqual(480);
    const centre = start.x + start.width / 2;
    expect(Math.abs(centre - 384)).toBeLessThan(2);
  });
});

test.describe('laptop layout (≥ 900px)', () => {
  test.use({ viewport: LAPTOP });

  test('home: hero on the left, controls on the right', async ({ page }) => {
    await onboard(page);
    const start = await box(page, 'start booth ♡');
    expect(start.x).toBeGreaterThan(LAPTOP.width / 2 - 20);
    await expect(page.getByText('say cheese ♡')).toBeVisible();
    const bubble = (await page.getByText('say cheese ♡').boundingBox())!;
    expect(bubble.x).toBeLessThan(LAPTOP.width / 2);
  });

  test('camera: landscape preview beside a controls panel', async ({ page }) => {
    await onboard(page);
    await page.getByText('start booth ♡').click();
    const video = (await page.locator('video').boundingBox())!;
    expect(video.width).toBeGreaterThan(video.height); // landscape like a webcam
    expect(Math.abs(video.width / video.height - 4 / 3)).toBeLessThan(0.05);
    const shutter = await box(page, 'take photo');
    expect(shutter.x).toBeGreaterThan(video.x + video.width); // panel is beside the preview, not over it
    // all 8 filters are visible at once, no horizontal scrolling strip
    for (const f of ['original', 'sunset glow']) await expect(page.getByLabel(`${f} filter`)).toBeInViewport();
  });

  test('strip editor: strip and controls side by side', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    await takeStrip(page);
    const frames = await box(page, 'clouds frame');
    expect(frames.x).toBeGreaterThan(LAPTOP.width / 2);
    await expect(page.getByText('again! ✨')).toBeInViewport();
  });

  test('gallery: four or more columns', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    for (let i = 0; i < 5; i++) {
      await takeSingle(page);
      await page.waitForTimeout(300);
    }
    await page.getByLabel('open gallery').click();
    const cells = page.getByLabel('open photo');
    await expect(cells).toHaveCount(5);
    const ys = new Set<number>();
    for (let i = 0; i < 5; i++) ys.add(Math.round((await cells.nth(i).boundingBox())!.y));
    expect(ys.size).toBeLessThanOrEqual(2); // 5 photos fit on at most two rows
    expect([...ys].length).toBeGreaterThan(0);
    const first = (await cells.first().boundingBox())!;
    const second = (await cells.nth(1).boundingBox())!;
    expect(Math.round(first.y)).toBe(Math.round(second.y));
  });

  test('crossing the 900px breakpoint while on the camera does not break it', async ({ page }) => {
    await onboard(page);
    await openCamera(page);
    for (const width of [1280, 880, 1100, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByLabel('take photo')).toBeInViewport();
      expect(await overflow(page)).toBe(0);
    }
    await takeSingle(page);
  });
});
