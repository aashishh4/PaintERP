import React, { useState } from 'react';
import {
  Alert,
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
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react-native';
import FormField from '../../components/FormField';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { forceChangePassword } from '../../services/authService';
import { BRAND } from '../../config/branding';
import { useAppInsets } from '../../utils/useAppInsets';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');

export default function ForceChangePasswordScreen() {
  const { top } = useAppInsets();
  const { profile, acceptSession, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const user = profile?.user || {};
  const seller = profile?.seller || {};

  const isDistributor = (user?.role || seller?.sellerType) === 'DISTRIBUTOR';
  const roleLabel = isDistributor ? 'DISTRIBUTOR' : 'DEALER';

  const hasMinLength = newPassword.length >= 6;
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  async function handleActivatePassword() {
    setError('');

    if (!newPassword) {
      setError('Please enter your new permanent password.');
      return;
    }

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please verify your entries.');
      return;
    }

    setLoading(true);
    try {
      const updatedData = await forceChangePassword(newPassword);
      // Update session in AuthContext - this unblocks RootNavigator to display Workspace
      await acceptSession({
        user: updatedData.user,
        seller: updatedData.seller || seller,
        token: updatedData.token,
      });
    } catch (err) {
      setError(
        err.message ||
          'Failed to update password. Please check your network connection and try again.',
      );
    } finally {
      setLoading(false);
    }
  }

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out without completing password setup?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await signOut();
          },
        },
      ],
      { cancelable: true },
    );
  };

  return (
    <KeyboardAwareContainer
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: top + spacing.md }]}>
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
          <View style={styles.brandEyebrowRow}>
            <View style={styles.brandDot} />
            <Text style={styles.brandEyebrow}>{BRAND.legalEntity}</Text>
          </View>
          <Text style={styles.brandSubtitle}>Manual Account Activation</Text>
        </View>
      </View>

        {/* Main Card */}
        <View style={styles.card}>
          <Text style={styles.heading}>Mandatory Password Setup</Text>
          <Text style={styles.subheading}>
            You signed in using a temporary password. To secure your business
            account, you must create a new permanent password before entering
            your workspace.
          </Text>

          {/* Account Profile Badge */}
          <View style={styles.accountBox}>
            <View style={styles.accountIconBox}>
              <ShieldCheck size={20} color={colors.blue} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.accountFirmName} numberOfLines={1}>
                {seller.businessName || seller.tradeName || 'Authorized Seller'}
              </Text>
              <Text style={styles.accountOwnerText}>
                {user.name} · <Text style={styles.roleTag}>{roleLabel}</Text>
              </Text>
            </View>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <View style={styles.passwordFieldWrap}>
              <FormField
                label="New Permanent Password *"
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 6 characters"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <Pressable
                onPress={() => setShowPassword(prev => !prev)}
                style={styles.eyeBtn}>
                {showPassword ? (
                  <EyeOff color={colors.muted} size={18} />
                ) : (
                  <Eye color={colors.muted} size={18} />
                )}
              </Pressable>
            </View>

            <FormField
              label="Confirm Permanent Password *"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter your new password"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />

            {/* Validation Checklist */}
            <View style={styles.checklist}>
              <View style={styles.checkItem}>
                <CheckCircle2
                  size={14}
                  color={hasMinLength ? colors.green : '#94A3B8'}
                />
                <Text
                  style={[
                    styles.checkText,
                    hasMinLength && styles.checkTextValid,
                  ]}>
                  Minimum 6 characters
                </Text>
              </View>
              <View style={styles.checkItem}>
                <CheckCircle2
                  size={14}
                  color={passwordsMatch ? colors.green : '#94A3B8'}
                />
                <Text
                  style={[
                    styles.checkText,
                    passwordsMatch && styles.checkTextValid,
                  ]}>
                  Passwords match
                </Text>
              </View>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <ShieldAlert size={16} color={colors.red} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <PrimaryButton
              title="Activate Account & Enter Workspace"
              onPress={handleActivatePassword}
              loading={loading}
              disabled={!hasMinLength || !passwordsMatch}
            />

            <View style={{ height: 12 }} />

            <PrimaryButton
              title="Sign Out"
              onPress={handleSignOut}
              variant="danger"
            />
          </View>
        </View>

        {/* Security Footer Note */}
        <View style={styles.footerNote}>
          <Lock size={14} color={colors.muted} />
          <Text style={styles.footerNoteText}>
            Your credentials are protected with banking-grade bcrypt encryption.
          </Text>
        </View>
    </KeyboardAwareContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.canvas,
    flex: 1,
  },
  content: {
    padding: spacing.md,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  brandLogoFrame: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#000000',
    borderWidth: 1.5,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: 12,
  },
  brandLogoImage: {
    width: 42,
    height: 42,
  },
  brandEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  brandDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.green,
    marginRight: 5,
  },
  brandEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.blue,
    letterSpacing: 0.9,
  },
  brandSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 6,
  },
  subheading: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 18,
    marginBottom: spacing.md,
  },
  accountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    padding: spacing.sm,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    marginBottom: spacing.md,
  },
  accountIconBox: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountFirmName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.navy,
  },
  accountOwnerText: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  roleTag: {
    fontWeight: '800',
    color: colors.blue,
  },
  form: {
    marginTop: spacing.xs,
  },
  passwordFieldWrap: {
    position: 'relative',
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    top: 38,
    padding: 6,
  },
  checklist: {
    flexDirection: 'row',
    gap: 14,
    marginVertical: spacing.sm,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  checkText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
  checkTextValid: {
    color: colors.green,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.redSoft,
    padding: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fecaca',
    marginBottom: spacing.sm,
  },
  errorText: {
    fontSize: 12,
    color: colors.red,
    flex: 1,
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.lg,
  },
  footerNoteText: {
    fontSize: 11,
    color: colors.muted,
  },
});
