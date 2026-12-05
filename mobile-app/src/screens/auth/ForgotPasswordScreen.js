import React, { useCallback, useEffect, useState } from 'react';
import {
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CheckCircle2, KeyRound, MailQuestion } from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import FormField from '../../components/FormField';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import { forgotPassword, resetPassword } from '../../services/authService';
import { colors, spacing } from '../../theme';

export default function ForgotPasswordScreen({ navigation }) {
  const [step, setStep] = useState(1); // 1: request code, 2: enter code & new pass, 3: success
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleBack = useCallback(() => {
    if (step === 2) {
      setError('');
      setStep(1);
      return true;
    }
    navigation.goBack();
    return true;
  }, [step, navigation]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  async function handleRequestCode() {
    setError('');
    if (!email.trim()) {
      setError('Enter your registered email address.');
      return;
    }
    setLoading(true);
    try {
      await forgotPassword(email.trim());
      setStep(2);
    } catch (err) {
      setError(err.message || 'Failed to request password reset code.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword() {
    setError('');
    if (!code.trim()) {
      setError('Enter the 6-digit reset code sent to your email.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      await resetPassword(email.trim(), code.trim(), newPassword);
      setStep(3);
    } catch (err) {
      setError(err.message || 'Failed to reset password. Please check your code.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.container}>
      <AppHeader title="Reset Password" onBack={handleBack} />
      <KeyboardAwareContainer
        style={styles.flex}
        contentContainerStyle={styles.content}>
        <View style={styles.card}>
          {step === 3 ? (
            <View style={{ alignItems: 'center', width: '100%' }}>
              <View style={[styles.icon, { backgroundColor: '#DCFCE7' }]}>
                <CheckCircle2 color={colors.green} size={30} />
              </View>
              <Text style={styles.heading}>Password Reset!</Text>
              <Text style={styles.message}>
                Your password has been successfully updated. You may now sign in
                with your new credentials.
              </Text>
              <PrimaryButton
                title="Sign in now"
                onPress={() => navigation.navigate('Login')}
              />
            </View>
          ) : step === 2 ? (
            <View style={{ width: '100%' }}>
              <View style={styles.icon}>
                <KeyRound color={colors.blue} size={28} />
              </View>
              <Text style={styles.heading}>Enter reset code</Text>
              <Text style={styles.message}>
                We sent a 6-digit code to {email}. Enter the code and your new
                password below.
              </Text>

              <FormField
                label="6-Digit Reset Code"
                value={code}
                onChangeText={setCode}
                placeholder="123456"
                keyboardType="number-pad"
                maxLength={6}
              />
              <FormField
                label="New Password"
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 6 characters"
                secureTextEntry
              />
              <FormField
                label="Confirm New Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter new password"
                secureTextEntry
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <PrimaryButton
                title="Update Password"
                onPress={handleResetPassword}
                loading={loading}
              />

              <Pressable
                onPress={() => {
                  setError('');
                  setStep(1);
                }}
                style={{ marginTop: 14, alignSelf: 'center' }}>
                <Text style={{ color: colors.blue, fontSize: 13, fontWeight: '600' }}>
                  Use a different email
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ width: '100%' }}>
              <View style={styles.icon}>
                <MailQuestion color={colors.blue} size={28} />
              </View>
              <Text style={styles.heading}>Reset password</Text>
              <Text style={styles.message}>
                Enter your registered distributor or dealer email address to
                receive verification instructions.
              </Text>

              <FormField
                label="Registered Email Address"
                value={email}
                onChangeText={setEmail}
                placeholder="you@company.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <PrimaryButton
                title="Send Reset Code"
                onPress={handleRequestCode}
                loading={loading}
              />
            </View>
          )}
        </View>
      </KeyboardAwareContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  content: { flexGrow: 1, padding: spacing.lg },
  card: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 22,
    borderWidth: 1,
    padding: spacing.lg,
  },
  icon: {
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderRadius: 18,
    height: 58,
    justifyContent: 'center',
    width: 58,
    marginBottom: spacing.md,
    alignSelf: 'center',
  },
  heading: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '800',
    textAlign: 'center',
  },
  message: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: spacing.lg,
    marginTop: 6,
    textAlign: 'center',
  },
  error: {
    color: colors.red,
    fontSize: 13,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
});
