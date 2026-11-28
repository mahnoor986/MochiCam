// 2×2 grid and wide (4 across) collages, composed on a canvas from the four baked shots → jpeg data: uri.
import { stampOf } from '@/lib/dates';
import { color } from '@/theme';

export type CollageLayout = 'grid' | 'wide';

const PAD = 28;
const GAP = 20;
const CELL_W = 520;
const CELL_H = 693; // 3:4
const FOOTER = 84;
const RADIUS = 28;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not read a shot'));
    img.src = src;
  });
}

/** draws img cropped to fill the rounded box */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / s;
  const sh = h / s;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, RADIUS);
  ctx.clip();
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  ctx.restore();
}

export async function composeCollage(shots: string[], layout: CollageLayout, createdAt: number): Promise<string> {
  const imgs = await Promise.all(shots.slice(0, 4).map(loadImage));
  const cols = layout === 'grid' ? 2 : 4;
  const rows = layout === 'grid' ? 2 : 1;
  const w = PAD * 2 + cols * CELL_W + (cols - 1) * GAP;
  const h = PAD * 2 + rows * CELL_H + (rows - 1) * GAP + FOOTER;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('could not make a canvas');

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, color.pinkSoft);
  bg.addColorStop(1, color.lavSoft);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  imgs.forEach((img, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    drawCover(ctx, img, PAD + c * (CELL_W + GAP), PAD + r * (CELL_H + GAP), CELL_W, CELL_H);
  });

  ctx.fillStyle = color.plum;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 34px Fredoka_600SemiBold, sans-serif';
  ctx.fillText(`mochicam ♡  ${stampOf(createdAt)}`, w / 2, h - PAD - FOOTER / 2 + 8);

  return canvas.toDataURL('image/jpeg', 0.9);
}
