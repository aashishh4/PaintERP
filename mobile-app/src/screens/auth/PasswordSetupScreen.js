import React, { useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import FormField from '../../components/FormField';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import { setupPassword } from '../../services/authService';
import { BRAND } from '../../config/branding';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');

export default function PasswordSetupScreen({ route, navigation }) {
  const initialEmail = route?.params?.email || '';
  const initialToken = route?.params?.token || '';

  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function handleSetupPassword() {
    setError('');

    if (!token.trim()) {
      setError('Please enter your one-time password setup token.');
      return;
    }

    if (!newPassword) {
      setError('Please enter a new password.');
      return;
    }

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-check.');
      return;
    }

    setLoading(true);
    try {
      await setupPassword({
        email: email.trim().toLowerCase() || undefined,
        token: token.trim(),
        newPassword,
      });
      setSuccess(true);
    } catch (err) {
      setError(
        err.message ||
          'Failed to setup password. The token may be expired or invalid.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <AppHeader
        title="Set Up Password"
        onBack={() =>
          navigation.canGoBack()
            ? navigation.goBack()
            : navigation.navigate('Login')
        }
      />
      <KeyboardAwareContainer
        style={styles.flex}
        contentContainerStyle={styles.content}>
        {/* Brand Header */}
        <View style={styles.brandRow}>
          <View style={styles.brandLogoFrame}>
            <Image
              source={LOGO_SOURCE}
              style={styles.brandLogoImage}
              resizeMode="contain"
              accessibilityLabel="Nature Tree Paints Logo"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandName}>{BRAND.legalEntity}</Text>
            <Text style={styles.brandCaption}>SECURITY & ACCESS</Text>
          </View>
        </View>

        {success ? (
          <View style={styles.successCard}>
            <View style={styles.successIconCircle}>
              <CheckCircle2 color={colors.green} size={42} strokeWidth={2.2} />
            </View>
            <Text style={styles.successTitle}>Password Set Successfully!</Text>
            <Text style={styles.successMessage}>
              Your account has been fully activated. You can now sign in using
              your registered credentials.
            </Text>

            <View style={{ height: 20 }} />

            <PrimaryButton
              title="Sign In Now"
              onPress={() =>
                navigation.navigate('Login', {
                  prefilledEmail: email.trim(),
                })
              }
            />
          </View>
        ) : (
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <KeyRound color={colors.blue} size={28} />
            </View>

            <Text style={styles.heading}>Set Up Your Password</Text>
            <Text style={styles.subheading}>
              Activate your {BRAND.companyName} business account by configuring a secure
              password with your authorization token.
            </Text>

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <FormField
              label="Registered Email (Optional if token is unique)"
              value={email}
              onChangeText={setEmail}
              placeholder="e.g. dealer@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <FormField
              label="Setup Token / Reset Code *"
              value={token}
              onChangeText={setToken}
              placeholder="Paste token from email or admin"
              autoCapitalize="none"
            />

            <View style={styles.passwordWrapper}>
              <FormField
                label="New Password (min 6 characters) *"
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password"
                secureTextEntry={!showPassword}
              />
              <Pressable
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeToggle}>
                {showPassword ? (
                  <EyeOff color={colors.muted} size={18} />
                ) : (
                  <Eye color={colors.muted} size={18} />
                )}
              </Pressable>
            </View>

            <FormField
              label="Confirm New Password *"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm new password"
              secureTextEntry={!showPassword}
            />

            <View style={styles.hintBox}>
              <ShieldCheck color={colors.green} size={16} />
              <Text style={styles.hintText}>
                Use a strong combination of letters, numbers, and symbols.
              </Text>
            </View>

            <PrimaryButton
              title={loading ? 'Activating Account...' : 'Set Password & Activate'}
              onPress={handleSetupPassword}
              disabled={loading}
            />
          </View>
        )}
      </KeyboardAwareContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.canvas,
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginBottom: spacing.lg,
  },
  brandLogoFrame: {
    alignItems: 'center',
    backgroundColor: '#000000',
    borderColor: colors.gold,
    borderRadius: 12,
    borderWidth: 1.5,
    height: 44,
    justifyContent: 'center',
    overflow: 'hidden',
    width: 44,
  },
  brandLogoImage: {
    height: 40,
    width: 40,
  },
  brandName: {
    color: colors.navy,
    fontSize: 15,
    fontWeight: '800',
  },
  brandCaption: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    padding: spacing.lg,
  },
  iconCircle: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 28,
    height: 56,
    justifyContent: 'center',
    marginBottom: 16,
    width: 56,
  },
  heading: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  subheading: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 18,
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
    padding: 12,
  },
  errorText: {
    color: colors.red,
    fontSize: 13,
    fontWeight: '600',
  },
  passwordWrapper: {
    position: 'relative',
  },
  eyeToggle: {
    bottom: 22,
    position: 'absolute',
    right: 12,
    zIndex: 10,
  },
  hintBox: {
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 20,
    marginTop: 4,
    padding: 10,
  },
  hintText: {
    color: '#166534',
    flex: 1,
    fontSize: 12,
  },
  successCard: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#BBF7D0',
    borderRadius: 18,
    borderWidth: 1.5,
    padding: spacing.xl,
  },
  successIconCircle: {
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    borderRadius: 36,
    height: 72,
    justifyContent: 'center',
    marginBottom: 16,
    width: 72,
  },
  successTitle: {
    color: '#15803D',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 8,
    textAlign: 'center',
  },
  successMessage: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
});
