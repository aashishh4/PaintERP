import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  MapPin,
  ShieldCheck,
  User,
} from 'lucide-react-native';
import PrimaryButton from '../../components/PrimaryButton';
import { BRAND } from '../../config/branding';
import { useAppInsets } from '../../utils/useAppInsets';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');

export default function ApplicationSubmittedScreen({ route, navigation }) {
  const { top, bottom } = useAppInsets();
  const {
    reference = '',
    status = 'PENDING',
    ownerName = '',
    businessName = '',
    sellerType = '',
    city = '',
    state = '',
    submittedAt = '',
    documents = [],
    contact = '',
  } = route?.params || {};

  const [copied, setCopied] = useState(false);

  const handleBackToLogin = useCallback(() => {
    if (navigation?.popToTop) {
      navigation.popToTop();
    } else {
      navigation?.navigate?.('Login');
    }
    return true;
  }, [navigation]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBackToLogin,
    );
    return () => subscription.remove();
  }, [handleBackToLogin]);

  function handleCopyReference() {
    if (!reference) {
      return;
    }
    setCopied(true);
    Alert.alert(
      'Reference ID',
      `Application Reference ID:\n${reference}\n\nPlease save this ID to track your application status.`,
    );
    setTimeout(() => setCopied(false), 3000);
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) {
      return '—';
    }
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  }

  const normalizedStatusLabel =
    String(status || 'PENDING').toUpperCase() === 'PENDING'
      ? 'PENDING APPROVAL'
      : String(status).toUpperCase();

  const uploadedDocs = Array.isArray(documents) ? documents : [];
  const locationDisplay = [city, state].filter(Boolean).join(', ');

  return (
    <View style={styles.container}>
      {/* Corporate Branded Header with Safe Area Inset */}
      <View style={[styles.header, { paddingTop: top + 12 }]}>
        <View style={styles.headerBrandRow}>
          <View style={styles.logoFrame}>
            <Image
              source={LOGO_SOURCE}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="Nature Tree Paints Logo"
              testID="submitted-screen-logo"
            />
          </View>
          <View style={styles.headerTextBlock}>
            <Text style={styles.companyName} numberOfLines={1}>
              {BRAND.legalEntity}
            </Text>
            <Text style={styles.tagline}>{BRAND.tagline}</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(bottom, 16) + 28 },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Success Hero Banner */}
        <View style={styles.successCard}>
          <View style={styles.iconHalo}>
            <View style={styles.iconCircle}>
              <CheckCircle2 color={colors.emerald} size={38} strokeWidth={2.3} />
            </View>
          </View>
          <Text style={styles.successTitle}>
            Application Submitted Successfully
          </Text>
          <Text style={styles.successSubtitle}>
            Your business registration application has been received by Nature Tree Paints.
          </Text>
          <View style={styles.statusPill}>
            <Clock color="#B45309" size={14} strokeWidth={2.4} />
            <Text style={styles.statusPillText}>{normalizedStatusLabel}</Text>
          </View>
        </View>

        {/* Reference Highlight Card */}
        <View style={styles.referenceCard}>
          <Text style={styles.referenceLabel}>APPLICATION REFERENCE ID</Text>
          <View style={styles.referenceRow}>
            <Text
              selectable
              testID="submitted-reference-id"
              style={styles.referenceCode}>
              {reference || '—'}
            </Text>
            {reference ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy reference ID"
                onPress={handleCopyReference}
                style={[styles.copyButton, copied && styles.copyButtonActive]}>
                {copied ? (
                  <Check color={colors.emerald} size={15} />
                ) : (
                  <Copy color={colors.blue} size={15} />
                )}
                <Text
                  style={[
                    styles.copyButtonText,
                    copied && styles.copyButtonTextActive,
                  ]}>
                  {copied ? 'Copied' : 'Copy'}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.referenceTip}>
            Please keep this reference ID for tracking your registration status.
          </Text>
        </View>

        {/* Application Details Card */}
        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>Application Details</Text>

          <View style={styles.detailRow}>
            <View style={styles.detailLabelGroup}>
              <Building2 color={colors.muted} size={16} />
              <Text style={styles.detailLabel}>Business Name</Text>
            </View>
            <Text
              style={styles.detailValue}
              numberOfLines={2}
              testID="submitted-business-name">
              {businessName || '—'}
            </Text>
          </View>

          {ownerName ? (
            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <User color={colors.muted} size={16} />
                <Text style={styles.detailLabel}>Applicant / Owner</Text>
              </View>
              <Text style={styles.detailValue} numberOfLines={1}>
                {ownerName}
              </Text>
            </View>
          ) : null}

          {sellerType ? (
            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <ShieldCheck color={colors.muted} size={16} />
                <Text style={styles.detailLabel}>Account Type</Text>
              </View>
              <View
                style={[
                  styles.typeBadge,
                  sellerType === 'DISTRIBUTOR'
                    ? styles.typeBadgeDistributor
                    : styles.typeBadgeDealer,
                ]}>
                <Text
                  style={[
                    styles.typeBadgeText,
                    sellerType === 'DISTRIBUTOR'
                      ? styles.typeBadgeTextDistributor
                      : styles.typeBadgeTextDealer,
                  ]}>
                  {sellerType}
                </Text>
              </View>
            </View>
          ) : null}

          {locationDisplay ? (
            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <MapPin color={colors.muted} size={16} />
                <Text style={styles.detailLabel}>Location</Text>
              </View>
              <Text style={styles.detailValue} numberOfLines={2}>
                {locationDisplay}
              </Text>
            </View>
          ) : null}

          {submittedAt ? (
            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <Calendar color={colors.muted} size={16} />
                <Text style={styles.detailLabel}>Submitted On</Text>
              </View>
              <Text style={styles.detailValue}>
                {formatDisplayDate(submittedAt)}
              </Text>
            </View>
          ) : null}

          <View style={[styles.detailRow, styles.detailRowLast]}>
            <View style={styles.detailLabelGroup}>
              <Clock color="#D97706" size={16} />
              <Text style={styles.detailLabel}>Application Status</Text>
            </View>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>{normalizedStatusLabel}</Text>
            </View>
          </View>

          {uploadedDocs.length > 0 ? (
            <View style={styles.documentsBlock}>
              <Text style={styles.documentsTitle}>Submitted Documents</Text>
              {uploadedDocs.includes('gumastaCertificate') ? (
                <View style={styles.documentItem}>
                  <FileCheck2 color={colors.emerald} size={16} />
                  <Text style={styles.documentText}>
                    Gumasta / Business License Proof
                  </Text>
                </View>
              ) : null}
              {uploadedDocs.includes('gstCertificate') ? (
                <View style={styles.documentItem}>
                  <FileCheck2 color={colors.emerald} size={16} />
                  <Text style={styles.documentText}>GST Certificate</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Next Steps Card */}
        <View style={styles.timelineCard}>
          <Text style={styles.sectionTitle}>What Happens Next?</Text>

          <View style={styles.timelineItem}>
            <View style={styles.stepCircleActive}>
              <Text style={styles.stepNumActive}>1</Text>
            </View>
            <View style={styles.timelineCopy}>
              <Text style={styles.timelineHeading}>Company Review</Text>
              <Text style={styles.timelineDesc}>
                Nature Tree Paints will review your submitted business details and
                supporting documents.
              </Text>
            </View>
          </View>

          <View style={styles.timelineItem}>
            <View style={styles.stepCircle}>
              <Text style={styles.stepNum}>2</Text>
            </View>
            <View style={styles.timelineCopy}>
              <Text style={styles.timelineHeading}>Approval & Activation</Text>
              <Text style={styles.timelineDesc}>
                Once approved by the company, your business account will be
                activated and assigned to the appropriate distribution network.
              </Text>
            </View>
          </View>

          <View style={[styles.timelineItem, styles.timelineItemLast]}>
            <View style={styles.stepCircle}>
              <Text style={styles.stepNum}>3</Text>
            </View>
            <View style={styles.timelineCopy}>
              <Text style={styles.timelineHeading}>Log In After Approval</Text>
              <Text style={styles.timelineDesc}>
                After approval, you can log in to PaintERP Mobile using the
                credentials provided to you by the company.
              </Text>
            </View>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actions}>
          <PrimaryButton
            title="Back to Login"
            onPress={handleBackToLogin}
            testID="submitted-back-to-login"
          />

          {reference ? (
            <>
              <View style={styles.actionSpacer} />
              <PrimaryButton
                title="Track Application Status"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('CheckStatus', {
                    reference,
                    contact: contact || ownerName,
                  })
                }
              />
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    backgroundColor: colors.navy,
    paddingHorizontal: spacing.lg,
    paddingBottom: 16,
    borderBottomWidth: 2,
    borderBottomColor: colors.gold,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
  },
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoFrame: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#000000',
    borderWidth: 1.8,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logoImage: {
    width: 44,
    height: 44,
  },
  headerTextBlock: {
    flex: 1,
  },
  companyName: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  tagline: {
    color: colors.gold,
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 2,
  },
  content: {
    padding: spacing.md,
  },
  successCard: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#D1FAE5',
    borderRadius: 20,
    borderWidth: 1.5,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    elevation: 2,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  iconHalo: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successTitle: {
    color: colors.navy,
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.1,
  },
  successSubtitle: {
    color: colors.muted,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginTop: 14,
  },
  statusPillText: {
    color: '#B45309',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  referenceCard: {
    backgroundColor: colors.white,
    borderColor: '#BFDBFE',
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  referenceLabel: {
    color: colors.muted,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  referenceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  referenceCode: {
    color: colors.blueDark,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 0.8,
    flex: 1,
  },
  copyButton: {
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderColor: '#BFDBFE',
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  copyButtonActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  copyButtonText: {
    color: colors.blue,
    fontSize: 12,
    fontWeight: '700',
  },
  copyButtonTextActive: {
    color: colors.emerald,
  },
  referenceTip: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  detailsCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 15.5,
    fontWeight: '800',
    marginBottom: 12,
  },
  detailRow: {
    alignItems: 'center',
    borderBottomColor: '#F1F5F9',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 11,
    gap: 10,
  },
  detailRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  detailLabelGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  detailLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '500',
  },
  detailValue: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '700',
    maxWidth: '55%',
    textAlign: 'right',
  },
  typeBadge: {
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  typeBadgeDistributor: {
    backgroundColor: colors.blueSoft,
  },
  typeBadgeDealer: {
    backgroundColor: colors.emeraldSoft,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  typeBadgeTextDistributor: {
    color: colors.blueDark,
  },
  typeBadgeTextDealer: {
    color: colors.emerald,
  },
  statusBadge: {
    backgroundColor: '#FEF3C7',
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusBadgeText: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '800',
  },
  documentsBlock: {
    backgroundColor: '#F8FAFC',
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    marginTop: 12,
    padding: 12,
  },
  documentsTitle: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  documentItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginVertical: 3,
  },
  documentText: {
    color: colors.ink,
    fontSize: 12.5,
    fontWeight: '600',
  },
  timelineCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: spacing.lg,
    padding: spacing.md,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  timelineItemLast: {
    marginBottom: 2,
  },
  stepCircleActive: {
    alignItems: 'center',
    backgroundColor: colors.blue,
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
    marginTop: 1,
  },
  stepNumActive: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '800',
  },
  stepCircle: {
    alignItems: 'center',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    width: 28,
    marginTop: 1,
  },
  stepNum: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '800',
  },
  timelineCopy: {
    flex: 1,
  },
  timelineHeading: {
    color: colors.navy,
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 2,
  },
  timelineDesc: {
    color: colors.muted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  actions: {
    marginTop: 2,
  },
  actionSpacer: {
    height: 10,
  },
});
