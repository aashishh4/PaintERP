import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useAppInsets } from '../utils/useAppInsets';

/**
 * Reliable keyboard-aware scroll container for Android & iOS forms.
 * Handles both native Android adjustResize and edge-to-edge/translucent StatusBar
 * devices where the root window does not shrink automatically when the keyboard opens.
 */
export default function KeyboardAwareContainer({
  children,
  scrollRef,
  contentContainerStyle,
  style,
  extraBottomPadding = 32,
  keyboardVerticalOffset = 0,
  showsVerticalScrollIndicator = false,
  ...scrollProps
}) {
  const internalScrollRef = useRef(null);
  const activeScrollRef = scrollRef || internalScrollRef;
  const { bottom } = useAppInsets();

  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const baseHeightRef = useRef(0);
  const [windowResizedByOS, setWindowResizedByOS] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, event => {
      const height = event?.endCoordinates?.height || 0;
      setKeyboardHeight(height);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      setWindowResizedByOS(false);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleLayout = event => {
    const currentHeight = event?.nativeEvent?.layout?.height || 0;
    if (keyboardHeight === 0) {
      if (currentHeight > baseHeightRef.current) {
        baseHeightRef.current = currentHeight;
      }
      setWindowResizedByOS(false);
    } else if (baseHeightRef.current > 0) {
      const shrinkDelta = baseHeightRef.current - currentHeight;
      // If Android adjustResize shrank the container by at least 60% of keyboard height,
      // avoid adding full duplicate padding.
      setWindowResizedByOS(shrinkDelta >= keyboardHeight * 0.6);
    }
  };

  // On Android edge-to-edge / translucent status bar where OS doesn't shrink the container,
  // pad the scroll content by the actual keyboard height + comfortable buffer so focused
  // inputs and the Submit button remain reachable while the keyboard is open.
  const dynamicBottomPadding =
    Platform.OS === 'android' && keyboardHeight > 0
      ? windowResizedByOS
        ? extraBottomPadding
        : keyboardHeight + extraBottomPadding
      : bottom + extraBottomPadding;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={keyboardVerticalOffset}
      onLayout={handleLayout}>
      <ScrollView
        ref={activeScrollRef}
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          contentContainerStyle,
          { paddingBottom: dynamicBottomPadding },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        showsVerticalScrollIndicator={showsVerticalScrollIndicator}
        {...scrollProps}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
});
