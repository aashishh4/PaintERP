import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { ArrowRight, Search } from 'lucide-react-native';
import { colors } from '../theme';

/**
 * Soft pastel mint-to-warm-cream ambient background matching Nature Tree Paints app.
 */
export function NtpAmbientBackground() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id="ntpBgBase" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#EFF7F2" />
            <Stop offset="38%" stopColor="#F7F3ED" />
            <Stop offset="100%" stopColor="#F6F1EA" />
          </SvgLinearGradient>
          <SvgRadialGradient id="ntpMintGlow" cx="85%" cy="10%" rx="65%" ry="38%">
            <Stop offset="0%" stopColor="#CBEAD9" stopOpacity="0.85" />
            <Stop offset="100%" stopColor="#CBEAD9" stopOpacity="0" />
          </SvgRadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#ntpBgBase)" />
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#ntpMintGlow)" />
      </Svg>
    </View>
  );
}

/**
 * Elevated pill search bar matching NTP home screen.
 */
export function NtpSearchPill({
  placeholder = 'Search paints, primers, emulsions, SKU...',
  onPress,
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.searchPill, pressed && styles.pressed]}>
      <Search size={19} color="#374151" strokeWidth={2.2} />
      <Text style={styles.searchPlaceholder} numberOfLines={1}>
        {placeholder}
      </Text>
    </Pressable>
  );
}

/**
 * Horizontal gradient banner card (used in the top carousel, matching NTP Categories).
 */
export function NtpGradientBannerCard({
  id,
  eyebrow,
  title,
  value,
  valueTestID,
  subtitle,
  gradientColors = ['#5B67CA', '#B558D4', '#F3AF8E'],
  icon: Icon,
  onPress,
  width = 290,
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.86}
      onPress={onPress}
      style={[styles.bannerCard, { width }]}>
      <View style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id={`grad_${id}`} x1="0%" y1="0%" x2="100%" y2="15%">
              <Stop offset="0%" stopColor={gradientColors[0]} />
              <Stop offset="52%" stopColor={gradientColors[1]} />
              <Stop offset="100%" stopColor={gradientColors[2]} />
            </SvgLinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx="20" fill={`url(#grad_${id})`} />
        </Svg>
      </View>

      <View style={styles.bannerContent}>
        <View style={styles.bannerTextCol}>
          {eyebrow ? (
            <Text style={styles.bannerEyebrow} numberOfLines={1}>
              {eyebrow}
            </Text>
          ) : null}
          <Text style={styles.bannerTitle} numberOfLines={1}>
            {title}
          </Text>
          {value !== undefined ? (
            <Text style={styles.bannerValue} testID={valueTestID} numberOfLines={1}>
              {value}
            </Text>
          ) : null}
          {subtitle ? (
            <Text style={styles.bannerSub} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        {Icon ? (
          <View style={styles.bannerIconCircle}>
            <Icon size={24} color="#FFFFFF" strokeWidth={2.2} />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

/**
 * 2x2 white action card with colorful SVG gradient border (matching NTP Specialized Services).
 */
export function NtpGradientBorderTile({
  id,
  eyebrow,
  title,
  icon: Icon,
  iconColor = '#2563EB',
  borderColors = ['#2563EB', '#06B6D4'],
  onPress,
  testID,
}) {
  return (
    <TouchableOpacity
      testID={testID}
      activeOpacity={0.82}
      onPress={onPress}
      style={styles.tileOuter}>
      <View style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id={`tileBorder_${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor={borderColors[0]} />
              <Stop offset="100%" stopColor={borderColors[1]} />
            </SvgLinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx="18" fill={`url(#tileBorder_${id})`} />
        </Svg>
      </View>
      <View style={styles.tileInner}>
        <View style={styles.tileTextCol}>
          <Text style={styles.tileEyebrow} numberOfLines={1}>
            {eyebrow}
          </Text>
          <Text style={styles.tileTitle} numberOfLines={1}>
            {title}
          </Text>
        </View>
        {Icon ? <Icon size={24} color={iconColor} strokeWidth={2.2} /> : null}
      </View>
    </TouchableOpacity>
  );
}

/**
 * Warm terracotta/gold promo banner (matching NTP bottom Marble Texture Explore banner).
 */
export function NtpPromoBanner({
  title = 'NATURE TREE CATALOG',
  subtitle = 'Paints, Primers & Pricing',
  ctaLabel = 'Explore',
  onPress,
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={styles.promoOuter}>
      <View style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <SvgLinearGradient id="ntpPromoGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#854D0E" />
              <Stop offset="55%" stopColor="#B45309" />
              <Stop offset="100%" stopColor="#D97706" />
            </SvgLinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" rx="20" fill="url(#ntpPromoGrad)" />
        </Svg>
      </View>
      <View style={styles.promoRow}>
        <View style={styles.promoTextCol}>
          <Text style={styles.promoTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.promoSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <View style={styles.promoBtn}>
          <Text style={styles.promoBtnText}>{ctaLabel}</Text>
          <ArrowRight size={14} color="#FFFFFF" strokeWidth={2.4} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 13,
    marginBottom: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: '#EFECE6',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  pressed: {
    opacity: 0.88,
  },
  searchPlaceholder: {
    flex: 1,
    color: '#6B7280',
    fontSize: 13.5,
    fontWeight: '500',
  },
  bannerCard: {
    borderRadius: 20,
    overflow: 'hidden',
    minHeight: 112,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    elevation: 4,
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
  },
  bannerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  bannerTextCol: {
    flex: 1,
  },
  bannerEyebrow: {
    color: 'rgba(255,255,255,0.86)',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  bannerValue: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
    marginTop: 2,
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  bannerIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileOuter: {
    width: '48.2%',
    borderRadius: 18,
    padding: 2.2,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
  },
  tileInner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 82,
  },
  tileTextCol: {
    flex: 1,
  },
  tileEyebrow: {
    color: '#6B7280',
    fontSize: 10.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  tileTitle: {
    color: colors.headerText,
    fontSize: 13.5,
    fontWeight: '800',
  },
  promoOuter: {
    borderRadius: 20,
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 18,
    elevation: 4,
    shadowColor: '#78350F',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
  },
  promoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  promoTextCol: {
    flex: 1,
  },
  promoTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  promoSubtitle: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  promoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  promoBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
});
