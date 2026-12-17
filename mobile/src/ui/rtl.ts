import { Platform, type ViewStyle } from 'react-native';

/**
 * Logical "inline-start" offset. Native flips `start` itself once RTL is
 * forced; react-native-web does not, so map it to left/right explicitly there.
 */
export function inlineStart(value: number, isRTL: boolean): ViewStyle {
  if (Platform.OS !== 'web') return { start: value };
  return isRTL ? { right: value } : { left: value };
}
