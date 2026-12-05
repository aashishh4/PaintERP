import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { useAppInsets } from '../utils/useAppInsets';
import { colors } from '../theme';

const LOGO_SOURCE = require('../assets/logo.jpg');

export default function ScreenMessage({
  title,
  subtitle,
  message,
  loading = false,
  showLogo = false,
}) {
  const { top, bottom } = useAppInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingTop: top + 20, paddingBottom: bottom + 20 },
      ]}>
      {showLogo ? (
        <View style={styles.logoFrame}>
          <Image
            source={LOGO_SOURCE}
            style={styles.logoImage}
            resizeMode="contain"
            accessibilityLabel="Nature Tree Paints Logo"
          />
        </View>
      ) : null}
      {loading ? (
        <ActivityIndicator
          color={colors.blue}
          size="large"
          style={showLogo ? styles.spinner : null}
        />
      ) : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    backgroundColor: colors.canvas,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  logoFrame: {
    width: 96,
    height: 96,
    borderRadius: 22,
    backgroundColor: '#000000',
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 16,
  },
  logoImage: {
    width: 90,
    height: 90,
  },
  spinner: {
    marginBottom: 4,
  },
  title: {
    color: colors.navy,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'center',
  },
  subtitle: {
    color: colors.goldDark,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'center',
  },
  message: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
});
