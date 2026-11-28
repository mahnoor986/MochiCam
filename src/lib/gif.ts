// burst mode: turns the baked frames into a looping gif (forwards then back, a "boomerang") on a canvas.
import { applyPalette, GIFEncoder, quantize } from 'gifenc';

const MAX_W = 360;
const FRAME_MS = 140;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not read a frame'));
    img.src = src;
  });
}

const toDataUri = (bytes: Uint8Array<ArrayBuffer>) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([bytes], { type: 'image/gif' }));
  });

/** jpeg data: uris → one gif data: uri */
export async function encodeGif(frames: string[]): Promise<string> {
  const imgs = await Promise.all(frames.map(loadImage));
  const k = Math.min(1, MAX_W / imgs[0].naturalWidth);
  const w = Math.round(imgs[0].naturalWidth * k);
  const h = Math.round(imgs[0].naturalHeight * k);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('could not make a canvas');

  // 1 2 3 4 5 6 5 4 3 2 → loops smoothly
  const order = [...imgs, ...imgs.slice(1, -1).reverse()];
  const gif = GIFEncoder();
  for (const img of order) {
    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: FRAME_MS });
  }
  gif.finish();
  return toDataUri(new Uint8Array(gif.bytes()));
}
