import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Squishable } from '@/components/Squishable';
import { BOOTH_MODES, type BoothMode } from '@/lib/storage';
import { color, layout, radius, shadow, springEase, type } from '@/theme';

const PAD = 5;
export const MODE_LABEL: Record<BoothMode, string> = {
  single: 'single',
  four: '4-cut',
  grid: 'grid',
  wide: 'wide',
  burst: 'gif',
};

export const MODE_HINT: Record<BoothMode, string> = {
  single: 'one cute shot',
  four: '4 shots, 1 cute strip',
  grid: '4 shots, 2×2 collage',
  wide: '4 shots, 1 wide strip',
  burst: 'quick burst, looping gif',
};

type Props = { value: BoothMode; onChange: (m: BoothMode) => void };

/** pill segmented control with a sliding white thumb */
export function ModeToggle({ value, onChange }: Props) {
  const [w, setW] = useState(0);
  const half = (w - PAD * 2) / BOOTH_MODES.length;
  const idx = BOOTH_MODES.indexOf(value);
  const x = useSharedValue(idx);

  useEffect(() => {
    x.value = withTiming(idx, { duration: 380, easing: springEase });
  }, [idx, x]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * half }] }));

  return (
    <View style={styles.track} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityRole="radiogroup">
      {w > 0 && <Animated.View style={[styles.thumb, { width: half }, thumb]} />}
      {BOOTH_MODES.map((mode) => {
        const on = mode === value;
        const c = on ? color.plum : color.plumSoft;
        return (
          <Squishable
            key={mode}
            style={styles.opt}
            onPress={() => onChange(mode)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={MODE_LABEL[mode]}
          >
            <Text style={[styles.label, { color: c }]} numberOfLines={1}>
              {MODE_LABEL[mode]}
            </Text>
          </Squishable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: layout.toggle,
    padding: PAD,
    borderRadius: radius.pill,
    backgroundColor: color.pinkSoft,
    flexDirection: 'row',
  },
  thumb: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: radius.pill,
    backgroundColor: color.white,
    boxShadow: `${shadow.soft}, inset 0px -3px 0px rgba(255,183,213,0.5)`,
  },
  opt: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.pill,
  },
  label: { ...type.heading, fontSize: 15, lineHeight: 20, includeFontPadding: false },
});
