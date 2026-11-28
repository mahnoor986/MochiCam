// loads MediaPipe's face landmarker lazily (the model and wasm are served by the site itself, from public/mediapipe)
// and finds the face in a video frame or a photo. nothing here ever leaves the browser.
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import Constants from 'expo-constants';

import type { Pt } from '@/lib/faces';

// GitHub Pages serves the site under a sub-path; app.config.js passes it along as extra.baseUrl
const base = ((Constants.expoConfig?.extra as { baseUrl?: string } | undefined)?.baseUrl ?? '').replace(/\/$/, '');
const url = (path: string) => `${base}/mediapipe/${path}`;

type Tasks = typeof import('@mediapipe/tasks-vision');
// a real import() that Metro doesn't try to rewrite
const importModule = new Function('u', 'return import(u)') as (u: string) => Promise<Tasks>;
let tasks: Promise<{ lib: Tasks; fileset: Awaited<ReturnType<Tasks['FilesetResolver']['forVisionTasks']>> }> | null = null;

function loadTasks() {
  tasks ??= (async () => {
    // loaded from the site's own files at runtime: Metro can't bundle the library, and this keeps ~150 KB out of the
    // main download until someone actually picks a face filter
    const lib = await importModule(`${location.origin}${url('vision_bundle.mjs')}`);
    return { lib, fileset: await lib.FilesetResolver.forVisionTasks(url('wasm')) };
  })().catch((e) => {
    tasks = null; // allow another try later
    throw e;
  });
  return tasks;
}

async function create(runningMode: 'VIDEO' | 'IMAGE') {
  const { lib, fileset } = await loadTasks();
  const make = (delegate: 'GPU' | 'CPU') =>
    lib.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: url('face_landmarker.task'), delegate },
      runningMode,
      numFaces: 1,
    });
  try {
    return await make('GPU');
  } catch {
    return make('CPU'); // no WebGL: slower, but it works
  }
}

let live: Promise<FaceLandmarker> | null = null;
let still: Promise<FaceLandmarker> | null = null;

const retryable = (p: Promise<FaceLandmarker>, reset: () => void) => p.catch((e) => {
  reset();
  throw e;
});

/** for the live camera preview */
export const liveLandmarker = () => (live ??= retryable(create('VIDEO'), () => (live = null)));

/** for photos that were already taken */
export const photoLandmarker = () => (still ??= retryable(create('IMAGE'), () => (still = null)));

/** the 478 landmarks of the first face in the image, or null when there's no face */
export async function findFace(img: HTMLCanvasElement | HTMLImageElement): Promise<Pt[] | null> {
  const lm = await photoLandmarker();
  return lm.detect(img).faceLandmarks[0] ?? null;
}
