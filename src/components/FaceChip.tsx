// a round emoji chip for one animal face filter (the row above the color filters in the booth)
import { StyleSheet, Text, View } from 'react-native';

import { Squishable } from '@/components/Squishable';
import type { FaceFilter } from '@/lib/faces';
import { color, radius, shadow, type } from '@/theme';

type Props = { face: FaceFilter; selected: boolean; onPress: () => void };

export const FACE_CHIP_WIDTH = 56;

export function FaceChip({ face, selected, onPress }: Props) {
  return (
    <Squishable
      onPress={onPress}
      style={styles.chip}
      accessibilityRole="button"
      accessibilityLabel={`${face.name} face filter`}
      accessibilityState={{ selected }}
    >
      <View style={[styles.ring, selected && styles.ringOn]}>
        <View style={styles.inner}>
          <Text style={styles.emoji}>{face.emoji}</Text>
        </View>
      </View>
      <Text style={[styles.label, selected && { color: color.plum }]} numberOfLines={1}>
        {face.name}
      </Text>
    </Squishable>
  );
}

const styles = StyleSheet.create({
  chip: { width: FACE_CHIP_WIDTH, alignItems: 'center', gap: 3 },
  ring: { width: 44, height: 44, borderRadius: radius.pill, padding: 3 },
  ringOn: { backgroundColor: color.pinkDeep, boxShadow: shadow.glow },
  inner: {
    flex: 1,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: color.white,
    backgroundColor: color.pinkSoft,
  },
  emoji: { fontSize: 18, lineHeight: 22, includeFontPadding: false },
  label: { ...type.micro, lineHeight: 13, textAlign: 'center', color: color.plumSoft },
});
