import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Search,
  XCircle,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import FormField from '../../components/FormField';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import { checkRegistrationStatus } from '../../services/authService';
import { colors, spacing } from '../../theme';

export default function CheckStatusScreen({ route, navigation }) {
  const [reference, setReference] = useState(route?.params?.reference || '');
  const [contact, setContact] = useState(route?.params?.contact || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (route?.params?.reference && route?.params?.contact) {
      handleCheckStatus();
    }
  }, [route?.params?.reference, route?.params?.contact]);

  async function handleCheckStatus() {
    setError('');
    setResult(null);

    if (!reference.trim() || !contact.trim()) {
      setError('Enter both your Registration Reference ID and registered email or mobile.');
      return;
    }

    setLoading(true);
    try {
      const data = await checkRegistrationStatus(reference.trim(), contact.trim());
      setResult(data);
    } catch (err) {
      setError(err.message || 'No matching registration request was found.');
    } finally {
      setLoading(false);
    }
  }

  function renderStatusBadge(status) {
    if (status === 'PENDING') {
      return (
        <View style={[styles.badge, { backgroundColor: '#FEF3C7' }]}>
          <Clock color="#D97706" size={16} />
          <Text style={[styles.badgeText, { color: '#D97706' }]}>Under Review</Text>
        </View>
      );
    }
    if (status === 'ACTIVE') {
      return (
        <View style={[styles.badge, { backgroundColor: '#DCFCE7' }]}>
          <CheckCircle2 color={colors.green} size={16} />
          <Text style={[styles.badgeText, { color: colors.green }]}>Approved & Active</Text>
        </View>
      );
    }
    if (status === 'REJECTED') {
      return (
        <View style={[styles.badge, { backgroundColor: '#FEE2E2' }]}>
          <XCircle color={colors.red} size={16} />
          <Text style={[styles.badgeText, { color: colors.red }]}>Application Rejected</Text>
        </View>
      );
    }
    return (
      <View style={[styles.badge, { backgroundColor: '#F1F5F9' }]}>
        <Ban color="#334155" size={16} />
        <Text style={[styles.badgeText, { color: '#334155' }]}>{status}</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader
        title="Track Application Status"
        onBack={() => navigation.goBack()}
      />
      <KeyboardAwareContainer
        style={styles.flex}
        contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Search color={colors.blue} size={26} />
          </View>

          <Text style={styles.heading}>Check Application Status</Text>
          <Text style={styles.subheading}>
            Enter your Registration Reference ID and registered contact details.
          </Text>

          <View style={styles.form}>
            <FormField
              label="Registration Reference ID"
              value={reference}
              onChangeText={setReference}
              placeholder="e.g. PER-20261116-A1B2C3D4"
              autoCapitalize="characters"
            />
            <FormField
              label="Registered Email or Mobile"
              value={contact}
              onChangeText={setContact}
              placeholder="you@company.com or 9876543210"
              autoCapitalize="none"
            />

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <PrimaryButton
              title="Track Status"
              onPress={handleCheckStatus}
              loading={loading}
            />
          </View>

          {result ? (
            <View style={styles.resultCard}>
              <View style={styles.resultHeader}>
                <Text style={styles.resultReference}>{result.reference}</Text>
                {renderStatusBadge(result.status)}
              </View>

              <View style={styles.resultDetails}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Business Name:</Text>
                  <Text style={styles.detailValue}>{result.businessName}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Applicant / Owner:</Text>
                  <Text style={styles.detailValue}>{result.ownerName}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Applied Role:</Text>
                  <Text style={[styles.detailValue, { color: colors.blue, fontWeight: '700' }]}>
                    {result.sellerType}
                  </Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Submission Date:</Text>
                  <Text style={styles.detailValue}>
                    {new Date(result.submittedAt).toLocaleDateString()}
                  </Text>
                </View>
              </View>

              {result.status === 'PENDING' ? (
                <View style={styles.statusExplainer}>
                  <Text style={styles.explainerText}>
                    Your application is currently under company verification. Once
                    approved by administration, you will receive an email with your
                    login credentials.
                  </Text>
                </View>
              ) : null}

              {result.status === 'ACTIVE' ? (
                <View style={[styles.statusExplainer, { backgroundColor: '#DCFCE7' }]}>
                  <Text style={[styles.explainerText, { color: '#166534' }]}>
                    Your account has been approved! Use the temporary password sent to
                    your email address to log in.
                  </Text>
                  <Pressable
                    onPress={() => navigation.navigate('Login')}
                    style={styles.signInButton}>
                    <Text style={styles.signInButtonText}>Proceed to Sign In</Text>
                    <ArrowRight color={colors.white} size={15} />
                  </Pressable>
                </View>
              ) : null}

              {result.status === 'REJECTED' ? (
                <View style={[styles.statusExplainer, { backgroundColor: '#FEE2E2' }]}>
                  <Text style={[styles.explainerText, { color: '#991B1B' }]}>
                    Application Declined: {result.rejectionReason || 'Please contact support.'}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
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
    height: 52,
    justifyContent: 'center',
    width: 52,
    marginBottom: spacing.md,
    alignSelf: 'center',
  },
  heading: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  subheading: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  form: { width: '100%' },
  error: {
    color: colors.red,
    fontSize: 13,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  resultCard: {
    backgroundColor: '#F8FAFC',
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: spacing.lg,
    padding: spacing.md,
  },
  resultHeader: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
    marginBottom: 10,
  },
  resultReference: {
    color: colors.ink,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    fontWeight: '700',
  },
  badge: {
    alignItems: 'center',
    borderRadius: 20,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  resultDetails: { gap: 6 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailLabel: { color: colors.muted, fontSize: 12 },
  detailValue: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  statusExplainer: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    marginTop: 12,
    padding: 12,
  },
  explainerText: {
    color: '#92400E',
    fontSize: 12,
    lineHeight: 18,
  },
  signInButton: {
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: 10,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 10,
    paddingVertical: 9,
  },
  signInButtonText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
