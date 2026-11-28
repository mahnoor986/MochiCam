// tiny synthesized sounds (no audio files): shutter click, countdown beep, save chime.
// never throws; silent when muted or when the browser has no web audio.
let on = true;
let ctx: AudioContext | null = null;

export const setSoundOn = (v: boolean) => {
  on = v;
};

function audio(): AudioContext | null {
  if (!on) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, ms: number, opts: { type?: OscillatorType; gain?: number; delay?: number; to?: number } = {}) {
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + ms / 1000);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.15, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + ms / 1000 + 0.02);
}

export const sound = {
  /** soft countdown beep; the last one is a little higher */
  tick: (last = false) => tone(last ? 880 : 660, 120, { gain: 0.12 }),
  /** camera shutter: a short noise burst plus a tiny thunk */
  shutter: () => {
    const c = audio();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 0.06);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = 0.25;
    src.buffer = buf;
    src.connect(g).connect(c.destination);
    src.start();
    tone(180, 90, { type: 'triangle', gain: 0.12, to: 90 });
  },
  /** happy two-note chime when a photo is kept */
  saved: () => {
    tone(784, 140, { gain: 0.12 });
    tone(1175, 220, { gain: 0.12, delay: 0.11 });
  },
  /** sad little slide when something is deleted */
  poof: () => tone(420, 260, { type: 'triangle', gain: 0.1, to: 200 }),
};
