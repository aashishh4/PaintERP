import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Switch,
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
import {
  SALES_RETURN_REASONS,
  STOCK_CONDITIONS,
} from '../../constants/returnReasons';
import { colors, spacing } from '../../theme';

function getTodayIstIso() {
  const { year, month, day } = getIstNowParts();
  return formatIsoDate(year, month, day);
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export default function CreateSalesReturnScreen({ navigation }) {
  const clientRequestIdRef = useRef(
    `sr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );

  const [customers, setCustomers] = useState([]);
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [selectedPartyName, setSelectedPartyName] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');

  const [eligibleInvoices, setEligibleInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(true);

  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [loadingInvoiceDetail, setLoadingInvoiceDetail] = useState(false);

  const [returnQuantities, setReturnQuantities] = useState({});
  const [returnDate, setReturnDate] = useState(getTodayIstIso);
  const [reasonCategory, setReasonCategory] = useState('DAMAGED');
  const [reasonNote, setReasonNote] = useState('');
  const [stockCondition, setStockCondition] = useState('DAMAGED');
  const [goodsAccepted, setGoodsAccepted] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/parties')
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data)) {
          setCustomers(
            res.data.data.filter((p) => String(p.partyType).toUpperCase() !== 'SUPPLIER'),
          );
        }
      })
      .catch(() => {});
  }, []);

  const loadEligibleInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    try {
      const params = {};
      if (selectedPartyId) params.partyId = selectedPartyId;
      if (invoiceSearch.trim()) params.search = invoiceSearch.trim();
      const res = await apiClient.get('/sales/returns/eligible-invoices', { params });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setEligibleInvoices(res.data.data);
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to search invoices.');
    } finally {
      setLoadingInvoices(false);
    }
  }, [selectedPartyId, invoiceSearch]);

  useEffect(() => {
    loadEligibleInvoices();
  }, [loadEligibleInvoices]);

  const handleSelectInvoice = async (invoiceId) => {
    setError('');
    setLoadingInvoiceDetail(true);
    try {
      const res = await apiClient.get(`/sales/returns/eligible-invoices/${invoiceId}`);
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Could not load invoice items.');
      }
      const detail = res.data.data;
      setSelectedInvoice(detail);
      const initialQtys = {};
      (detail.items || []).forEach((it) => {
        initialQtys[String(it.invoiceItemId)] = 0;
      });
      setReturnQuantities(initialQtys);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load invoice details.');
    } finally {
      setLoadingInvoiceDetail(false);
    }
  };

  const handleSelectReason = (key) => {
    setReasonCategory(key);
    if (key === 'DAMAGED' || key === 'DEFECTIVE') {
      setStockCondition('DAMAGED');
    } else {
      setStockCondition('SELLABLE');
    }
    setError('');
  };

  const setItemQty = (itemId, nextVal, maxQty) => {
    const parsed = parseInt(String(nextVal).replace(/[^0-9]/g, ''), 10);
    const safe = Number.isNaN(parsed) ? 0 : Math.min(maxQty, Math.max(0, parsed));
    setReturnQuantities((prev) => ({ ...prev, [String(itemId)]: safe }));
    setError('');
  };

  const handleSelectFullReturn = () => {
    if (!selectedInvoice) return;
    const full = {};
    (selectedInvoice.items || []).forEach((it) => {
      full[String(it.invoiceItemId)] = it.remainingReturnableQuantity || 0;
    });
    setReturnQuantities(full);
    setError('');
  };

  const previewTotals = useMemo(() => {
    if (!selectedInvoice) {
      return {
        selectedItems: [],
        subTotal: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        taxTotal: 0,
        roundOff: 0,
        grandTotal: 0,
      };
    }

    let subTotal = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    const selectedItems = [];

    for (const item of selectedInvoice.items || []) {
      const qty = Number(returnQuantities[String(item.invoiceItemId)] || 0);
      if (qty <= 0) continue;

      const gross = round2(qty * item.unitPrice);
      const disc = round2((gross * (item.discountPercent || 0)) / 100);
      const taxable = round2(gross - disc);

      let lineCgst = 0;
      let lineSgst = 0;
      let lineIgst = 0;
      if (selectedInvoice.isInterState) {
        const rate = item.igstRate || item.gstRate || 0;
        lineIgst = round2((taxable * rate) / 100);
      } else {
        const cRate = item.cgstRate || (item.gstRate || 0) / 2;
        const sRate = item.sgstRate || (item.gstRate || 0) / 2;
        lineCgst = round2((taxable * cRate) / 100);
        lineSgst = round2((taxable * sRate) / 100);
      }

      subTotal = round2(subTotal + taxable);
      cgst = round2(cgst + lineCgst);
      sgst = round2(sgst + lineSgst);
      igst = round2(igst + lineIgst);

      selectedItems.push({
        invoiceItemId: item.invoiceItemId,
        productId: item.productId,
        productName: item.productName,
        packSize: item.packSize,
        batchId: item.batchId,
        batchNumber: item.batchNumber,
        returnedQuantity: qty,
        stockCondition,
      });
    }

    const taxTotal = round2(cgst + sgst + igst);
    const rawGrand = round2(subTotal + taxTotal);
    const grandTotal = Math.round(rawGrand);
    const roundOff = round2(grandTotal - rawGrand);

    return { selectedItems, subTotal, cgst, sgst, igst, taxTotal, roundOff, grandTotal };
  }, [selectedInvoice, returnQuantities, stockCondition]);

  const handleSubmit = async () => {
    if (submitting) return;
    if (!selectedInvoice) {
      setError('Please select an original Sales Invoice first.');
      return;
    }
    if (previewTotals.selectedItems.length === 0) {
      setError('Select a return quantity (> 0) for at least one product.');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/sales/returns', {
        invoiceId: selectedInvoice.invoiceId,
        partyId: selectedInvoice.partyId,
        returnDate: returnDate.trim(),
        reasonCategory,
        reason:
          reasonNote.trim() ||
          SALES_RETURN_REASONS.find((r) => r.key === reasonCategory)?.label ||
          'Goods Return',
        stockCondition,
        goodsAccepted,
        items: previewTotals.selectedItems,
        clientRequestId: clientRequestIdRef.current,
      });

      if (!res.data?.success || !res.data?.data?.salesReturn) {
        throw new Error(res.data?.message || 'Failed to record sales return.');
      }

      const saved = res.data.data.salesReturn;
      Alert.alert(
        'Sales Return Recorded',
        `${saved.returnNumber} (${formatINR(saved.grandTotal)}) posted with Credit Note ${
          saved.voucherNumber || ''
        }.`,
        [
          {
            text: 'View Details',
            onPress: () =>
              navigation.replace('SalesReturnDetail', {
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
          'Failed to create sales return. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const customerOptions = useMemo(
    () =>
      customers.map((c) => ({
        value: String(c._id),
        label: c.name,
        meta: `${c.partyType}${c.phone ? ` · ${c.phone}` : ''}`,
      })),
    [customers],
  );

  return (
    <View style={styles.container} testID="create-sales-return-screen">
      <AppHeader
        title="New Sales Return"
        subtitle="Credit Note & Inventory Return"
        onBack={() => navigation.goBack()}
      />

      <KeyboardAwareContainer contentContainerStyle={styles.content}>
        {error ? (
          <View style={styles.errorBanner} testID="create-sales-return-error">
            <AlertCircle size={16} color={colors.red} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {/* Step 1: Customer & Invoice Search */}
        <View style={styles.card}>
          <Text style={styles.sectionHeading}>1. SELECT ORIGINAL SALES INVOICE</Text>

          <SearchableSelectModal
            label="Filter by Customer (Optional)"
            value={selectedPartyName}
            placeholder="All customers — tap to filter"
            modalTitle="Select Customer"
            searchPlaceholder="Search customer name or phone..."
            options={customerOptions}
            testID="sr-customer-select"
            onSelect={(val, item) => {
              setSelectedPartyId(val);
              setSelectedPartyName(item.label);
              setSelectedInvoice(null);
            }}
          />

          {selectedPartyId ? (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => {
                setSelectedPartyId('');
                setSelectedPartyName('');
                setSelectedInvoice(null);
              }}>
              <X size={13} color={colors.red} />
              <Text style={styles.clearBtnText}>Clear Customer Filter</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.searchRow}>
            <Search size={16} color={colors.muted} />
            <TextInput
              testID="sr-invoice-search"
              style={styles.searchInput}
              value={invoiceSearch}
              onChangeText={setInvoiceSearch}
              placeholder="Search invoice number (e.g. DIS-26-27-0001)..."
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
            />
          </View>

          {loadingInvoices ? (
            <View style={styles.miniLoading}>
              <ActivityIndicator size="small" color={colors.forestGreen} />
              <Text style={styles.miniLoadingText}>Searching invoices...</Text>
            </View>
          ) : eligibleInvoices.length === 0 ? (
            <Text style={styles.emptyHint}>No active sales invoices match your filter.</Text>
          ) : (
            <View style={styles.invoiceList}>
              {eligibleInvoices.slice(0, 8).map((inv) => {
                const isSelected =
                  selectedInvoice && String(selectedInvoice.invoiceId) === String(inv.invoiceId);
                const fullyReturned = inv.totalRemainingReturnableQty <= 0;
                return (
                  <TouchableOpacity
                    key={String(inv.invoiceId)}
                    testID={`sr-invoice-option-${inv.invoiceId}`}
                    disabled={fullyReturned}
                    style={[
                      styles.invoiceOption,
                      isSelected && styles.invoiceOptionSelected,
                      fullyReturned && styles.invoiceOptionDisabled,
                    ]}
                    onPress={() => handleSelectInvoice(inv.invoiceId)}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invNum}>{inv.invoiceNumber}</Text>
                      <Text style={styles.invCust} numberOfLines={1}>
                        {inv.customerName} · {formatDateIN(inv.invoiceDate)}
                      </Text>
                      <Text style={styles.invMeta}>
                        {fullyReturned
                          ? 'Fully returned'
                          : `Returnable: ${inv.totalRemainingReturnableQty} / ${inv.totalSoldQty} units`}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.invTotal}>{formatINR(inv.grandTotal)}</Text>
                      {isSelected ? (
                        <CheckCircle2 size={16} color={colors.forestGreen} style={{ marginTop: 4 }} />
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Step 2: Select Return Items & Quantities */}
        {loadingInvoiceDetail ? (
          <View style={styles.card}>
            <ActivityIndicator size="small" color={colors.forestGreen} />
            <Text style={styles.miniLoadingText}>Loading invoice products...</Text>
          </View>
        ) : selectedInvoice ? (
          <>
            <View style={styles.card}>
              <View style={styles.itemsHeader}>
                <Text style={styles.sectionHeading}>2. RETURN PRODUCTS & QUANTITIES</Text>
                <TouchableOpacity
                  testID="sr-full-return-btn"
                  style={styles.fullBtn}
                  onPress={handleSelectFullReturn}>
                  <Text style={styles.fullBtnText}>Full Return</Text>
                </TouchableOpacity>
              </View>

              {(selectedInvoice.items || []).map((item) => {
                const qty = returnQuantities[String(item.invoiceItemId)] || 0;
                const maxQty = item.remainingReturnableQuantity || 0;
                return (
                  <View key={String(item.invoiceItemId)} style={styles.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>
                        {item.productName} ({item.packSize})
                      </Text>
                      {item.shadeName || item.shadeCode ? (
                        <Text style={styles.itemShade}>
                          Shade: {[item.shadeName, item.shadeCode].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                      <Text style={styles.itemSub}>
                        Batch: {item.batchNumber || 'STANDARD'} · Rate: {formatINR(item.unitPrice)} · GST {item.gstRate}%
                      </Text>
                      <Text style={styles.itemEligible}>
                        Sold: {item.soldQuantity} · Returned: {item.previouslyReturnedQuantity} · Max: {maxQty}
                      </Text>
                    </View>

                    <View style={styles.stepper}>
                      <TouchableOpacity
                        testID={`sr-qty-dec-${item.invoiceItemId}`}
                        disabled={qty <= 0}
                        style={styles.stepBtn}
                        onPress={() => setItemQty(item.invoiceItemId, qty - 1, maxQty)}>
                        <Minus size={14} color={qty <= 0 ? colors.mutedLight : colors.navy} />
                      </TouchableOpacity>
                      <TextInput
                        testID={`sr-qty-input-${item.invoiceItemId}`}
                        style={styles.qtyInput}
                        value={String(qty)}
                        onChangeText={(t) => setItemQty(item.invoiceItemId, t, maxQty)}
                        keyboardType="number-pad"
                        editable={maxQty > 0}
                      />
                      <TouchableOpacity
                        testID={`sr-qty-inc-${item.invoiceItemId}`}
                        disabled={qty >= maxQty}
                        style={styles.stepBtn}
                        onPress={() => setItemQty(item.invoiceItemId, qty + 1, maxQty)}>
                        <Plus size={14} color={qty >= maxQty ? colors.mutedLight : colors.navy} />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Step 3: Return Reason & Inventory Handling */}
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>3. RETURN REASON & STOCK CONDITION</Text>

              <Text style={styles.label}>Return Date (YYYY-MM-DD)</Text>
              <TextInput
                testID="sr-date-input"
                style={styles.input}
                value={returnDate}
                onChangeText={setReturnDate}
                placeholder="2026-11-18"
                maxLength={10}
              />

              <Text style={styles.label}>Return Reason *</Text>
              <View style={styles.chipWrap}>
                {SALES_RETURN_REASONS.map((r) => {
                  const active = reasonCategory === r.key;
                  return (
                    <TouchableOpacity
                      key={r.key}
                      testID={`sr-reason-${r.key}`}
                      style={[styles.reasonChip, active && styles.reasonChipActive]}
                      onPress={() => handleSelectReason(r.key)}>
                      <Text style={[styles.reasonChipText, active && styles.reasonChipTextActive]}>
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Remarks / Details</Text>
              <TextInput
                testID="sr-reason-note"
                style={styles.input}
                value={reasonNote}
                onChangeText={setReasonNote}
                placeholder="Optional inspection note"
                placeholderTextColor={colors.muted}
                maxLength={500}
              />

              <View style={styles.switchRow}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={styles.switchTitle}>Physical Goods Accepted</Text>
                  <Text style={styles.switchSub}>
                    Inventory is adjusted only when returned paint cans are physically accepted.
                  </Text>
                </View>
                <Switch
                  testID="sr-goods-accepted-switch"
                  value={goodsAccepted}
                  onValueChange={setGoodsAccepted}
                  trackColor={{ false: colors.borderDark, true: colors.forestGreen }}
                />
              </View>

              {goodsAccepted ? (
                <>
                  <Text style={styles.label}>Returned Stock Condition</Text>
                  {STOCK_CONDITIONS.map((sc) => {
                    const active = stockCondition === sc.key;
                    return (
                      <TouchableOpacity
                        key={sc.key}
                        testID={`sr-condition-${sc.key}`}
                        style={[styles.condCard, active && styles.condCardActive]}
                        onPress={() => setStockCondition(sc.key)}>
                        <Text style={[styles.condTitle, active && { color: colors.forestGreen }]}>
                          {sc.label}
                        </Text>
                        <Text style={styles.condHint}>{sc.hint}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </>
              ) : null}
            </View>

            {/* Step 4: Live GST & Credit Note Summary */}
            <View style={styles.card} testID="sr-totals-summary">
              <Text style={styles.sectionHeading}>4. CREDIT NOTE GST SUMMARY</Text>
              <SummaryLine label="Taxable Return Value" value={formatINR(previewTotals.subTotal)} />
              {selectedInvoice.isInterState ? (
                <SummaryLine label="Output IGST Reversal" value={formatINR(previewTotals.igst)} />
              ) : (
                <>
                  <SummaryLine label="Output CGST Reversal" value={formatINR(previewTotals.cgst)} />
                  <SummaryLine label="Output SGST Reversal" value={formatINR(previewTotals.sgst)} />
                </>
              )}
              {previewTotals.roundOff !== 0 ? (
                <SummaryLine label="Round Off" value={formatINR(previewTotals.roundOff)} />
              ) : null}
              <View style={styles.grandRow}>
                <Text style={styles.grandLabel}>Total Credit Note</Text>
                <Text style={styles.grandValue} testID="sr-grand-total">
                  {formatINR(previewTotals.grandTotal)}
                </Text>
              </View>
            </View>

            <PrimaryButton
              title={submitting ? 'Posting Credit Note...' : 'Post Sales Return'}
              onPress={handleSubmit}
              loading={submitting}
              disabled={submitting}
              testID="sr-submit-btn"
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
  invoiceList: { gap: 8 },
  invoiceOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 11,
    borderRadius: 11,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  invoiceOptionSelected: { backgroundColor: colors.emeraldSoft, borderColor: colors.forestGreen },
  invoiceOptionDisabled: { opacity: 0.5 },
  invNum: { fontSize: 13, fontWeight: '800', color: colors.navy },
  invCust: { fontSize: 12, color: colors.ink, marginTop: 2 },
  invMeta: { fontSize: 11, color: colors.forestGreen, fontWeight: '700', marginTop: 2 },
  invTotal: { fontSize: 13.5, fontWeight: '800', color: colors.navy },
  itemsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  fullBtn: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  fullBtnText: { fontSize: 11.5, fontWeight: '800', color: colors.blueDark },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  itemName: { fontSize: 13.5, fontWeight: '700', color: colors.navy },
  itemShade: { fontSize: 11.5, fontWeight: '700', color: colors.forestGreen, marginTop: 1 },
  itemSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  itemEligible: { fontSize: 11, fontWeight: '700', color: colors.blueDark, marginTop: 2 },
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  switchTitle: { fontSize: 13, fontWeight: '700', color: colors.navy },
  switchSub: { fontSize: 11, color: colors.muted, marginTop: 2 },
  condCard: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    marginBottom: 8,
  },
  condCardActive: { borderColor: colors.forestGreen, backgroundColor: colors.emeraldSoft },
  condTitle: { fontSize: 13, fontWeight: '800', color: colors.navy },
  condHint: { fontSize: 11, color: colors.muted, marginTop: 2 },
  sumLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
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
  grandValue: { fontSize: 16.5, fontWeight: '800', color: colors.forestGreen },
});
