// the live face filter: a transparent canvas over the camera preview. every frame it finds the face in the
// <video> and paints the chosen animal on it, so you see the ears move with your head before you take the photo.
import { useEffect, useRef, type RefObject } from 'react';

import { liveLandmarker } from '@/lib/faceTracker';
import { drawFace, faceGeo, type Pt } from '@/lib/faces';

/** what the face filter is doing right now, so the camera screen can tell the user */
export type FaceStatus = 'off' | 'loading' | 'searching' | 'found' | 'error';

type Props = {
  faceId: string;
  /** the element holding the camera <video> (its rectangle is what the canvas covers) */
  stageRef: RefObject<unknown>;
  active: boolean;
  onStatus?: (status: FaceStatus) => void;
};

export function FaceOverlay({ faceId, stageRef, active, onStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const statusRef = useRef(onStatus);
  useEffect(() => {
    statusRef.current = onStatus;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (faceId === 'none' || !active) {
      clear();
      statusRef.current?.('off');
      return;
    }

    let stop = false;
    let raf = 0;
    let lastRun = 0;
    let current: FaceStatus = 'loading';
    let lastFaceAt = 0;
    const setStatus = (s: FaceStatus) => {
      if (s === current) return;
      current = s;
      statusRef.current?.(s);
    };
    statusRef.current?.('loading');

    liveLandmarker()
      .then((landmarker) => {
        if (stop) return;
        setStatus('searching');
        const tick = () => {
          if (stop) return;
          raf = requestAnimationFrame(tick);
          const now = performance.now();
          if (now - lastRun < 33) return; // about 30 looks a second is plenty
          const stage = stageRef.current as HTMLElement | null;
          const video = stage?.querySelector?.('video');
          if (!stage || !video || video.readyState < 2 || !video.videoWidth) return;
          lastRun = now;

          // size the canvas to the stage, sharp on high-dpi screens
          const dpr = window.devicePixelRatio || 1;
          const sr = stage.getBoundingClientRect();
          const cw = Math.round(sr.width * dpr);
          const ch = Math.round(sr.height * dpr);
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, sr.width, sr.height);

          const face = landmarker.detectForVideo(video, now).faceLandmarks[0];
          if (!face) {
            // only say "looking" after a moment without a face, so a blink doesn't flicker the message
            if (now - lastFaceAt > 700) setStatus('searching');
            return;
          }
          lastFaceAt = now;
          setStatus('found');

          // normalized video coordinates → pixels on the stage. the video is cropped to fill its box (object-fit
          // cover) and mirrored for the selfie camera, so undo both
          const vr = video.getBoundingClientRect();
          const style = getComputedStyle(video);
          const contain = style.objectFit === 'contain';
          const fit = (contain ? Math.min : Math.max)(vr.width / video.videoWidth, vr.height / video.videoHeight);
          const dw = video.videoWidth * fit;
          const dh = video.videoHeight * fit;
          const ox = vr.left - sr.left + (vr.width - dw) / 2;
          const oy = vr.top - sr.top + (vr.height - dh) / 2;
          const mirrored = style.transform.startsWith('matrix(-1');
          const map = (p: Pt): [number, number] => [ox + (mirrored ? 1 - p.x : p.x) * dw, oy + p.y * dh];

          drawFace(ctx, faceId, faceGeo(face, map));
        };
        tick();
      })
      .catch((e) => {
        console.warn('[mochicam] face filter could not start', e);
        setStatus('error');
      });

    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      clear();
    };
  }, [faceId, active, stageRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    />
  );
}
