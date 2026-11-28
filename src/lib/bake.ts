// bakes a filter into a captured photo on a canvas (color matrix + tint) and returns a jpeg data: uri,
// small enough to keep many of them in the browser's storage.
import { findFace } from '@/lib/faceTracker';
import { drawFace, faceGeo } from '@/lib/faces';
import { filterById } from '@/lib/filters';

const MAX_EDGE = 1280;
const QUALITY = 0.88;

/** css-style gradient line for `angle` across a w×h box */
function gradientPoints(angle: number, w: number, h: number) {
  const a = (angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x0: w / 2 - dx * half, y0: h / 2 - dy * half, x1: w / 2 + dx * half, y1: h / 2 + dy * half };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('could not read the photo'));
    img.src = src;
  });
}

/** 4×5 matrix (translations 0..1) over rgba 0..255 pixels; canvas clamps the results */
function applyMatrix(ctx: CanvasRenderingContext2D, w: number, h: number, m: number[]) {
  const data = ctx.getImageData(0, 0, w, h);
  const p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i];
    const g = p[i + 1];
    const b = p[i + 2];
    p[i] = m[0] * r + m[1] * g + m[2] * b + m[4] * 255;
    p[i + 1] = m[5] * r + m[6] * g + m[7] * b + m[9] * 255;
    p[i + 2] = m[10] * r + m[11] * g + m[12] * b + m[14] * 255;
  }
  ctx.putImageData(data, 0, 0);
}

/** `faceId`: an animal face filter to draw on the face that's found in the photo (see lib/faces) */
export async function bakePhoto(srcUri: string, filterId: string, _id: string, faceId = 'none'): Promise<string> {
  const filter = filterById(filterId);
  const img = await loadImage(srcUri);

  const k = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * k);
  const h = Math.round(img.naturalHeight * k);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('could not make a canvas');

  ctx.drawImage(img, 0, 0, w, h);
  // look for the face on the untouched photo; the sticker goes on after the color filter so it keeps its own colors
  let face: Awaited<ReturnType<typeof findFace>> = null;
  if (faceId !== 'none') {
    try {
      face = await findFace(canvas);
    } catch (e) {
      console.warn('[mochicam] face filter skipped', e);
    }
  }
  if (filter.matrix) applyMatrix(ctx, w, h, filter.matrix);

  if (filter.tint) {
    if (typeof filter.tint === 'string') {
      ctx.fillStyle = filter.tint;
    } else {
      const { x0, y0, x1, y1 } = gradientPoints(filter.tint.angle, w, h);
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      const last = filter.tint.colors.length - 1;
      filter.tint.colors.forEach((c, i) => grad.addColorStop(last ? i / last : 0, c));
      ctx.fillStyle = grad;
    }
    ctx.fillRect(0, 0, w, h);
  }

  if (face) drawFace(ctx, faceId, faceGeo(face, (p) => [p.x * w, p.y * h]));

  return canvas.toDataURL('image/jpeg', QUALITY);
}
