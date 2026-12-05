import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  BookOpen,
  FileText,
  Paperclip,
  RotateCcw,
  X,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatDateIN } from '../../utils/dateFilters';
import { colors, spacing } from '../../theme';

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

export default function ExpenseDetailScreen({ navigation, route }) {
  const { expenseId, expenseNumber } = route.params || {};
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canManage = hasPermission(roleInfo, 'expenses:manage');
  const canViewLedger = hasPermission(roleInfo, 'accounting:view');

  const [expense, setExpense] = useState(null);
  const [voucherEntries, setVoucherEntries] = useState([]);
  const [reversalEntries, setReversalEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [reverseModalVisible, setReverseModalVisible] = useState(false);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState('');
  const [reversing, setReversing] = useState(false);

  const fetchExpenseDetail = useCallback(async () => {
    if (!expenseId) {
      setError('Missing expense reference.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const res = await apiClient.get(`/expenses/${expenseId}`);
      if (!res.data?.success || !res.data?.data?.expense) {
        throw new Error('Invalid expense detail response received from server.');
      }
      setExpense(res.data.data.expense);
      setVoucherEntries(
        Array.isArray(res.data.data.voucherEntries) ? res.data.data.voucherEntries : [],
      );
      setReversalEntries(
        Array.isArray(res.data.data.reversalEntries) ? res.data.data.reversalEntries : [],
      );
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load expense details. Please try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [expenseId]);

  useScreenFocusRefresh(fetchExpenseDetail, { navigation });

  const handleConfirmReverse = async () => {
    const cleanReason = reversalReason.trim();
    if (cleanReason.length < 3) {
      setReversalError('Please enter a reversal reason (at least 3 characters).');
      return;
    }

    setReversalError('');
    setReversing(true);
    try {
      const res = await apiClient.post(`/expenses/${expenseId}/reverse`, {
        reason: cleanReason,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Failed to reverse expense.');
      }
      setReverseModalVisible(false);
      setReversalReason('');
      await fetchExpenseDetail();
      Alert.alert(
        'Expense Reversed',
        res.data?.message || 'A balanced reversal voucher has been posted.',
      );
    } catch (err) {
      setReversalError(
        err?.response?.data?.message ||
          err?.message ||
          'Could not reverse expense. Please try again.',
      );
    } finally {
      setReversing(false);
    }
  };

  const isReversed = expense?.status === 'REVERSED';

  return (
    <View style={styles.container} testID="expense-detail-screen">
      <AppHeader
        title={expense?.expenseNumber || expenseNumber || 'Expense Details'}
        subtitle={expense?.categoryLabel || 'Accounting Voucher Record'}
        onBack={() => navigation.goBack()}
      />

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.forestGreen} />
          <Text style={styles.loadingText}>Loading expense details...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox} testID="expense-detail-error">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Expense</Text>
          <Text style={styles.errorText}>{error}</Text>
          <View style={{ width: '65%', marginTop: 14 }}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                fetchExpenseDetail();
              }}
              testID="expense-detail-retry-btn"
            />
          </View>
        </View>
      ) : expense ? (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchExpenseDetail();
              }}
              colors={[colors.forestGreen]}
            />
          }>
          {/* Reversed Notice Banner */}
          {isReversed ? (
            <View style={styles.reversedBanner} testID="expense-reversed-banner">
              <RotateCcw size={18} color={colors.red} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.reversedBannerTitle}>
                  Expense Reversed ({expense.reversalVoucherNumber || 'Journal Reversal'})
                </Text>
                <Text style={styles.reversedBannerSub}>
                  Reason: {expense.reversalReason || 'Controlled reversal'}
                </Text>
                {expense.reversedAt ? (
                  <Text style={styles.reversedBannerMeta}>
                    Reversed on {formatDateIN(expense.reversedAt)}
                    {expense.reversedBy?.name ? ` by ${expense.reversedBy.name}` : ''}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Hero Summary Card */}
          <View style={styles.heroCard}>
            <View style={styles.badgeRow}>
              <View style={styles.categoryBadge}>
                <Text style={styles.categoryBadgeText}>{expense.categoryLabel}</Text>
              </View>
              <View
                style={[
                  styles.statusPill,
                  isReversed
                    ? { backgroundColor: '#F1F5F9' }
                    : expense.paymentStatus === 'PAID'
                    ? { backgroundColor: colors.greenSoft }
                    : expense.paymentStatus === 'PARTIAL'
                    ? { backgroundColor: colors.amberSoft }
                    : { backgroundColor: colors.redSoft },
                ]}>
                <Text
                  style={[
                    styles.statusPillText,
                    isReversed
                      ? { color: colors.muted }
                      : expense.paymentStatus === 'PAID'
                      ? { color: colors.green }
                      : expense.paymentStatus === 'PARTIAL'
                      ? { color: colors.amber }
                      : { color: colors.red },
                  ]}>
                  {isReversed ? 'REVERSED' : expense.paymentStatus}
                </Text>
              </View>
            </View>

            <Text style={styles.heroTitle}>{expense.title}</Text>
            <Text style={styles.heroDate}>
              Expense Date: {formatDateIN(expense.expenseDate)} ·{' '}
              {expense.accountGroupName || 'Indirect Expenses'}
            </Text>

            <View style={styles.amountStrip}>
              <View style={styles.amountBox}>
                <Text style={styles.amountBoxLabel}>TOTAL AMOUNT</Text>
                <Text style={styles.amountBoxValue} testID="expense-detail-amount">
                  {formatINR(expense.amount)}
                </Text>
              </View>
              <View style={styles.amountDivider} />
              <View style={styles.amountBox}>
                <Text style={styles.amountBoxLabel}>PAID</Text>
                <Text style={[styles.amountBoxValue, { color: colors.green }]}>
                  {formatINR(expense.paidAmount)}
                </Text>
              </View>
              <View style={styles.amountDivider} />
              <View style={styles.amountBox}>
                <Text style={styles.amountBoxLabel}>OUTSTANDING</Text>
                <Text
                  style={[
                    styles.amountBoxValue,
                    Number(expense.outstandingAmount) > 0
                      ? { color: colors.amber }
                      : { color: colors.muted },
                  ]}>
                  {formatINR(expense.outstandingAmount)}
                </Text>
              </View>
            </View>
          </View>

          {/* Payment & Payee Information */}
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>PAYMENT & PAYEE INFORMATION</Text>
            <DetailRow label="Expense Number" value={expense.expenseNumber} />
            <DetailRow label="Payment Mode" value={expense.paymentMode} />
            <DetailRow
              label="Payee / Supplier"
              value={expense.partyId?.name || expense.payeeName || 'Not specified'}
            />
            <DetailRow
              label="Reference No."
              value={expense.referenceNumber || '—'}
            />
            <DetailRow
              label="Expense Ledger"
              value={expense.expenseLedgerId?.name || expense.categoryLabel}
            />
            {expense.createdBy?.name ? (
              <DetailRow label="Recorded By" value={expense.createdBy.name} />
            ) : null}
            {expense.notes ? (
              <View style={styles.notesBlock}>
                <Text style={styles.notesLabel}>Notes</Text>
                <Text style={styles.notesText}>{expense.notes}</Text>
              </View>
            ) : null}

            {expense.partyId?._id && canViewLedger ? (
              <TouchableOpacity
                testID="expense-view-party-ledger-btn"
                activeOpacity={0.75}
                style={styles.partyLedgerLink}
                onPress={() =>
                  navigation.navigate('PartyLedgerDetail', {
                    partyId: expense.partyId._id,
                    partyName: expense.partyId.name,
                  })
                }>
                <BookOpen size={15} color={colors.blueDark} />
                <Text style={styles.partyLedgerLinkText}>
                  Open {expense.partyId.name} Party Ledger
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Bill / Receipt Attachment */}
          {expense.attachment?.storedName ? (
            <View style={styles.sectionCard} testID="expense-attachment-section">
              <Text style={styles.sectionTitle}>BILL / RECEIPT ATTACHMENT</Text>
              <View style={styles.attachRow}>
                <View style={styles.attachIconBox}>
                  <Paperclip size={18} color={colors.forestGreen} />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.attachName} numberOfLines={2}>
                    {expense.attachment.originalName}
                  </Text>
                  <Text style={styles.attachMeta}>
                    {expense.attachment.mimeType} · {formatBytes(expense.attachment.size)}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Double-Entry Accounting Voucher Reference */}
          <View style={styles.sectionCard} testID="expense-voucher-section">
            <View style={styles.voucherHeaderRow}>
              <FileText size={15} color={colors.navy} />
              <Text style={styles.sectionTitleInline}>
                DOUBLE-ENTRY ACCOUNTING VOUCHER
              </Text>
            </View>
            <DetailRow
              label="Voucher Number"
              value={expense.voucherId?.voucherNumber || expense.voucherNumber || '—'}
            />
            <DetailRow
              label="Voucher Type"
              value={expense.voucherId?.voucherType || 'PAYMENT'}
            />
            <DetailRow
              label="Total Debit / Credit"
              value={`${formatINR(expense.voucherId?.totalDebit || expense.amount)} / ${formatINR(
                expense.voucherId?.totalCredit || expense.amount,
              )}`}
            />

            {voucherEntries.length > 0 ? (
              <View style={styles.entriesBox}>
                <Text style={styles.entriesHeading}>POSTED LEDGER LINES</Text>
                {voucherEntries.map((entry, idx) => (
                  <View
                    key={String(entry._id || idx)}
                    style={[
                      styles.entryRow,
                      idx < voucherEntries.length - 1 && styles.entryRowBorder,
                    ]}>
                    <View
                      style={[
                        styles.drCrBadge,
                        entry.entryType === 'DR' ? styles.drBadge : styles.crBadge,
                      ]}>
                      <Text
                        style={[
                          styles.drCrText,
                          entry.entryType === 'DR' ? styles.drText : styles.crText,
                        ]}>
                        {entry.entryType}
                      </Text>
                    </View>
                    <Text style={styles.entryLedgerName} numberOfLines={1}>
                      {entry.ledgerId?.name || 'Account Ledger'}
                    </Text>
                    <Text style={styles.entryAmount}>{formatINR(entry.amount)}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {reversalEntries.length > 0 ? (
              <View style={[styles.entriesBox, styles.reversalEntriesBox]}>
                <Text style={[styles.entriesHeading, { color: colors.red }]}>
                  REVERSAL VOUCHER ({expense.reversalVoucherNumber})
                </Text>
                {reversalEntries.map((entry, idx) => (
                  <View
                    key={String(entry._id || idx)}
                    style={[
                      styles.entryRow,
                      idx < reversalEntries.length - 1 && styles.entryRowBorder,
                    ]}>
                    <View
                      style={[
                        styles.drCrBadge,
                        entry.entryType === 'DR' ? styles.drBadge : styles.crBadge,
                      ]}>
                      <Text
                        style={[
                          styles.drCrText,
                          entry.entryType === 'DR' ? styles.drText : styles.crText,
                        ]}>
                        {entry.entryType}
                      </Text>
                    </View>
                    <Text style={styles.entryLedgerName} numberOfLines={1}>
                      {entry.ledgerId?.name || 'Account Ledger'}
                    </Text>
                    <Text style={styles.entryAmount}>{formatINR(entry.amount)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {/* Controlled Reversal Action */}
          {!isReversed && canManage ? (
            <View style={styles.reversalActionCard}>
              <Text style={styles.reversalPolicyText}>
                Posted expenses are immutable to preserve double-entry audit trails. Need to correct this entry? Reverse it cleanly and record a fresh expense.
              </Text>
              <TouchableOpacity
                testID="expense-reverse-btn"
                activeOpacity={0.75}
                style={styles.reverseBtn}
                onPress={() => {
                  setReversalError('');
                  setReverseModalVisible(true);
                }}>
                <RotateCcw size={16} color={colors.red} />
                <Text style={styles.reverseBtnText}>Reverse Expense</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      ) : null}

      {/* Reversal Reason Modal */}
      <Modal
        visible={reverseModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setReverseModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reverse Expense</Text>
              <TouchableOpacity
                onPress={() => setReverseModalVisible(false)}
                style={styles.modalCloseBtn}>
                <X size={18} color={colors.navy} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              This will post an equal and opposite reversal journal voucher for{' '}
              {expense?.expenseNumber} ({formatINR(expense?.amount || 0)}) and restore ledger balances.
            </Text>
            <Text style={styles.modalInputLabel}>Reversal Reason *</Text>
            <TextInput
              testID="expense-reverse-reason-input"
              style={styles.modalInput}
              value={reversalReason}
              onChangeText={(t) => {
                setReversalReason(t);
                setReversalError('');
              }}
              placeholder="e.g. Wrong amount entered / Duplicate bill"
              placeholderTextColor={colors.muted}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={500}
            />
            {reversalError ? (
              <Text style={styles.modalError}>{reversalError}</Text>
            ) : null}
            <View style={{ marginTop: 14 }}>
              <PrimaryButton
                title={reversing ? 'Posting Reversal...' : 'Confirm Reversal'}
                onPress={handleConfirmReverse}
                loading={reversing}
                disabled={reversing}
                testID="expense-reverse-confirm-btn"
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function DetailRow({ label, value }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13.5,
    color: colors.muted,
    fontWeight: '600',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 10,
  },
  errorText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  reversedBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: spacing.md,
  },
  reversedBannerTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.red,
  },
  reversedBannerSub: {
    fontSize: 12.5,
    color: colors.ink,
    marginTop: 3,
  },
  reversedBannerMeta: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 3,
  },
  heroCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryBadge: {
    backgroundColor: colors.emeraldSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  categoryBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.forestGreen,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  heroTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
  },
  heroDate: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 4,
  },
  amountStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 12,
    padding: 12,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  amountBox: {
    flex: 1,
    alignItems: 'center',
  },
  amountDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.border,
  },
  amountBoxLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.4,
  },
  amountBoxValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 3,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.goldDark,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  voucherHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  sectionTitleInline: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.goldDark,
    letterSpacing: 0.6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  detailLabel: {
    fontSize: 12.5,
    color: colors.muted,
    fontWeight: '600',
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 13,
    fontWeight: '700',
    color: colors.navy,
  },
  notesBlock: {
    marginTop: 10,
    backgroundColor: colors.canvas,
    borderRadius: 10,
    padding: 10,
  },
  notesLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 4,
  },
  notesText: {
    fontSize: 13,
    color: colors.ink,
    lineHeight: 18,
  },
  partyLedgerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: colors.blueSoft,
    paddingVertical: 10,
    borderRadius: 10,
  },
  partyLedgerLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.blueDark,
  },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  attachIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.emeraldSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.navy,
  },
  attachMeta: {
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 2,
  },
  entriesBox: {
    marginTop: 12,
    backgroundColor: colors.canvas,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reversalEntriesBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  entriesHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.muted,
    marginBottom: 8,
    letterSpacing: 0.4,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    gap: 8,
  },
  entryRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  drCrBadge: {
    width: 30,
    paddingVertical: 2,
    borderRadius: 6,
    alignItems: 'center',
  },
  drBadge: {
    backgroundColor: colors.blueSoft,
  },
  crBadge: {
    backgroundColor: colors.emeraldSoft,
  },
  drCrText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  drText: {
    color: colors.blueDark,
  },
  crText: {
    color: colors.forestGreen,
  },
  entryLedgerName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
  },
  entryAmount: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.navy,
  },
  reversalActionCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  reversalPolicyText: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginBottom: 12,
  },
  reverseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 11,
    paddingVertical: 13,
  },
  reverseBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.red,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSub: {
    fontSize: 12.5,
    color: colors.muted,
    lineHeight: 18,
    marginBottom: 12,
  },
  modalInputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  modalInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    minHeight: 78,
    fontSize: 14,
    color: colors.ink,
  },
  modalError: {
    color: colors.red,
    fontSize: 12,
    marginTop: 8,
    fontWeight: '600',
  },
});
