import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { RefreshCw } from 'lucide-react-native';
import FormField from '../../components/FormField';
import PrimaryButton from '../../components/PrimaryButton';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import { useAuth } from '../../auth/AuthContext';
import {
  isMobileSellerProfile,
  login,
  loginWithGoogleMall,
} from '../../services/authService';
import { requestGoogleIdToken } from '../../services/googleAuthService';
import { getActiveBaseUrl, verifyBackendHealth } from '../../services/apiClient';
import { BRAND } from '../../config/branding';
import { useAppInsets } from '../../utils/useAppInsets';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');

export default function LoginScreen({ route, navigation }) {
  const { top, bottom } = useAppInsets();
  const { acceptSession, startupError } = useAuth();
  const [email, setEmail] = useState(route?.params?.prefilledEmail || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(startupError);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    verifyBackendHealth().then(res => {
      if (!res.connected && !startupError) {
        console.log('[LoginScreen] Initial health probe:', res.message);
      }
    });
  }, [startupError]);

  async function handleRetryConnection() {
    setError('Testing connection to PaintERP backend...');
    const result = await verifyBackendHealth();
    if (result.connected) {
      setError('');
    } else {
      setError(result.message);
    }
  }

  async function handleLogin() {
    setError('');
    const cleanInput = email.trim();
    if (!cleanInput) {
      setError('Please enter your mobile number or email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      if (!getActiveBaseUrl()) {
        const health = await verifyBackendHealth();
        if (!health.connected && !getActiveBaseUrl()) {
          throw new Error(
            health.message ||
              'Cannot reach PaintERP server. Check your connection or PC LAN IP.',
          );
        }
      }

      const session = await login({ email: cleanInput, password, clientType: 'mobile' });
      if (!isMobileSellerProfile(session)) {
        throw new Error(
          'PaintERP Mobile is only for approved distributors and dealers. Company admins should use the Web Admin Panel.',
        );
      }
      await acceptSession(session);
    } catch (loginError) {
      const isNetErr =
        !loginError.response &&
        (loginError.message?.includes('Network Error') ||
          loginError.message?.includes('Cannot connect'));
      if (isNetErr) {
        const activeUrl = getActiveBaseUrl();
        setError(
          `Network Error: Cannot connect to backend at ${activeUrl || 'configured URL'}.\n` +
            '• Emulator: Use 10.0.2.2:5000\n' +
            '• USB Device: Run "adb reverse tcp:5000 tcp:5000"\n' +
            '• Wi-Fi Device: Check PC LAN IP and Windows Firewall',
        );
      } else {
        setError(
          loginError?.response?.data?.message ||
            loginError.message ||
            'Login failed. Please check your credentials.',
        );
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    try {
      const { cancelled, idToken } = await requestGoogleIdToken();
      if (cancelled || !idToken) {
        return;
      }

      if (!getActiveBaseUrl()) {
        const health = await verifyBackendHealth();
        if (!health.connected && !getActiveBaseUrl()) {
          throw new Error(
            health.message ||
              'Cannot reach PaintERP server. Check your connection or PC LAN IP.',
          );
        }
      }

      const session = await loginWithGoogleMall(idToken);
      if (!isMobileSellerProfile(session)) {
        throw new Error(
          'PaintERP Mobile is only for approved distributors and dealers. Company admins should use the Web Admin Panel.',
        );
      }
      await acceptSession(session);
    } catch (googleError) {
      const isNetErr =
        !googleError.response &&
        (googleError.message?.includes('Network Error') ||
          googleError.message?.includes('Cannot connect'));
      if (isNetErr) {
        const activeUrl = getActiveBaseUrl();
        setError(
          `Network Error: Cannot connect to backend at ${activeUrl || 'configured URL'}.`,
        );
      } else {
        setError(
          googleError?.response?.data?.message ||
            googleError.message ||
            'Google Sign-In failed. Please try again.',
        );
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <KeyboardAwareContainer
      style={styles.flex}
      contentContainerStyle={[
        styles.content,
        { paddingTop: top + 12, paddingBottom: Math.max(bottom, 16) + 24 },
      ]}>
      {/* Nature Tree Official Brand Header */}
      <View style={styles.brandPanel}>
        <View style={styles.logoCard}>
          <Image
            source={LOGO_SOURCE}
            style={styles.logoImage}
            resizeMode="contain"
            accessibilityLabel="Nature Tree Paints Logo"
          />
        </View>
        <Text style={styles.brandTitle}>{BRAND.companyName}</Text>
        <Text style={styles.brandTagline}>{BRAND.tagline}</Text>
        <View style={styles.brandPill}>
          <View style={styles.brandPillDot} />
          <Text style={styles.brandPillText}>{BRAND.subTagline}</Text>
        </View>
      </View>

      {/* Login Form Card */}
      <View style={styles.card}>
        <Text style={styles.heading}>Welcome Back</Text>
        <Text style={styles.subheading}>Sign in to your account</Text>

        <View style={styles.form}>
          <FormField
            label="Email or Mobile Number"
            value={email}
            onChangeText={setEmail}
            placeholder="e.g. 9876543210 or name@business.com"
            keyboardType="default"
            autoComplete="username"
            textContentType="username"
          />
          <FormField
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Enter your password"
            secureTextEntry
            showPasswordToggle
            autoComplete="password"
            textContentType="password"
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('ForgotPassword')}
            style={styles.forgot}>
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>

          {error ? (
            <View style={styles.errorWrap}>
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
              {error.includes('Network') ||
              error.includes('reach') ||
              error.includes('timed out') ||
              error.includes('Cannot connect') ? (
                <Pressable
                  onPress={handleRetryConnection}
                  style={styles.reconnectButton}>
                  <RefreshCw color={colors.blue} size={14} />
                  <Text style={styles.reconnectText}>
                    Test / Reconnect Server
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <PrimaryButton
            title="Sign In"
            onPress={handleLogin}
            loading={loading}
          />

          <View style={styles.orDividerRow}>
            <View style={styles.orDividerLine} />
            <Text style={styles.orDividerText}>OR</Text>
            <View style={styles.orDividerLine} />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue with Google"
            testID="login-google-button"
            disabled={loading || googleLoading}
            onPress={handleGoogleLogin}
            style={({ pressed }) => [
              styles.googleBtn,
              (pressed || loading || googleLoading) && styles.googleBtnPressed,
            ]}>
            {googleLoading ? (
              <ActivityIndicator size="small" color={colors.navy} />
            ) : (
              <>
                <View style={styles.googleBadge}>
                  <Text style={styles.googleBadgeText}>G</Text>
                </View>
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </>
            )}
          </Pressable>

          <View style={styles.buttonSpacer} />

          <PrimaryButton
            title="Create a Business Account"
            variant="secondary"
            onPress={() => navigation.navigate('Register')}
            testID="login-create-account"
          />
        </View>

        <View style={styles.helperLinks}>
          <View style={styles.helperRow}>
            <Text style={styles.muted}>Already applied? </Text>
            <Pressable onPress={() => navigation.navigate('CheckStatus')}>
              <Text style={styles.link}>Track Application Status</Text>
            </Pressable>
          </View>
          <View style={styles.helperRow}>
            <Text style={styles.muted}>Have setup token? </Text>
            <Pressable
              onPress={() =>
                navigation.navigate('PasswordSetup', { email: email.trim() })
              }>
              <Text style={[styles.link, styles.setupLink]}>Set Up Password</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAwareContainer>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.canvas },
  content: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: spacing.lg,
  },
  brandPanel: {
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  logoCard: {
    width: 84,
    height: 84,
    borderRadius: 20,
    backgroundColor: '#000000',
    borderWidth: 2.5,
    borderColor: colors.gold,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    elevation: 8,
    shadowColor: colors.goldDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  logoImage: {
    width: 80,
    height: 80,
  },
  brandTitle: {
    color: colors.navy,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  brandTagline: {
    color: colors.goldDark,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
    letterSpacing: 0.3,
    textAlign: 'center',
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.goldBadge,
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginTop: 9,
    gap: 6,
  },
  brandPillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.goldDark,
  },
  brandPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.goldDark,
    letterSpacing: 0.3,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    padding: spacing.lg,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  heading: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  subheading: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  form: { marginTop: spacing.md },
  buttonSpacer: { height: 10 },
  orDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
    gap: 10,
  },
  orDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  orDividerText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.borderDark,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  googleBtnPressed: {
    opacity: 0.72,
  },
  googleBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBadgeText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '900',
  },
  googleBtnText: {
    color: colors.navy,
    fontSize: 14.5,
    fontWeight: '700',
  },
  forgot: { alignSelf: 'flex-end', marginBottom: spacing.md, marginTop: -4 },
  link: { color: colors.blue, fontSize: 13, fontWeight: '700' },
  setupLink: { color: colors.goldDark, fontWeight: '800' },
  errorWrap: { marginBottom: 12 },
  error: {
    backgroundColor: colors.redSoft,
    borderRadius: 10,
    color: colors.red,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: spacing.sm,
    padding: 11,
  },
  reconnectButton: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 6,
    paddingVertical: 7,
  },
  reconnectText: { color: colors.blue, fontSize: 12, fontWeight: '700' },
  helperLinks: {
    marginTop: spacing.md,
    gap: 10,
  },
  helperRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  muted: { color: colors.muted, fontSize: 13 },
});
