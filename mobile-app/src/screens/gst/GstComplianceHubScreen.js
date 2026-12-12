import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileText,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

const TABS = [
  { key: 'OVERVIEW', label: 'Overview' },
  { key: 'RETURNS', label: 'Returns' },
  { key: 'FILINGS', label: 'Filings' },
  { key: 'CHALLANS', label: 'Challans' },
  { key: 'AUDIT', label: 'Audit' },
];

const getDefaultPeriod = () => {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}${now.getFullYear()}`;
};

const formatInr = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default function GstComplianceHubScreen({ navigation }) {
  const [activeTab, setActiveTab] = useState('OVERVIEW');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Core data
  const [registration, setRegistration] = useState(null);
  const [gspHealth, setGspHealth] = useState(null);
  const [gstr1Preview, setGstr1Preview] = useState(null);
  const [gstr3bPreview, setGstr3bPreview] = useState(null);
  const [returnsList, setReturnsList] = useState([]);
  const [filingsList, setFilingsList] = useState([]);
  const [challansList, setChallansList] = useState([]);
  const [paymentsList, setPaymentsList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Workflow inputs
  const [returnPeriod, setReturnPeriod] = useState(getDefaultPeriod());
  const [otpSessionRef, setOtpSessionRef] = useState('');
  const [otpTargetReturnId, setOtpTargetReturnId] = useState('');
  const [mockOtpInput, setMockOtpInput] = useState('');
  const [taxpayerConfirmed, setTaxpayerConfirmed] = useState(false);

  // Mock Challan inputs
  const [cgstAmount, setCgstAmount] = useState('90');
  const [sgstAmount, setSgstAmount] = useState('90');
  const [igstAmount, setIgstAmount] = useState('0');
  const [challanPayConfirm, setChallanPayConfirm] = useState(false);

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const results = await Promise.allSettled([
        apiClient.get('/gst/registration'),
        apiClient.get('/gst/gsp/health'),
        apiClient.get('/gst/gstr-1'),
        apiClient.get('/gst/gstr-3b'),
        apiClient.get('/gst/returns'),
        apiClient.get('/gst/filings'),
        apiClient.get('/gst/challans'),
        apiClient.get('/gst/audit-logs'),
      ]);

      const [regRes, healthRes, g1Res, g3bRes, retRes, filRes, chRes, audRes] = results;
      const val = (r) => (r.status === 'fulfilled' ? r.value?.data?.data : null);

      const rejected = results.filter((r) => r.status === 'rejected');
      const nonForbiddenErrors = rejected.filter((r) => r.reason?.response?.status !== 403);
      if (nonForbiddenErrors.length > 0) {
        const firstErr = nonForbiddenErrors[0].reason;
        setError(
          firstErr?.response?.data?.message ||
            firstErr?.message ||
            'Network/API error: Unable to load GST Compliance Hub. Please retry.',
        );
      }

      setRegistration(val(regRes) || null);
      setGspHealth(val(healthRes) || null);
      setGstr1Preview(val(g1Res) || null);
      setGstr3bPreview(val(g3bRes) || null);
      setReturnsList(Array.isArray(val(retRes)) ? val(retRes) : []);
      setFilingsList(Array.isArray(val(filRes)) ? val(filRes) : []);
      setChallansList(Array.isArray(val(chRes)?.challans) ? val(chRes).challans : []);
      setPaymentsList(Array.isArray(val(chRes)?.payments) ? val(chRes).payments : []);
      setAuditLogs(Array.isArray(val(audRes)) ? val(audRes) : []);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load GST Compliance Hub.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const runAction = async (label, fn) => {
    setBusyAction(label);
    setError('');
    setNotice('');
    try {
      const msg = await fn();
      if (msg) setNotice(msg);
      await loadAll();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || `${label} failed.`);
    } finally {
      setBusyAction('');
    }
  };

  const handlePrepareDraft = (returnType) =>
    runAction(`Prepare ${returnType}`, async () => {
      await apiClient.post('/gst/returns/draft', { returnType, returnPeriod });
      return `${returnType} draft prepared for ${returnPeriod} (MOCK mode).`;
    });

  const handleValidateReturn = (id) =>
    runAction('Validate', async () => {
      await apiClient.post(`/gst/returns/${id}/validate`);
      return 'Return validated cleanly.';
    });

  const handleReviewReturn = (id) =>
    runAction('Review', async () => {
      await apiClient.post(`/gst/returns/${id}/review`);
      return 'Marked as reviewed by taxpayer.';
    });

  const handleRequestMockOtp = (id) =>
    runAction('Request Mock OTP', async () => {
      const res = await apiClient.post(`/gst/returns/${id}/request-otp`);
      const sessionRef = res?.data?.data?.sessionRef || '';
      setOtpSessionRef(sessionRef);
      setOtpTargetReturnId(id);
      setMockOtpInput('');
      setTaxpayerConfirmed(false);
      return `Mock OTP session created (${sessionRef}). Use mock test OTP only — never enter real GST portal credentials.`;
    });

  const handleAuthorizeReturn = (id) =>
    runAction('Authorize', async () => {
      await apiClient.post(`/gst/returns/${id}/authorize`, {
        sessionRef: otpSessionRef,
        otp: mockOtpInput,
        authMode: 'MOCK',
        taxpayerConfirmed,
      });
      setOtpSessionRef('');
      setOtpTargetReturnId('');
      setMockOtpInput('');
      setTaxpayerConfirmed(false);
      return 'Return explicitly authorized for mock filing.';
    });

  const handleSubmitReturn = (id) =>
    runAction('Submit Filing', async () => {
      const idemKey = `mob-sub-${id}-${Date.now()}`;
      const res = await apiClient.post(`/gst/returns/${id}/submit`, {
        idempotencyKey: idemKey,
        authMode: 'MOCK',
      });
      const arn = res?.data?.data?.filing?.arn;
      return arn
        ? `Mock filing complete! Mock ARN: ${arn}`
        : `Submission status: ${res?.data?.data?.filing?.status || 'PROCESSED'}`;
    });

  const handleReconcileFiling = (filingId) =>
    runAction('Reconcile Filing', async () => {
      const res = await apiClient.post(`/gst/filings/${filingId}/reconcile`);
      return `Filing reconciled: ${res?.data?.data?.filing?.status || 'UPDATED'}`;
    });

  const handleCreateMockChallan = () =>
    runAction('Generate Mock Challan', async () => {
      const res = await apiClient.post('/gst/challans', {
        returnPeriod,
        taxBreakup: {
          cgst: { tax: Number(cgstAmount) || 0 },
          sgst: { tax: Number(sgstAmount) || 0 },
          igst: { tax: Number(igstAmount) || 0 },
        },
        paymentMode: 'UPI',
        idempotencyKey: `mob-ch-${Date.now()}`,
      });
      return `Mock PMT-06 Challan generated! CPIN: ${res?.data?.data?.challan?.cpin}`;
    });

  const handleMockPayChallan = (challanId) =>
    runAction('Initiate Mock Payment', async () => {
      await apiClient.post(`/gst/challans/${challanId}/pay`, {
        paymentMode: 'UPI',
        taxpayerConfirmed: challanPayConfirm,
        idempotencyKey: `mob-pay-${challanId}-${Date.now()}`,
      });
      return 'Mock challan payment initiated (PENDING). Tap Reconcile CIN to verify.';
    });

  const handleReconcileChallan = (challanId) =>
    runAction('Reconcile CIN', async () => {
      const res = await apiClient.post(`/gst/challans/${challanId}/reconcile`);
      return `Challan reconciled: ${res?.data?.data?.challan?.status} (Mock CIN: ${res?.data?.data?.payment?.cin || 'N/A'})`;
    });

  const sellerProfile = registration?.seller;
  const regValidation = registration?.validation;
  const g1Val = gstr1Preview?.validation;
  const g3bVal = gstr3bPreview?.validation;

  return (
    <View style={styles.container}>
      <AppHeader
        title="GST Compliance Hub"
        subtitle="MOCK / DEMO MODE ONLY"
        showBack
        onBackPress={() => navigation.goBack()}
      />

      {/* Mock Mode Safety Banner */}
      <View style={styles.mockBanner} testID="gst-mock-banner">
        <ShieldAlert size={16} color={colors.amber} />
        <Text style={styles.mockBannerText}>
          MOCK / DEMO MODE: Simulated GSP workflow only. No real GSTN filings, real OTPs, or real bank payments.
        </Text>
      </View>

      {/* Tab Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabStrip}
        contentContainerStyle={styles.tabStripContent}
      >
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.key}
            testID={`gst-tab-${t.key.toLowerCase()}`}
            style={[styles.tabPill, activeTab === t.key && styles.tabPillActive]}
            onPress={() => setActiveTab(t.key)}
          >
            <Text style={[styles.tabText, activeTab === t.key && styles.tabTextActive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {error ? (
        <View style={styles.errorBox}>
          <AlertTriangle size={16} color={colors.red} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {notice ? (
        <View style={styles.noticeBox}>
          <CheckCircle2 size={16} color={colors.forestGreen} />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forestGreen} />
          <Text style={styles.muted}>Loading GST Compliance Hub...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadAll();
              }}
            />
          }
        >
          {activeTab === 'OVERVIEW' && (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <ShieldCheck size={18} color={colors.forestGreen} />
                  <Text style={styles.cardTitle}>GST Registration & GSTIN Profile</Text>
                </View>
                <Text style={styles.rowText}>
                  Business: {sellerProfile?.businessName || 'Not Available'} ({sellerProfile?.sellerType || '-'})
                </Text>
                <Text style={styles.rowText}>
                  GSTIN: {sellerProfile?.gstin || 'MISSING'} | State: {sellerProfile?.stateCode || '--'} ({sellerProfile?.stateName || '-'})
                </Text>
                <Text
                  style={[
                    styles.statusTag,
                    regValidation?.isValid ? styles.tagGreen : styles.tagRed,
                  ]}
                >
                  {regValidation?.isValid ? 'GSTIN VALIDATED' : 'GSTIN PROFILE INCOMPLETE'}
                </Text>
                {Array.isArray(regValidation?.errors) &&
                  regValidation.errors.map((e, idx) => (
                    <Text key={idx} style={styles.inlineErr}>
                      • {e.message}
                    </Text>
                  ))}
              </View>

              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <FileCheck2 size={18} color={colors.blue} />
                  <Text style={styles.cardTitle}>GSP Adapter & Compliance Summary</Text>
                </View>
                <Text style={styles.rowText}>
                  Active Adapter: {gspHealth?.active?.providerCode || 'MOCK'} (Environment: {gspHealth?.active?.environment || 'MOCK'})
                </Text>
                <Text style={styles.rowText}>
                  Returns Prepared: {returnsList.length} | Filings: {filingsList.length} | Challans: {challansList.length}
                </Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.cardTitle}>Prepare Return Draft (MMYYYY)</Text>
                <TextInput
                  style={styles.input}
                  value={returnPeriod}
                  onChangeText={setReturnPeriod}
                  placeholder="MMYYYY e.g. 122026"
                  maxLength={6}
                />
                <View style={styles.rowButtons}>
                  <PrimaryButton
                    title={busyAction === 'Prepare GSTR1' ? 'Preparing...' : 'Draft GSTR-1'}
                    onPress={() => handlePrepareDraft('GSTR1')}
                    disabled={Boolean(busyAction)}
                    style={styles.halfBtn}
                  />
                  <PrimaryButton
                    title={busyAction === 'Prepare GSTR3B' ? 'Preparing...' : 'Draft GSTR-3B'}
                    onPress={() => handlePrepareDraft('GSTR3B')}
                    disabled={Boolean(busyAction)}
                    style={styles.halfBtn}
                  />
                </View>
              </View>
            </>
          )}

          {activeTab === 'RETURNS' && (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <FileText size={18} color={colors.blue} />
                  <Text style={styles.cardTitle}>Live GSTR-1 & GSTR-3B Validation</Text>
                </View>
                <Text style={styles.rowText}>
                  GSTR-1: B2B ({gstr1Preview?.b2b?.length || 0}), B2CL ({gstr1Preview?.b2cl?.length || 0}), B2CS ({gstr1Preview?.b2cs?.length || 0}) —{' '}
                  {g1Val?.isValid ? 'VALID' : `${g1Val?.errors?.length || 0} error(s)`}
                </Text>
                {Array.isArray(g1Val?.errors) &&
                  g1Val.errors.map((e, i) => (
                    <Text key={`g1e-${i}`} style={styles.inlineErr}>
                      • [GSTR-1] {e.message}
                    </Text>
                  ))}
                <Text style={[styles.rowText, { marginTop: 8 }]}>
                  GSTR-3B Net Tax Payable: {formatInr(gstr3bPreview?.table61_taxPayable?.totalPayable)} | ITC:{' '}
                  {formatInr(gstr3bPreview?.table4_eligibleItc?.totalItc)} —{' '}
                  {g3bVal?.isValid ? 'VALID' : `${g3bVal?.errors?.length || 0} error(s)`}
                </Text>
                {Array.isArray(g3bVal?.warnings) &&
                  g3bVal.warnings.map((w, i) => (
                    <Text key={`g3w-${i}`} style={styles.inlineWarn}>
                      • [Warning] {w.message}
                    </Text>
                  ))}
              </View>

              {returnsList.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.muted}>No return drafts yet. Create a GSTR-1 or GSTR-3B draft from Overview.</Text>
                </View>
              ) : (
                returnsList.map((ret) => (
                  <View key={ret._id} style={styles.card}>
                    <View style={styles.between}>
                      <Text style={styles.cardTitle}>
                        {ret.returnType} • {ret.returnPeriod}
                      </Text>
                      <Text style={[styles.statusTag, ret.status === 'FILED' ? styles.tagGreen : styles.tagAmber]}>
                        {ret.status}
                      </Text>
                    </View>
                    <Text style={styles.rowText}>
                      Taxable: {formatInr(ret.summary?.taxableValue)} | Net Payable: {formatInr(ret.summary?.netPayable)}
                    </Text>
                    {ret.arn ? <Text style={styles.arnText}>Mock ARN: {ret.arn}</Text> : null}

                    {ret.status === 'DRAFT' && (
                      <PrimaryButton
                        title="Validate Return"
                        onPress={() => handleValidateReturn(ret._id)}
                        disabled={Boolean(busyAction)}
                      />
                    )}
                    {ret.status === 'VALIDATED' && (
                      <PrimaryButton
                        title="Complete Taxpayer Review"
                        onPress={() => handleReviewReturn(ret._id)}
                        disabled={Boolean(busyAction)}
                      />
                    )}
                    {ret.status === 'TAXPAYER_REVIEW' && (
                      <View style={{ marginTop: 8 }}>
                        <PrimaryButton
                          title="Request Mock OTP (EVC)"
                          onPress={() => handleRequestMockOtp(ret._id)}
                          disabled={Boolean(busyAction)}
                        />
                        {otpTargetReturnId === ret._id && Boolean(otpSessionRef) && (
                          <View style={styles.authBox}>
                            <Text style={styles.authHint}>
                              MOCK AUTHORIZATION: Enter test OTP (never enter a real GST portal OTP or password).
                            </Text>
                            <TextInput
                              style={styles.input}
                              value={mockOtpInput}
                              onChangeText={setMockOtpInput}
                              placeholder="Enter Mock Test OTP"
                              keyboardType="number-pad"
                              maxLength={6}
                            />
                            <View style={styles.switchRow}>
                              <Switch
                                value={taxpayerConfirmed}
                                onValueChange={setTaxpayerConfirmed}
                              />
                              <Text style={styles.switchLabel}>
                                I explicitly authorize this mock return filing.
                              </Text>
                            </View>
                            <PrimaryButton
                              title="Confirm & Authorize Filing"
                              onPress={() => handleAuthorizeReturn(ret._id)}
                              disabled={Boolean(busyAction) || !taxpayerConfirmed}
                            />
                          </View>
                        )}
                      </View>
                    )}
                    {['AUTHORIZED', 'FAILED'].includes(ret.status) && (
                      <PrimaryButton
                        title={ret.status === 'FAILED' ? 'Retry Mock Filing' : 'Submit Mock Filing'}
                        onPress={() => handleSubmitReturn(ret._id)}
                        disabled={Boolean(busyAction)}
                      />
                    )}
                  </View>
                ))
              )}
            </>
          )}

          {activeTab === 'FILINGS' && (
            <>
              {filingsList.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.muted}>No mock filings submitted yet.</Text>
                </View>
              ) : (
                filingsList.map((f) => (
                  <View key={f._id} style={styles.card}>
                    <View style={styles.between}>
                      <Text style={styles.cardTitle}>
                        {f.returnType} • {f.returnPeriod} (Attempt #{f.attemptNumber})
                      </Text>
                      <Text style={[styles.statusTag, f.status === 'FILED' ? styles.tagGreen : styles.tagAmber]}>
                        {f.status}
                      </Text>
                    </View>
                    <Text style={styles.rowText}>Provider: {f.gspProvider} | Ref: {f.gspReferenceId || '-'}</Text>
                    {f.arn ? <Text style={styles.arnText}>Mock ARN: {f.arn}</Text> : null}
                    {f.errorMessage ? <Text style={styles.inlineErr}>{f.errorMessage}</Text> : null}
                    {['SUBMITTED', 'TIMEOUT_UNCERTAIN'].includes(f.status) && (
                      <PrimaryButton
                        title="Reconcile Filing Status"
                        onPress={() => handleReconcileFiling(f._id)}
                        disabled={Boolean(busyAction)}
                      />
                    )}
                  </View>
                ))
              )}
            </>
          )}

          {activeTab === 'CHALLANS' && (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CreditCard size={18} color={colors.forestGreen} />
                  <Text style={styles.cardTitle}>Generate Mock PMT-06 Challan</Text>
                </View>
                <Text style={styles.muted}>
                  Generates a simulated CPIN in MOCK mode only. Never initiates real bank or UPI payments.
                </Text>
                <View style={styles.rowButtons}>
                  <TextInput
                    style={[styles.input, styles.thirdInput]}
                    value={cgstAmount}
                    onChangeText={setCgstAmount}
                    placeholder="CGST"
                    keyboardType="numeric"
                  />
                  <TextInput
                    style={[styles.input, styles.thirdInput]}
                    value={sgstAmount}
                    onChangeText={setSgstAmount}
                    placeholder="SGST"
                    keyboardType="numeric"
                  />
                  <TextInput
                    style={[styles.input, styles.thirdInput]}
                    value={igstAmount}
                    onChangeText={setIgstAmount}
                    placeholder="IGST"
                    keyboardType="numeric"
                  />
                </View>
                <PrimaryButton
                  title="Generate Mock Challan (CPIN)"
                  onPress={handleCreateMockChallan}
                  disabled={Boolean(busyAction)}
                />
              </View>

              <View style={styles.card}>
                <View style={styles.switchRow}>
                  <Switch value={challanPayConfirm} onValueChange={setChallanPayConfirm} />
                  <Text style={styles.switchLabel}>
                    Explicitly confirm simulated mock payment actions
                  </Text>
                </View>
              </View>

              {challansList.map((ch) => {
                const pay = paymentsList.find((p) => p.challanId === ch._id);
                return (
                  <View key={ch._id} style={styles.card}>
                    <View style={styles.between}>
                      <Text style={styles.cardTitle}>CPIN: {ch.cpin}</Text>
                      <Text style={[styles.statusTag, ch.status === 'PAID' ? styles.tagGreen : styles.tagAmber]}>
                        {ch.status}
                      </Text>
                    </View>
                    <Text style={styles.rowText}>
                      Period: {ch.returnPeriod} | Amount: {formatInr(ch.totalAmount)} | Mode: {ch.paymentMode}
                    </Text>
                    {pay?.cin ? <Text style={styles.arnText}>Mock CIN: {pay.cin}</Text> : null}
                    {ch.status === 'GENERATED' && (
                      <PrimaryButton
                        title="Initiate Mock Payment"
                        onPress={() => handleMockPayChallan(ch._id)}
                        disabled={Boolean(busyAction) || !challanPayConfirm}
                      />
                    )}
                    {ch.status === 'PAYMENT_PENDING' && (
                      <PrimaryButton
                        title="Reconcile CIN Status"
                        onPress={() => handleReconcileChallan(ch._id)}
                        disabled={Boolean(busyAction)}
                      />
                    )}
                  </View>
                );
              })}
            </>
          )}

          {activeTab === 'AUDIT' && (
            <>
              {auditLogs.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.muted}>No GST audit events recorded yet.</Text>
                </View>
              ) : (
                auditLogs.map((log) => (
                  <View key={log._id} style={styles.card}>
                    <View style={styles.between}>
                      <Text style={styles.cardTitle}>{log.action}</Text>
                      <Text style={styles.mutedSmall}>{log.status}</Text>
                    </View>
                    <Text style={styles.rowText}>
                      {log.entityType} • Period: {log.returnPeriod || '-'} • Role: {log.userRole}
                    </Text>
                    <Text style={styles.mutedSmall}>
                      {new Date(log.createdAt).toLocaleString()}
                    </Text>
                  </View>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  mockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.amberSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.goldBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
  },
  mockBannerText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.navy },
  tabStrip: { maxHeight: 50, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.white },
  tabStripContent: { paddingHorizontal: spacing.sm, alignItems: 'center', gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.canvas,
  },
  tabPillActive: { backgroundColor: colors.forestGreen },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  tabTextActive: { color: colors.white },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md, paddingBottom: 40, gap: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  rowText: { fontSize: 13, color: colors.ink, lineHeight: 19 },
  muted: { fontSize: 13, color: colors.muted },
  mutedSmall: { fontSize: 11, color: colors.muted },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statusTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    fontSize: 11,
    fontWeight: '700',
    overflow: 'hidden',
  },
  tagGreen: { backgroundColor: colors.emeraldSoft, color: colors.forestGreen },
  tagAmber: { backgroundColor: colors.amberSoft, color: colors.amber },
  tagRed: { backgroundColor: colors.redSoft, color: colors.red },
  arnText: { fontSize: 13, fontWeight: '700', color: colors.forestGreen },
  inlineErr: { fontSize: 12, color: colors.red },
  inlineWarn: { fontSize: 12, color: colors.amber },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.redSoft,
    padding: spacing.sm,
    margin: spacing.sm,
    borderRadius: 8,
  },
  errorText: { flex: 1, fontSize: 12, color: colors.red, fontWeight: '600' },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.emeraldSoft,
    padding: spacing.sm,
    margin: spacing.sm,
    borderRadius: 8,
  },
  noticeText: { flex: 1, fontSize: 12, color: colors.forestGreen, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.white,
    color: colors.navy,
    fontSize: 14,
  },
  rowButtons: { flexDirection: 'row', gap: 10, marginTop: 6 },
  halfBtn: { flex: 1 },
  thirdInput: { flex: 1 },
  authBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 8,
    backgroundColor: colors.blueSoft,
    gap: 8,
  },
  authHint: { fontSize: 12, color: colors.navy, fontWeight: '600' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  switchLabel: { flex: 1, fontSize: 12, color: colors.ink },
});
