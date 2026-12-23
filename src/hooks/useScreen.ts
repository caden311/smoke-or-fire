import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Sizes are drawn for a 390x844 phone. `s` scales them to the actual screen. */
export function useScreen() {
  const { width: windowWidth, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // On desktop and tablets the game stays a phone-shaped column.
  const width = Math.min(windowWidth, Math.max(390, Math.round(height * 0.62)));
  const scale = Math.min(1.5, Math.max(0.72, Math.min(width / 390, height / 844)));
  const s = (size: number) => Math.round(size * scale);

  return {
    width,
    height,
    s,
    /** Body text never drops below its drawn size by more than a point or two. */
    fs: (size: number) => Math.max(Math.min(size, 15), s(size)),
    top: Math.max(insets.top, s(20)),
    bottom: Math.max(insets.bottom, s(24)),
    pad: s(24),
  };
}

/** Largest display size, up to `max`, that keeps `text` on one line in `width`. */
export function fitDisplay(text: string, max: number, width: number) {
  return Math.min(max, Math.floor(width / (Math.max(text.length, 1) * 0.53)));
}
