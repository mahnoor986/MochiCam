// "mochi's tummy": storage as a fun meter. mochi gets chubbier as the browser fills up with photos,
// and sad when it's nearly full.
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/Card';
import { Mochi } from '@/components/Mochi';
import { PillButton } from '@/components/PillButton';
import type { GalleryItem } from '@/lib/storage';
import { mb, tummyLine, useTummy } from '@/lib/tummy';
import { color, radius, type } from '@/theme';

type Props = { gallery: GalleryItem[]; onDownload?: () => void };

export function StorageMochi({ gallery, onDownload }: Props) {
  const { bytes, cap, pct, cloud } = useTummy(gallery);
  const nearlyFull = pct >= 0.7;
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.mochi, { transform: [{ scaleX: 1 + 0.3 * pct }, { scaleY: 1 + 0.08 * pct }] }]}>
          <Mochi size={72} mood={pct >= 0.9 ? 'sad' : pct < 0.15 ? 'sleep' : 'happy'} />
        </View>
        <View style={styles.text}>
          <Text style={[type.heading, styles.plum]}>mochi&apos;s tummy</Text>
          <Text style={[type.caption, styles.sub]}>{tummyLine(pct)}</Text>
        </View>
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}>
        <View style={[styles.fill, { width: `${Math.max(3, pct * 100)}%` }, pct >= 0.9 && styles.fillFull]} />
      </View>
      <Text style={[type.micro, styles.sub]}>
        {cloud ? `${mb(bytes)} MB of your ${mb(cap)} MB used` : `${mb(bytes)} MB of photos`} · {Math.round(pct * 100)}% full
      </Text>
      {nearlyFull && onDownload && (
        <PillButton variant="secondary" label="download a backup" onPress={onDownload} style={styles.btn} />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mochi: { width: 84, alignItems: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  plum: { color: color.plum },
  sub: { color: color.plumSoft },
  track: { height: 14, borderRadius: radius.pill, backgroundColor: color.pinkSoft, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: color.pinkDeep },
  fillFull: { backgroundColor: '#FF7AA8' },
  btn: { height: 48 },
});
