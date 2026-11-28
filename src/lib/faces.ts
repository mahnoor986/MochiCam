// face filters: cute animal ears, noses and whiskers that follow the face.
// `faceGeo` turns MediaPipe's face landmarks into a few anchor points, and `drawFace` paints the animal on a
// canvas. the same code draws the live preview overlay and bakes the sticker into the saved photo.

export type Pt = { x: number; y: number };
type XY = [number, number];

export type FaceGeo = {
  /** top of the forehead */
  forehead: XY;
  nose: XY;
  eyeL: XY;
  eyeR: XY;
  cheekL: XY;
  cheekR: XY;
  mouthTop: XY;
  mouthBottom: XY;
  /** face width in pixels: every sticker is drawn in units of this */
  u: number;
  /** radians; 0 when the head is upright, positive when it tilts clockwise */
  roll: number;
};

export type FaceFilter = { id: string; name: string; emoji: string };

export const FACES: FaceFilter[] = [
  { id: 'none', name: 'no face fx', emoji: '✨' },
  { id: 'bunny', name: 'bunny', emoji: '🐰' },
  { id: 'kitty', name: 'kitty', emoji: '🐱' },
  { id: 'bear', name: 'bear', emoji: '🐻' },
  { id: 'puppy', name: 'puppy', emoji: '🐶' },
  { id: 'fox', name: 'fox', emoji: '🦊' },
  { id: 'panda', name: 'panda', emoji: '🐼' },
];

export const faceById = (id: string) => FACES.find((f) => f.id === id) ?? FACES[0];

// MediaPipe face mesh landmark numbers
const L = {
  forehead: 10,
  chin: 152,
  faceL: 234,
  faceR: 454,
  nose: 1,
  eyeL: [33, 133],
  eyeR: [263, 362],
  lipTop: 13,
  lipBottom: 14,
  cheekL: 205,
  cheekR: 425,
};

const dist = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a: XY, b: XY): XY => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** `map` turns a normalized landmark into pixels (the live preview needs cover-cropping and mirroring) */
export function faceGeo(lm: Pt[], map: (p: Pt) => XY): FaceGeo {
  const p = (i: number) => map(lm[i]);
  const forehead = p(L.forehead);
  const chin = p(L.chin);
  return {
    forehead,
    nose: p(L.nose),
    eyeL: mid(p(L.eyeL[0]), p(L.eyeL[1])),
    eyeR: mid(p(L.eyeR[0]), p(L.eyeR[1])),
    cheekL: p(L.cheekL),
    cheekR: p(L.cheekR),
    mouthTop: p(L.lipTop),
    mouthBottom: p(L.lipBottom),
    u: dist(p(L.faceL), p(L.faceR)),
    roll: Math.atan2(forehead[0] - chin[0], -(forehead[1] - chin[1])),
  };
}

// ---- drawing ------------------------------------------------------------------------------------------
const INK = '#6B4A5E';
const PINK = '#FFB7D5';
const PINK_DEEP = '#FF8FBF';
const SPARKLE = '#FFE07A';

/** runs `fn` in face units: origin at `p`, rotated with the head, 1 unit = face width */
function at(ctx: CanvasRenderingContext2D, p: XY, g: FaceGeo, fn: () => void) {
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(g.roll);
  ctx.scale(g.u, g.u);
  ctx.lineWidth = 0.016;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  fn();
  ctx.restore();
}

function fillStroke(ctx: CanvasRenderingContext2D, fill: string) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

function poly(ctx: CanvasRenderingContext2D, pts: XY[], fill: string) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  fillStroke(ctx, fill);
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  fillStroke(ctx, fill);
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fillStyle = SPARKLE;
  ctx.fill();
  ctx.stroke();
}

function blush(ctx: CanvasRenderingContext2D, c: XY, g: FaceGeo) {
  at(ctx, c, g, () => {
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.12);
    grad.addColorStop(0, 'rgba(255,130,175,0.55)');
    grad.addColorStop(1, 'rgba(255,130,175,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 0.12, 0, Math.PI * 2);
    ctx.fill();
  });
}

function whiskers(ctx: CanvasRenderingContext2D, g: FaceGeo) {
  at(ctx, g.nose, g, () => {
    ctx.lineWidth = 0.012;
    for (const side of [-1, 1]) {
      for (const tilt of [-0.09, 0, 0.09]) {
        ctx.beginPath();
        ctx.moveTo(side * 0.2, -0.03 + tilt * 0.2);
        ctx.lineTo(side * 0.52, -0.06 + tilt);
        ctx.stroke();
      }
    }
  });
}

function roundNose(ctx: CanvasRenderingContext2D, g: FaceGeo, fill: string, rx = 0.05, ry = 0.04) {
  at(ctx, g.nose, g, () => {
    ellipse(ctx, 0, -0.03, rx, ry, 0, fill);
    ctx.beginPath();
    ctx.arc(-rx * 0.35, -0.045, 0.011, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fill();
  });
}

const ears: Record<string, (ctx: CanvasRenderingContext2D, g: FaceGeo) => void> = {
  bunny(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.2, 0.05);
        ctx.rotate(side * 0.2);
        ctx.beginPath();
        ctx.roundRect(-0.085, -0.66, 0.17, 0.66, 0.085);
        fillStroke(ctx, '#FFFFFF');
        ctx.beginPath();
        ctx.roundRect(-0.043, -0.58, 0.086, 0.5, 0.043);
        ctx.fillStyle = PINK;
        ctx.fill();
        ctx.restore();
      }
      sparkle(ctx, 0.5, -0.32, 0.05);
    });
  },
  kitty(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) {
        poly(ctx, [[side * 0.42, 0.06], [side * 0.34, -0.36], [side * 0.08, -0.01]], '#F3E6DC');
        poly(ctx, [[side * 0.36, 0.01], [side * 0.32, -0.25], [side * 0.15, -0.02]], PINK);
      }
      sparkle(ctx, -0.55, -0.3, 0.05);
    });
  },
  bear(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) {
        ellipse(ctx, side * 0.36, -0.06, 0.12, 0.12, 0, '#C8956D');
        ellipse(ctx, side * 0.36, -0.06, 0.065, 0.065, 0, '#F2C9A8');
      }
      sparkle(ctx, 0.56, -0.28, 0.05);
    });
  },
  puppy(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.5, 0.2);
        ctx.rotate(side * 0.18);
        ellipse(ctx, 0, 0, 0.1, 0.25, 0, '#B98560');
        ctx.restore();
      }
      sparkle(ctx, 0.5, -0.3, 0.05);
    });
  },
  fox(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) {
        poly(ctx, [[side * 0.44, 0.06], [side * 0.36, -0.5], [side * 0.1, -0.01]], '#FF9A52');
        poly(ctx, [[side * 0.37, 0.01], [side * 0.34, -0.3], [side * 0.17, -0.02]], '#FFF1E0');
        poly(ctx, [[side * 0.36, -0.5], [side * 0.34, -0.38], [side * 0.4, -0.4]], '#6B4A5E');
      }
      sparkle(ctx, 0.6, -0.2, 0.05);
    });
  },
  panda(ctx, g) {
    at(ctx, g.forehead, g, () => {
      for (const side of [-1, 1]) ellipse(ctx, side * 0.36, -0.08, 0.125, 0.125, 0, '#3A2A35');
      sparkle(ctx, 0.58, -0.3, 0.05);
    });
  },
};

const features: Record<string, (ctx: CanvasRenderingContext2D, g: FaceGeo) => void> = {
  bunny(ctx, g) {
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    roundNose(ctx, g, PINK_DEEP, 0.045, 0.035);
  },
  kitty(ctx, g) {
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    whiskers(ctx, g);
    roundNose(ctx, g, PINK_DEEP, 0.045, 0.034);
  },
  bear(ctx, g) {
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    roundNose(ctx, g, '#6B4A5E', 0.055, 0.042);
  },
  puppy(ctx, g) {
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    // a little tongue when the mouth is open
    if (Math.hypot(g.mouthTop[0] - g.mouthBottom[0], g.mouthTop[1] - g.mouthBottom[1]) / g.u > 0.05) {
      at(ctx, g.mouthBottom, g, () => {
        ctx.beginPath();
        ctx.roundRect(-0.045, -0.02, 0.09, 0.12, 0.045);
        fillStroke(ctx, PINK_DEEP);
      });
    }
    roundNose(ctx, g, '#3A2A35', 0.06, 0.045);
  },
  fox(ctx, g) {
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    whiskers(ctx, g);
    roundNose(ctx, g, '#3A2A35', 0.04, 0.032);
  },
  panda(ctx, g) {
    // soft dark patches around the eyes
    for (const [c, side] of [[g.eyeL, -1], [g.eyeR, 1]] as const) {
      at(ctx, c, g, () => {
        ctx.save();
        ctx.rotate(side * -0.35);
        ctx.fillStyle = 'rgba(58,42,53,0.62)';
        ctx.beginPath();
        ctx.ellipse(0, 0.01, 0.075, 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }
    blush(ctx, g.cheekL, g);
    blush(ctx, g.cheekR, g);
    roundNose(ctx, g, '#3A2A35', 0.05, 0.038);
  },
};

/** paints the animal for `id` (does nothing for 'none' or an unknown id) */
export function drawFace(ctx: CanvasRenderingContext2D, id: string, g: FaceGeo) {
  if (!ears[id]) return;
  ctx.save();
  features[id](ctx, g);
  ears[id](ctx, g);
  ctx.restore();
}
