import { Platform, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Standard safe area insets hook for PaintERP Android & iOS screens.
 * Ensures top content never collides with status bar icons or camera cutouts,
 * and bottom content never collides with Android navigation gesture pills or button bars.
 * Includes graceful fallback for isolated test harnesses without SafeAreaProvider.
 */
export function useAppInsets() {
  try {
    const insets = useSafeAreaInsets();
    const androidStatus = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0;
    const top = Math.max(insets?.top || 0, androidStatus);
    const bottom = Math.max(insets?.bottom || 0, Platform.OS === 'android' ? 8 : 0);

    return {
      top,
      bottom,
      left: insets?.left || 0,
      right: insets?.right || 0,
      insets: insets || { top: 0, bottom: 0, left: 0, right: 0 },
    };
  } catch (_err) {
    // Graceful fallback for unit testing environments (e.g. Jest react-test-renderer)
    const androidStatus = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0;
    const bottom = Platform.OS === 'android' ? 8 : 0;
    return {
      top: androidStatus,
      bottom,
      left: 0,
      right: 0,
      insets: { top: androidStatus, bottom, left: 0, right: 0 },
    };
  }
}

export default useAppInsets;
