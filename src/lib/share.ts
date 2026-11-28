import { toBlob } from '@/lib/files';

/**
 * opens the browser's share sheet when it can share files (phones), otherwise downloads the jpeg.
 * false when there's nothing to share.
 */
export async function shareImage(uri: string, what: 'photo' | 'strip'): Promise<boolean> {
  if (!uri) return false;
  const blob = await toBlob(uri);
  const file = new File([blob], `mochicam-${what}-${Date.now().toString(36)}.jpg`, { type: 'image/jpeg' });

  // the share sheet is great on phones; on a laptop a plain download is what people expect
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `my mochicam ${what} ♡` });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return true; // closed the sheet on purpose
      // anything else: fall back to a plain download
    }
  }

  saveFile(blob, file.name);
  return true;
}

function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** saves the jpeg to the device (the browser's downloads / the phone's photos). false when there's nothing to save */
export async function downloadImage(uri: string, what: 'photo' | 'strip'): Promise<boolean> {
  if (!uri) return false;
  saveFile(await toBlob(uri), `mochicam-${what}-${Date.now().toString(36)}.jpg`);
  return true;
}
