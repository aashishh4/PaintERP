import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowLeft } from 'lucide-react-native';
import { useAppInsets } from '../utils/useAppInsets';
import { colors, spacing } from '../theme';

/**
 * Consistent corporate top navigation header for secondary/nested mobile screens.
 * - Handles Android status bar safe-area inset automatically
 * - Renders a clean, accessible back arrow button when backward navigation applies
 * - Supports optional subtitle and right action slot
 */
export default function AppHeader({
  title,
  subtitle,
  onBack,
  showBack = true,
  rightElement = null,
  backTestID = 'header-back-button',
  backgroundColor = colors.white,
}) {
  const { top } = useAppInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingTop: top + 8, backgroundColor },
      ]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="ntpAppHeaderGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#F8F4ED" />
              <Stop offset="60%" stopColor="#EFF7F2" />
              <Stop offset="100%" stopColor="#DDF2E8" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#ntpAppHeaderGrad)" />
        </Svg>
      </View>
      <View style={styles.row}>
        <View style={styles.leftSlot}>
          {showBack && typeof onBack === 'function' ? (
            <TouchableOpacity
              onPress={onBack}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              testID={backTestID}
              style={styles.backBtn}>
              <ArrowLeft size={21} color={colors.navy} strokeWidth={2.2} />
            </TouchableOpacity>
          ) : (
            <View style={styles.placeholderSlot} />
          )}
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1} ellipsizeMode="tail">
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightSlot}>
          {rightElement || <View style={styles.placeholderSlot} />}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingBottom: 10,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 42,
    gap: 10,
  },
  leftSlot: {
    minWidth: 40,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: '#E5DDD2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.1,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 1,
  },
  rightSlot: {
    minWidth: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  placeholderSlot: {
    width: 40,
    height: 40,
  },
});
