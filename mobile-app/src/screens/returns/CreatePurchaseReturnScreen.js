import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import SearchableSelectModal from '../../components/SearchableSelectModal';
import { apiClient } from '../../services/apiClient';
import { formatINR } from '../../components/DashboardShared';
import { formatDateIN, formatIsoDate, getIstNowParts } from '../../utils/dateFilters';
import { PURCHASE_RETURN_REASONS } from '../../constants/returnReasons';
import { colors, spacing } from '../../theme';

function getTodayIstIso() {
  const { year, month, day } = getIstNowParts();
  return formatIsoDate(year, month, day);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export default function CreatePurchaseReturnScreen({ navigation }) {
  const clientRequestIdRef = useRef(
    `pr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );

  const [suppliers, setSuppliers] = useState([]);
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedSupplierName, setSelectedSupplierName] = useState('');
  const [purchaseSearch, setPurchaseSearch] = useState('');

  const [eligiblePurchases, setEligiblePurchases] = useState([]);
  const [loadingPurchases, setLoadingPurchases] = useState(true);

  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnDate, setReturnDate] = useState(getTodayIstIso);
  const [reasonCategory, setReasonCategory] = useState('DEFECTIVE');
  const [reasonNote, setReasonNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/parties')
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data)) {
          setSuppliers(
            res.data.data.filter((p) => String(p.partyType).toUpperCase() === 'SUPPLIER'),
          );
        }
      })
      .catch(() => {});
  }, []);

  const loadEligiblePurchases = useCallback(async () => {
    setLoadingPurchases(true);
    try {
      const params = {};
      if (selectedSupplierId) params.supplierId = selectedSupplierId;
      if (purchaseSearch.trim()) params.search = purchaseSearch.trim();
      const res = await apiClient.get('/purchases/lifecycle/returns/eligible-purchases', {
        params,
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setEligiblePurchases(res.data.data);
      }
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || 'Failed to search purchases.',
      );
    } finally {
      setLoadingPurchases(false);
    }
  }, [selectedSupplierId, purchaseSearch]);

  useEffect(() => {
    loadEligiblePurchases();
  }, [loadEligiblePurchases]);

  const handleSelectPurchase = async (purchaseId) => {
    setError('');
    setLoadingDetail(true);
    try {
      const res = await apiClient.get(
        `/purchases/lifecycle/returns/eligible-purchases/${purchaseId}`,
      );
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Could not load purchase bill items.');
      }
      const detail = res.data.data;
      setSelectedPurchase(detail);
      const initialQtys = {};
      (detail.items || []).forEach((it) => {
        initialQtys[String(it.purchaseItemId)] = 0;
      });
      setReturnQuantities(initialQtys);
    } catch (err) {
      setError(
        err?.response?.data?.message || err?.message || 'Failed to load purchase details.',
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const setItemQty = (itemId, nextVal, maxQty) => {
    const parsed = parseInt(String(nextVal).replace(/[^0-9]/g, ''), 10);
    const safe = Number.isNaN(parsed) ? 0 : Math.min(maxQty, Math.max(0, parsed));
    setReturnQuantities((prev) => ({ ...prev, [String(itemId)]: safe }));
    setError('');
  };

  const handleSelectFullEligible = () => {
    if (!selectedPurchase) return;
    const full = {};
    (selectedPurchase.items || []).forEach((it) => {
      full[String(it.purchaseItemId)] = it.maxReturnableQuantity || 0;
    });
    setReturnQuantities(full);
    setError('');
  };

  const previewTotals = useMemo(() => {
    if (!selectedPurchase) {
      return {
        selectedItems: [],
        taxableAmount: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        roundOff: 0,
        totalAmount: 0,
      };
    }

    let taxableAmount = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    const selectedItems = [];

    for (const item of selectedPurchase.items || []) {
      const qty = Number(returnQuantities[String(item.purchaseItemId)] || 0);
      if (qty <= 0) continue;

      const lineTaxable = round2(qty * item.unitPrice);
      const rate = Number(item.gstRate) || 0;
      let lineCgst = 0;
      let lineSgst = 0;
      let lineIgst = 0;
      if (item.isInterState) {
        lineIgst = round2((lineTaxable * rate) / 100);
      } else {
        lineCgst = round2((lineTaxable * (rate / 2)) / 100);
        lineSgst = round2((lineTaxable * (rate / 2)) / 100);
      }

      taxableAmount = round2(taxableAmount + lineTaxable);
      cgst = round2(cgst + lineCgst);
      sgst = round2(sgst + lineSgst);
      igst = round2(igst + lineIgst);

      selectedItems.push({
        purchaseItemId: item.purchaseItemId,
        productId: item.productId,
        packSize: item.packSize,
        batchNumber: item.batchNumber,
        quantity: qty,
      });
    }

    const rawTotal = round2(taxableAmount + cgst + sgst + igst);
    const totalAmount = Math.round(rawTotal);
    const roundOff = round2(totalAmount - rawTotal);

    return { selectedItems, taxableAmount, cgst, sgst, igst, roundOff, totalAmount };
  }, [selectedPurchase, returnQuantities]);

  const handleSubmit = async () => {
    if (submitting) return;
    if (!selectedPurchase) {
      setError('Please select an original Purchase / GRN bill first.');
      return;
    }
    if (previewTotals.selectedItems.length === 0) {
      setError('Select a return quantity (> 0) for at least one eligible batch item.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/purchases/lifecycle/returns', {
        purchaseId: selectedPurchase.purchaseId,
        supplierId: selectedPurchase.supplierId,
        returnDate: returnDate.trim(),
        reasonCategory,
        reason:
          reasonNote.trim() ||
          PURCHASE_RETURN_REASONS.find((r) => r.key === reasonCategory)?.label ||
          'Supplier Return',
        items: previewTotals.selectedItems,
        clientRequestId: clientRequestIdRef.current,
      });

      if (!res.data?.success || !res.data?.data?.purchaseReturn) {
        throw new Error(res.data?.message || 'Failed to record purchase return.');
      }

      const saved = res.data.data.purchaseReturn;
      Alert.alert(
        'Purchase Return Recorded',
        `${saved.returnNumber} (${formatINR(saved.totalAmount)}) posted with Debit Note ${
          saved.debitNoteVoucherNumber || ''
        }.`,
        [
          {
            text: 'View Details',
            onPress: () =>
              navigation.replace('PurchaseReturnDetail', {
                returnId: saved._id,
                returnNumber: saved.returnNumber,
              }),
          },
          { text: 'Done', style: 'cancel', onPress: () => navigation.goBack() },
        ],
      );
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to create purchase return. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const supplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: String(s._id),
        label: s.name,
        meta: s.phone || s.gstin || 'SUPPLIER',
      })),
    [suppliers],
  );

  return (
    <View style={styles.container} testID="create-purchase-return-screen">
      <AppHeader
        title="New Purchase Return"
        subtitle="Debit Note & Batch Stock Outward"
        onBack={() => navigation.goBack()}
      />

      <KeyboardAwareContainer contentContainerStyle={styles.content}>
        {error ? (
          <View style={styles.errorBanner} testID="create-purchase-return-error">
            <AlertCircle size={16} color={colors.red} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {/* Step 1: Supplier & Purchase Search */}
        <View style={styles.card}>
          <Text style={styles.sectionHeading}>1. SELECT ORIGINAL PURCHASE / GRN</Text>

          <SearchableSelectModal
            label="Filter by Supplier (Optional)"
            value={selectedSupplierName}
            placeholder="All suppliers — tap to filter"
            modalTitle="Select Supplier"
            searchPlaceholder="Search supplier name..."
            options={supplierOptions}
            testID="pr-supplier-select"
            onSelect={(val, item) => {
              setSelectedSupplierId(val);
              setSelectedSupplierName(item.label);
              setSelectedPurchase(null);
            }}
          />

          {selectedSupplierId ? (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => {
                setSelectedSupplierId('');
                setSelectedSupplierName('');
                setSelectedPurchase(null);
              }}>
              <X size={13} color={colors.red} />
              <Text style={styles.clearBtnText}>Clear Supplier Filter</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.searchRow}>
            <Search size={16} color={colors.muted} />
            <TextInput
              testID="pr-purchase-search"
              style={styles.searchInput}
              value={purchaseSearch}
              onChangeText={setPurchaseSearch}
              placeholder="Search purchase # or supplier invoice #..."
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
            />
          </View>

          {loadingPurchases ? (
            <View style={styles.miniLoading}>
              <ActivityIndicator size="small" color={colors.amber} />
              <Text style={styles.miniLoadingText}>Searching purchase bills...</Text>
            </View>
          ) : eligiblePurchases.length === 0 ? (
            <Text style={styles.emptyHint}>No purchases match your search.</Text>
          ) : (
            <View style={styles.listGap}>
              {eligiblePurchases.slice(0, 8).map((pur) => {
                const isSelected =
                  selectedPurchase && String(selectedPurchase.purchaseId) === String(pur.purchaseId);
                const noneEligible = pur.totalMaxReturnableQty <= 0;
                return (
                  <TouchableOpacity
                    key={String(pur.purchaseId)}
                    testID={`pr-purchase-option-${pur.purchaseId}`}
                    disabled={noneEligible}
                    style={[
                      styles.optionCard,
                      isSelected && styles.optionCardSelected,
                      noneEligible && styles.optionCardDisabled,
                    ]}
                    onPress={() => handleSelectPurchase(pur.purchaseId)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.purNum}>{pur.purchaseNumber}</Text>
                      <Text style={styles.purSup} numberOfLines={1}>
                        {pur.supplierName} · {formatDateIN(pur.purchaseDate)}
                      </Text>
                      <Text style={styles.purMeta}>
                        {noneEligible
                          ? 'No returnable batch stock remaining'
                          : `Eligible to return: ${pur.totalMaxReturnableQty} / ${pur.totalPurchasedQty} units`}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.purTotal}>{formatINR(pur.grandTotal)}</Text>
                      {isSelected ? (
                        <CheckCircle2 size={16} color={colors.amber} style={{ marginTop: 4 }} />
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Step 2: Eligible Batch Items */}
        {loadingDetail ? (
          <View style={styles.card}>
            <ActivityIndicator size="small" color={colors.amber} />
            <Text style={styles.miniLoadingText}>Loading purchased batch items...</Text>
          </View>
        ) : selectedPurchase ? (
          <>
            <View style={styles.card}>
              <View style={styles.itemsHeader}>
                <Text style={styles.sectionHeading}>2. RETURN QUANTITIES BY BATCH</Text>
                <TouchableOpacity
                  testID="pr-full-return-btn"
                  style={styles.fullBtn}
                  onPress={handleSelectFullEligible}>
                  <Text style={styles.fullBtnText}>Max Eligible</Text>
                </TouchableOpacity>
              </View>

              {(selectedPurchase.items || []).map((item) => {
                const qty = returnQuantities[String(item.purchaseItemId)] || 0;
                const maxQty = item.maxReturnableQuantity || 0;
                return (
                  <View key={String(item.purchaseItemId)} style={styles.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>
                        {item.productName} ({item.packSize})
                      </Text>
                      <Text style={styles.itemSub}>
                        Batch: {item.batchNumber} · Cost: {formatINR(item.unitPrice)} · GST {item.gstRate}%
                      </Text>
                      <Text style={styles.itemEligible}>
                        Purchased: {item.purchasedQuantity} · In Stock: {item.batchAvailableQuantity} · Max Return: {maxQty}
                      </Text>
                    </View>

                    <View style={styles.stepper}>
                      <TouchableOpacity
                        testID={`pr-qty-dec-${item.purchaseItemId}`}
                        disabled={qty <= 0}
                        style={styles.stepBtn}
                        onPress={() => setItemQty(item.purchaseItemId, qty - 1, maxQty)}>
                        <Minus size={14} color={qty <= 0 ? colors.mutedLight : colors.navy} />
                      </TouchableOpacity>
                      <TextInput
                        testID={`pr-qty-input-${item.purchaseItemId}`}
                        style={styles.qtyInput}
                        value={String(qty)}
                        onChangeText={(t) => setItemQty(item.purchaseItemId, t, maxQty)}
                        keyboardType="number-pad"
                        editable={maxQty > 0}
                      />
                      <TouchableOpacity
                        testID={`pr-qty-inc-${item.purchaseItemId}`}
                        disabled={qty >= maxQty}
                        style={styles.stepBtn}
                        onPress={() => setItemQty(item.purchaseItemId, qty + 1, maxQty)}>
                        <Plus size={14} color={qty >= maxQty ? colors.mutedLight : colors.navy} />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Step 3: Return Reason */}
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>3. RETURN REASON</Text>

              <Text style={styles.label}>Return Date (YYYY-MM-DD)</Text>
              <TextInput
                testID="pr-date-input"
                style={styles.input}
                value={returnDate}
                onChangeText={setReturnDate}
                maxLength={10}
              />

              <Text style={styles.label}>Reason Category *</Text>
              <View style={styles.chipWrap}>
                {PURCHASE_RETURN_REASONS.map((r) => {
                  const active = reasonCategory === r.key;
                  return (
                    <TouchableOpacity
                      key={r.key}
                      testID={`pr-reason-${r.key}`}
                      style={[styles.reasonChip, active && styles.reasonChipActive]}
                      onPress={() => setReasonCategory(r.key)}>
                      <Text style={[styles.reasonChipText, active && styles.reasonChipTextActive]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Remarks</Text>
              <TextInput
                testID="pr-reason-note"
                style={styles.input}
                value={reasonNote}
                onChangeText={setReasonNote}
                placeholder="Batch quality issue or dispatch remarks"
                placeholderTextColor={colors.muted}
                maxLength={500}
              />
            </View>

            {/* Step 4: Debit Note Preview */}
            <View style={styles.card} testID="pr-totals-summary">
              <Text style={styles.sectionHeading}>4. DEBIT NOTE GST SUMMARY</Text>
              <SummaryLine label="Taxable Return Value" value={formatINR(previewTotals.taxableAmount)} />
              {selectedPurchase.isInterState ? (
                <SummaryLine label="Input IGST Reversal" value={formatINR(previewTotals.igst)} />
              ) : (
                <>
                  <SummaryLine label="Input CGST Reversal" value={formatINR(previewTotals.cgst)} />
                  <SummaryLine label="Input SGST Reversal" value={formatINR(previewTotals.sgst)} />
                </>
              )}
              {previewTotals.roundOff !== 0 ? (
                <SummaryLine label="Round Off" value={formatINR(previewTotals.roundOff)} />
              ) : null}
              <View style={styles.grandRow}>
                <Text style={styles.grandLabel}>Total Debit Note</Text>
                <Text style={styles.grandValue} testID="pr-grand-total">
                  {formatINR(previewTotals.totalAmount)}
                </Text>
              </View>
            </View>

            <PrimaryButton
              title={submitting ? 'Posting Debit Note...' : 'Post Purchase Return'}
              onPress={handleSubmit}
              loading={submitting}
              disabled={submitting}
              testID="pr-submit-btn"
            />
          </>
        ) : null}
      </KeyboardAwareContainer>
    </View>
  );
}

function SummaryLine({ label, value }) {
  return (
    <View style={styles.sumLine}>
      <Text style={styles.sumLabel}>{label}</Text>
      <Text style={styles.sumValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.md, paddingBottom: 40 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: spacing.md,
  },
  errorBannerText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: colors.red },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.goldDark,
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: -6,
    marginBottom: 10,
    backgroundColor: colors.redSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  clearBtnText: { fontSize: 11.5, fontWeight: '700', color: colors.red },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 44,
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.ink },
  miniLoading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  miniLoadingText: { fontSize: 12.5, color: colors.muted },
  emptyHint: { fontSize: 12.5, color: colors.muted, paddingVertical: 8 },
  listGap: { gap: 8 },
  optionCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 11,
    borderRadius: 11,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionCardSelected: { backgroundColor: colors.amberSoft, borderColor: colors.amber },
  optionCardDisabled: { opacity: 0.5 },
  purNum: { fontSize: 13, fontWeight: '800', color: colors.navy },
  purSup: { fontSize: 12, color: colors.ink, marginTop: 2 },
  purMeta: { fontSize: 11, color: colors.amber, fontWeight: '700', marginTop: 2 },
  purTotal: { fontSize: 13.5, fontWeight: '800', color: colors.navy },
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  fullBtn: {
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  fullBtnText: { fontSize: 11.5, fontWeight: '800', color: colors.amber },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  itemName: { fontSize: 13.5, fontWeight: '700', color: colors.navy },
  itemSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  itemEligible: { fontSize: 11, fontWeight: '700', color: colors.amber, marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyInput: {
    width: 42,
    height: 32,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.navy,
    backgroundColor: colors.white,
    paddingVertical: 0,
  },
  label: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginBottom: 6, marginTop: 4 },
  input: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 14,
    color: colors.ink,
    marginBottom: 12,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 },
  reasonChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reasonChipActive: { backgroundColor: colors.navy, borderColor: colors.navy },
  reasonChipText: { fontSize: 12, fontWeight: '700', color: colors.muted },
  reasonChipTextActive: { color: colors.white },
  sumLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 },
  sumLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  sumValue: { fontSize: 13.5, fontWeight: '700', color: colors.navy },
  grandRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 8,
    paddingTop: 10,
  },
  grandLabel: { fontSize: 14.5, fontWeight: '800', color: colors.navy },
  grandValue: { fontSize: 16.5, fontWeight: '800', color: colors.amber },
});
