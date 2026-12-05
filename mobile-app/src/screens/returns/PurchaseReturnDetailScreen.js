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

export default function PurchaseReturnDetailScreen({ navigation, route }) {
  const { returnId, returnNumber } = route.params || {};
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canManage = hasPermission(roleInfo, 'purchase:manage');
  const canViewLedger = hasPermission(roleInfo, 'accounting:view');

  const [purchaseReturn, setPurchaseReturn] = useState(null);
  const [voucherEntries, setVoucherEntries] = useState([]);
  const [reversalEntries, setReversalEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [reverseModalVisible, setReverseModalVisible] = useState(false);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState('');
  const [reversing, setReversing] = useState(false);

  const fetchDetail = useCallback(async () => {
    if (!returnId) {
      setError('Missing purchase return ID.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const res = await apiClient.get(`/purchases/lifecycle/returns/${returnId}`);
      if (!res.data?.success || !res.data?.data?.purchaseReturn) {
        throw new Error('Invalid purchase return detail response.');
      }
      setPurchaseReturn(res.data.data.purchaseReturn);
      setVoucherEntries(res.data.data.voucherEntries || []);
      setReversalEntries(res.data.data.reversalEntries || []);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load purchase return details.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [returnId]);

  useScreenFocusRefresh(fetchDetail, { navigation });

  const handleConfirmReverse = async () => {
    const clean = reversalReason.trim();
    if (clean.length < 3) {
      setReversalError('Please enter a reversal reason (at least 3 characters).');
      return;
    }
    setReversalError('');
    setReversing(true);
    try {
      const res = await apiClient.post(
        `/purchases/lifecycle/returns/${returnId}/reverse`,
        { reason: clean },
      );
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Reversal failed.');
      }
      setReverseModalVisible(false);
      setReversalReason('');
      await fetchDetail();
      Alert.alert(
        'Purchase Return Reversed',
        res.data.message || 'Balanced reversal voucher posted and stock restored.',
      );
    } catch (err) {
      setReversalError(
        err?.response?.data?.message || err?.message || 'Could not reverse purchase return.',
      );
    } finally {
      setReversing(false);
    }
  };

  const isReversed = purchaseReturn?.status === 'REVERSED';

  return (
    <View style={styles.container} testID="purchase-return-detail-screen">
      <AppHeader
        title={purchaseReturn?.returnNumber || returnNumber || 'Purchase Return'}
        subtitle="Debit Note & Batch Stock Outward"
        onBack={() => navigation.goBack()}
      />

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.amber} />
          <Text style={styles.loadingText}>Loading return details...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Return</Text>
          <Text style={styles.errorText}>{error}</Text>
          <View style={{ width: '65%', marginTop: 14 }}>
            <PrimaryButton title="Retry" onPress={fetchDetail} />
          </View>
        </View>
      ) : purchaseReturn ? (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchDetail();
              }}
            />
          }>
          {isReversed ? (
            <View style={styles.reversedBanner} testID="pr-reversed-banner">
              <RotateCcw size={18} color={colors.red} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.reversedTitle}>
                  Reversed ({purchaseReturn.reversalVoucherNumber})
                </Text>
                <Text style={styles.reversedSub}>
                  Reason: {purchaseReturn.reversalReason || 'Controlled reversal'}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.badgeRow}>
              <View style={styles.badgeAmber}>
                <Text style={styles.badgeAmberText}>
                  {purchaseReturn.returnType || 'PARTIAL'} RETURN
                </Text>
              </View>
              <View style={isReversed ? styles.badgeMuted : styles.badgeGreen}>
                <Text style={isReversed ? styles.badgeMutedText : styles.badgeGreenText}>
                  {isReversed ? 'REVERSED' : 'POSTED'}
                </Text>
              </View>
            </View>

            <Text style={styles.heroTitle}>{purchaseReturn.supplierName}</Text>
            <Text style={styles.heroSub}>
              Ref Purchase: {purchaseReturn.purchaseNumber || purchaseReturn.purchaseId?.purchaseNumber} ·{' '}
              {formatDateIN(purchaseReturn.returnDate)}
            </Text>

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Debit Note Value</Text>
              <Text style={styles.totalValue} testID="pr-detail-grand-total">
                {formatINR(purchaseReturn.totalAmount)}
              </Text>
            </View>

            <DetailRow label="Taxable Value" value={formatINR(purchaseReturn.taxableAmount)} />
            {purchaseReturn.isInterState ? (
              <DetailRow label="Input IGST Reversed" value={formatINR(purchaseReturn.igstAmount)} />
            ) : (
              <>
                <DetailRow label="Input CGST Reversed" value={formatINR(purchaseReturn.cgstAmount)} />
                <DetailRow label="Input SGST Reversed" value={formatINR(purchaseReturn.sgstAmount)} />
              </>
            )}
            <DetailRow label="Reason" value={purchaseReturn.reason || purchaseReturn.reasonCategory} />

            {purchaseReturn.supplierId?._id && canViewLedger ? (
              <TouchableOpacity
                style={styles.ledgerLink}
                onPress={() =>
                  navigation.navigate('PartyLedgerDetail', {
                    partyId: purchaseReturn.supplierId._id,
                    partyName: purchaseReturn.supplierId.name,
                  })
                }>
                <BookOpen size={15} color={colors.blueDark} />
                <Text style={styles.ledgerLinkText}>Open Supplier Party Ledger</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionHeading}>RETURNED BATCH ITEMS</Text>
            {(purchaseReturn.items || []).map((item, idx) => (
              <View key={String(item._id || idx)} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>
                    {item.productName} ({item.packSize})
                  </Text>
                  <Text style={styles.itemSub}>
                    Qty: {item.quantity} × {formatINR(item.unitPrice)} · Batch: {item.batchNumber}
                  </Text>
                </View>
                <Text style={styles.itemAmt}>{formatINR(item.totalAmount)}</Text>
              </View>
            ))}
          </View>

          <View style={styles.card} testID="pr-voucher-section">
            <View style={styles.voucherHead}>
              <FileText size={15} color={colors.navy} />
              <Text style={styles.sectionHeadingInline}>
                DEBIT NOTE VOUCHER ({purchaseReturn.debitNoteVoucherId?.voucherNumber || purchaseReturn.debitNoteVoucherNumber || '—'})
              </Text>
            </View>
            {voucherEntries.map((e, i) => (
              <View key={String(e._id || i)} style={styles.entryRow}>
                <View style={[styles.drCr, e.entryType === 'DR' ? styles.drBg : styles.crBg]}>
                  <Text style={[styles.drCrText, e.entryType === 'DR' ? styles.drFg : styles.crFg]}>
                    {e.entryType}
                  </Text>
                </View>
                <Text style={styles.entryName}>{e.ledgerId?.name || 'Ledger'}</Text>
                <Text style={styles.entryAmt}>{formatINR(e.amount)}</Text>
              </View>
            ))}

            {reversalEntries.length > 0 ? (
              <View style={styles.revBox}>
                <Text style={styles.revBoxHead}>
                  REVERSAL VOUCHER ({purchaseReturn.reversalVoucherNumber})
                </Text>
                {reversalEntries.map((e, i) => (
                  <View key={String(e._id || i)} style={styles.entryRow}>
                    <View style={[styles.drCr, e.entryType === 'DR' ? styles.drBg : styles.crBg]}>
                      <Text style={[styles.drCrText, e.entryType === 'DR' ? styles.drFg : styles.crFg]}>
                        {e.entryType}
                      </Text>
                    </View>
                    <Text style={styles.entryName}>{e.ledgerId?.name || 'Ledger'}</Text>
                    <Text style={styles.entryAmt}>{formatINR(e.amount)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {!isReversed && canManage ? (
            <TouchableOpacity
              testID="pr-reverse-btn"
              style={styles.reverseBtn}
              onPress={() => {
                setReversalError('');
                setReverseModalVisible(true);
              }}>
              <RotateCcw size={16} color={colors.red} />
              <Text style={styles.reverseBtnText}>Reverse Purchase Return</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      ) : null}

      <Modal
        visible={reverseModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setReverseModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reverse Purchase Return</Text>
              <TouchableOpacity onPress={() => setReverseModalVisible(false)}>
                <X size={18} color={colors.navy} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalSub}>
              Posts an equal reversal journal voucher, restores supplier payable balance, and restores deducted batch stock.
            </Text>
            <TextInput
              testID="pr-reverse-reason-input"
              style={styles.modalInput}
              value={reversalReason}
              onChangeText={(t) => {
                setReversalReason(t);
                setReversalError('');
              }}
              placeholder="Enter reversal reason..."
              placeholderTextColor={colors.muted}
              multiline
            />
            {reversalError ? <Text style={styles.modalErr}>{reversalError}</Text> : null}
            <View style={{ marginTop: 12 }}>
              <PrimaryButton
                title={reversing ? 'Reversing...' : 'Confirm Reversal'}
                onPress={handleConfirmReverse}
                loading={reversing}
                disabled={reversing}
                testID="pr-reverse-confirm-btn"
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
  container: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.md, paddingBottom: 40 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  loadingText: { marginTop: 10, color: colors.muted },
  errorTitle: { fontSize: 16, fontWeight: '800', color: colors.navy, marginTop: 10 },
  errorText: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6 },
  reversedBanner: {
    flexDirection: 'row',
    backgroundColor: colors.redSoft,
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: spacing.md,
  },
  reversedTitle: { fontSize: 13.5, fontWeight: '800', color: colors.red },
  reversedSub: { fontSize: 12, color: colors.ink, marginTop: 2 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  badgeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  badgeAmber: { backgroundColor: colors.amberSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  badgeAmberText: { fontSize: 10.5, fontWeight: '800', color: colors.amber },
  badgeGreen: { backgroundColor: colors.emeraldSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  badgeGreenText: { fontSize: 10.5, fontWeight: '800', color: colors.forestGreen },
  badgeMuted: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  badgeMutedText: { fontSize: 10.5, fontWeight: '800', color: colors.muted },
  heroTitle: { fontSize: 17, fontWeight: '800', color: colors.navy },
  heroSub: { fontSize: 12, color: colors.muted, marginTop: 3 },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.amberSoft,
    borderRadius: 10,
    padding: 12,
    marginVertical: 12,
  },
  totalLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  totalValue: { fontSize: 17, fontWeight: '800', color: colors.amber },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  detailLabel: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  detailValue: { fontSize: 13, fontWeight: '700', color: colors.navy, textAlign: 'right', flex: 1 },
  ledgerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.blueSoft,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 10,
  },
  ledgerLinkText: { color: colors.blueDark, fontSize: 12.5, fontWeight: '700' },
  sectionHeading: { fontSize: 11, fontWeight: '800', color: colors.goldDark, marginBottom: 10 },
  voucherHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionHeadingInline: { fontSize: 11, fontWeight: '800', color: colors.goldDark },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  itemName: { fontSize: 13.5, fontWeight: '700', color: colors.navy },
  itemSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  itemAmt: { fontSize: 13.5, fontWeight: '800', color: colors.navy },
  entryRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, gap: 8 },
  drCr: { width: 30, paddingVertical: 2, borderRadius: 6, alignItems: 'center' },
  drBg: { backgroundColor: colors.blueSoft },
  crBg: { backgroundColor: colors.emeraldSoft },
  drCrText: { fontSize: 10, fontWeight: '800' },
  drFg: { color: colors.blueDark },
  crFg: { color: colors.forestGreen },
  entryName: { flex: 1, fontSize: 12.5, fontWeight: '700', color: colors.ink },
  entryAmt: { fontSize: 13, fontWeight: '800', color: colors.navy },
  revBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  revBoxHead: { fontSize: 10.5, fontWeight: '800', color: colors.red, marginBottom: 6 },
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
  reverseBtnText: { fontSize: 13.5, fontWeight: '800', color: colors.red },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: { backgroundColor: colors.white, borderRadius: 16, padding: spacing.lg },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  modalTitle: { fontSize: 16.5, fontWeight: '800', color: colors.navy },
  modalSub: { fontSize: 12.5, color: colors.muted, marginBottom: 10 },
  modalInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    minHeight: 72,
    fontSize: 14,
    color: colors.ink,
    textAlignVertical: 'top',
  },
  modalErr: { fontSize: 12, color: colors.red, marginTop: 6, fontWeight: '600' },
});
