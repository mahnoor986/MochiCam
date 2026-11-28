// the favorite heart: outline when off, filled pink when on
import { type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { HEART_P } from '@/components/shapes';
import { Squishable } from '@/components/Squishable';
import { color, layout, radius, shadow } from '@/theme';

type Props = { on: boolean; onPress: () => void; size?: number; style?: StyleProp<ViewStyle> };

export function FavButton({ on, onPress, size = layout.iconButton, style }: Props) {
  return (
    <Squishable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={on ? 'remove from favorites' : 'add to favorites'}
      accessibilityState={{ selected: on }}
      style={[
        { width: size, height: size, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
        { backgroundColor: color.white, boxShadow: shadow.soft },
        style,
      ]}
    >
      <Svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24">
        <Path
          d={HEART_P}
          fill={on ? color.pinkDeep : 'none'}
          stroke={on ? color.pinkDeep : color.plum}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </Svg>
    </Squishable>
  );
}

/** the little heart badge on a favorited grid cell */
export function FavBadge({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" style={style as never}>
      <Path d={HEART_P} fill={color.pinkDeep} stroke={color.white} strokeWidth={2.5} strokeLinejoin="round" />
    </Svg>
  );
}
