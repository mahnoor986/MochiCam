// "poof! deleted" with a crying mochi and an undo button; goes away on its own after a few seconds.
// render it conditionally and give it a new `key` for each delete.
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Mochi } from '@/components/Mochi';
import { Squishable } from '@/components/Squishable';
import { color, radius, shadow, type } from '@/theme';

const HOLD_MS = 6000;

type Props = { count: number; onUndo: () => void; onDone: () => void };

export function UndoBar({ count, onUndo, onDone }: Props) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const t = setTimeout(onDone, HOLD_MS);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 16 }]}>
      <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={styles.bar}>
        <Mochi size={52} mood="sad" style={styles.mochi} />
        <View style={styles.text}>
          <Text style={styles.title}>poof! deleted</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {count === 1 ? 'mochi is crying…' : `${count} gone, mochi is crying…`}
          </Text>
        </View>
        <Squishable onPress={onUndo} accessibilityRole="button" accessibilityLabel="undo delete" style={styles.btn}>
          <Text style={styles.btnText}>undo</Text>
        </Squishable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  bar: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: radius.card,
    backgroundColor: color.white,
    boxShadow: shadow.lift,
  },
  mochi: { marginTop: -2 },
  text: { flex: 1, minWidth: 0 },
  title: { ...type.heading, fontSize: 17, lineHeight: 20, color: color.plum },
  sub: { ...type.caption, color: color.plumSoft },
  btn: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.pink,
  },
  btnText: { ...type.button, fontSize: 16, lineHeight: 20, color: color.plum, includeFontPadding: false },
});
