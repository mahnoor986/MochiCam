// snapshots the (offscreen, full-size) strip view into a jpeg data: uri
import { toJpeg } from 'html-to-image';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

export async function exportStripImage(ref: RefObject<ComponentRef<typeof View> | null>, _id: string): Promise<string> {
  // on react-native-web a View ref is the real DOM element
  const node = ref.current as unknown as HTMLElement | null;
  if (!node) return '';
  return toJpeg(node, { quality: 0.95, pixelRatio: 2, backgroundColor: '#FFF6F0' });
}
