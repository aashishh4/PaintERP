import React from 'react';
import {
  ActivityIndicator,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BRAND } from '../config/branding';
import { useAppInsets } from '../utils/useAppInsets';
import { colors, spacing } from '../theme';

const LOGO_SOURCE = require('../assets/logo.jpg');

export default function SplashScreen({
  message = 'Preparing your secure workspace...',
}) {
  const { top, bottom } = useAppInsets();

  return (
    <View
      testID="splash-screen"
      style={[
        styles.container,
        { paddingTop: top + spacing.lg, paddingBottom: bottom + spacing.lg },
      ]}>
      <StatusBar
        backgroundColor={colors.white}
        barStyle="dark-content"
        translucent
      />

      <View style={styles.centerBlock}>
        <View style={styles.logoOuterRing}>
          <View style={styles.logoFrame}>
            <Image
              source={LOGO_SOURCE}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="Nature Tree Paints Logo"
              testID="splash-logo"
            />
          </View>
        </View>

        <Text style={styles.companyName}>{BRAND.legalEntity}</Text>
        <Text style={styles.tagline}>{BRAND.tagline}</Text>

        <View style={styles.appBadge}>
          <View style={styles.appBadgeDot} />
          <Text style={styles.appBadgeText}>{BRAND.appName}</Text>
        </View>
      </View>

      <View style={styles.footerLoader}>
        <ActivityIndicator color={colors.blue} size="small" />
        {message ? <Text style={styles.loadingText}>{message}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.white,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  centerBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  logoOuterRing: {
    padding: 6,
    borderRadius: 34,
    backgroundColor: colors.goldBadge,
    borderWidth: 1.5,
    borderColor: colors.goldBorder,
    marginBottom: 22,
    elevation: 6,
    shadowColor: colors.goldDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
  },
  logoFrame: {
    width: 132,
    height: 132,
    borderRadius: 28,
    backgroundColor: '#000000',
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImage: {
    width: 124,
    height: 124,
  },
  companyName: {
    color: colors.navy,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  tagline: {
    color: colors.goldDark,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginTop: 6,
    textAlign: 'center',
  },
  appBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginTop: 14,
    gap: 6,
  },
  appBadgeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: colors.blue,
  },
  appBadgeText: {
    color: colors.blueDark,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  footerLoader: {
    alignItems: 'center',
    gap: 8,
    paddingBottom: 12,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
});
