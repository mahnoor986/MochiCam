// light buzzes for the shutter, countdown ticks and saves, where the browser supports it (android chrome).
// never throws (desktop, iphone safari, etc).
const buzz = (ms: number | number[]) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // not available
  }
};

export const haptic = {
  tap: () => buzz(10),
  tick: () => buzz(5),
  saved: () => buzz([12, 40, 18]),
};
