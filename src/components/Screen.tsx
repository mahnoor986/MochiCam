// page shell: cream background, safe areas, side gutter and the "fade + 10 rise" enter animation
import type { ReactNode } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APP_MAX_WIDTH, color, motion, useLayout } from '@/theme';

const { rise, ms } = motion.screenEnter;

export const screenEnter: EntryExitAnimationFunction = () => {
  'worklet';
  const cfg = { duration: ms, easing: Easing.out(Easing.ease) };
  return {
    initialValues: { opacity: 0, transform: [{ translateY: rise }] },
    animations: { opacity: withTiming(1, cfg), transform: [{ translateY: withTiming(0, cfg) }] },
  };
};

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** extra space under the status bar / above the gesture bar */
  top?: number;
  bottom?: number;
  /** keep the content phone-sized and centered even on a wide window (forms, onboarding) */
  narrow?: boolean;
};

export function Screen({ children, style, top = 12, bottom = 12, narrow }: Props) {
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  return (
    <Animated.View
      entering={screenEnter}
      style={[
        {
          flex: 1,
          backgroundColor: color.cream,
          paddingTop: insets.top + top,
          paddingBottom: insets.bottom + bottom,
          paddingHorizontal: gutter,
        },
        narrow && { width: '100%', maxWidth: APP_MAX_WIDTH, alignSelf: 'center' },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}
