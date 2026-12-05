import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  Calendar,
  FileText,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react-native';
import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import AppHeader from '../../components/AppHeader';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import SearchableSelectModal from '../../components/SearchableSelectModal';
import { apiClient } from '../../services/apiClient';
import {
  formatIsoDate,
  getIstNowParts,
  isValidIsoDate,
} from '../../utils/dateFilters';
import { formatINR } from '../../components/DashboardShared';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
} from '../../constants/expenseCategories';
import { colors, spacing } from '../../theme';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

function getTodayIstIso() {
  const { year, month, day } = getIstNowParts();
  return formatIsoDate(year, month, day);
}

function generateClientRequestId() {
  return `exp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatFileSize(bytes) {
  const num = Number(bytes) || 0;
  if (num >= 1024 * 1024) {
    return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (num >= 1024) {
    return `${Math.round(num / 1024)} KB`;
  }
  return `${num} B`;
}

export default function AddExpenseScreen({ navigation }) {
  const clientRequestIdRef = useRef(generateClientRequestId());

  const [categories, setCategories] = useState(DEFAULT_EXPENSE_CATEGORIES);
  const [parties, setParties] = useState([]);
  const [loadingMeta, setLoadingMeta] = useState(true);

  const [expenseDate, setExpenseDate] = useState(getTodayIstIso);
  const [categoryCode, setCategoryCode] = useState('');
  const [categoryLabel, setCategoryLabel] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [paidAmount, setPaidAmount] = useState('');
  const [paidAmountTouched, setPaidAmountTouched] = useState(false);

  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [selectedPartyLabel, setSelectedPartyLabel] = useState('');
  const [payeeName, setPayeeName] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [attachment, setAttachment] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadMetadata = useCallback(async () => {
    setLoadingMeta(true);
    try {
      const [catRes, partyRes] = await Promise.allSettled([
        apiClient.get('/expenses/categories'),
        apiClient.get('/parties'),
      ]);

      if (
        catRes.status === 'fulfilled' &&
        catRes.value?.data?.success &&
        Array.isArray(catRes.value.data.data) &&
        catRes.value.data.data.length > 0
      ) {
        setCategories(catRes.value.data.data);
      }

      if (
        partyRes.status === 'fulfilled' &&
        partyRes.value?.data?.success &&
        Array.isArray(partyRes.value.data.data)
      ) {
        setParties(partyRes.value.data.data);
      }
    } finally {
      setLoadingMeta(false);
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  const numericAmount = useMemo(() => {
    const parsed = parseFloat(String(amount).replace(/,/g, ''));
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : 0;
  }, [amount]);

  const numericPaidAmount = useMemo(() => {
    if (!paidAmountTouched && paidAmount === '') {
      return numericAmount;
    }
    const parsed = parseFloat(String(paidAmount).replace(/,/g, ''));
    return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : 0;
  }, [paidAmount, paidAmountTouched, numericAmount]);

  const outstandingAmount = useMemo(() => {
    if (numericAmount <= 0) return 0;
    return Math.max(0, Math.round((numericAmount - numericPaidAmount) * 100) / 100);
  }, [numericAmount, numericPaidAmount]);

  const handleAmountChange = (text) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    setAmount(cleaned);
    if (!paidAmountTouched) {
      setPaidAmount(cleaned);
    }
    setError('');
  };

  const handlePaidAmountChange = (text) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    setPaidAmountTouched(true);
    setPaidAmount(cleaned);
    setError('');
  };

  const handleQuickPaymentSplit = (mode) => {
    setPaidAmountTouched(true);
    if (mode === 'FULL') {
      setPaidAmount(amount);
    } else if (mode === 'UNPAID') {
      setPaidAmount('0');
    } else if (mode === 'HALF' && numericAmount > 0) {
      setPaidAmount(String(Math.round((numericAmount / 2) * 100) / 100));
    }
    setError('');
  };

  const categoryOptions = useMemo(() => {
    return categories.map((cat) => ({
      value: cat.code,
      label: cat.label,
      meta: `${cat.groupName || 'Indirect Expenses'}${
        cat.description ? ` · ${cat.description}` : ''
      }`,
    }));
  }, [categories]);

  const partyOptions = useMemo(() => {
    return parties.map((p) => ({
      value: String(p._id),
      label: p.name,
      meta: `${p.partyType || 'PARTY'}${p.phone ? ` · ${p.phone}` : ''}`,
    }));
  }, [parties]);

  const handleChooseAttachment = async () => {
    setError('');
    try {
      const [file] = await pick({
        type: [types.images, types.pdf],
        allowMultiSelection: false,
        mode: 'import',
      });
      if (!file) {
        return;
      }

      let mimeType = file.type;
      const ext = file.name?.split('.').pop()?.toLowerCase();
      if (!mimeType || mimeType === 'application/octet-stream') {
        if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
        else if (ext === 'png') mimeType = 'image/png';
        else if (ext === 'pdf') mimeType = 'application/pdf';
      }
      if (mimeType === 'image/jpg') {
        mimeType = 'image/jpeg';
      }

      const validMimes = ['image/jpeg', 'image/png', 'application/pdf'];
      if (!validMimes.includes(mimeType)) {
        if (mimeType?.startsWith('image/')) {
          mimeType = 'image/jpeg';
        } else {
          setError('Receipt attachment must be an image (JPG, PNG) or PDF file.');
          return;
        }
      }

      if (file.size != null && file.size > MAX_ATTACHMENT_BYTES) {
        setError('Receipt attachment must be 5 MB or smaller.');
        return;
      }

      let cleanName = file.name || `receipt_${Date.now()}`;
      if (!/\.(jpg|jpeg|png|pdf)$/i.test(cleanName)) {
        const suffix = mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/png' ? '.png' : '.jpg';
        cleanName = `${cleanName}${suffix}`;
      }

      setAttachment({
        uri: file.fileCopyUri || file.uri,
        name: cleanName,
        type: mimeType,
        size: file.size || 0,
      });
    } catch (pickErr) {
      if (isErrorWithCode(pickErr) && pickErr.code === errorCodes.OPERATION_CANCELED) {
        return;
      }
      setError('Could not pick attachment file. Please try again.');
    }
  };

  const validateForm = () => {
    if (!isValidIsoDate(expenseDate.trim())) {
      return 'Enter a valid Expense Date in YYYY-MM-DD format.';
    }
    if (!categoryCode) {
      return 'Please select an Expense Category.';
    }
    if (!title.trim()) {
      return 'Please enter an Expense Title or Description.';
    }
    if (numericAmount <= 0) {
      return 'Expense Amount must be greater than ₹0.';
    }
    const rawPaid = paidAmount.trim() === '' ? numericAmount : parseFloat(paidAmount);
    if (!Number.isFinite(rawPaid) || rawPaid < 0) {
      return 'Paid Amount must be ₹0 or greater.';
    }
    if (rawPaid > numericAmount) {
      return 'Paid Amount cannot exceed Total Expense Amount.';
    }
    return '';
  };

  const handleSubmit = async () => {
    if (submitting) {
      return;
    }

    const validationMessage = validateForm();
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setError('');
    setSubmitting(true);

    try {
      const resolvedPaid =
        paidAmount.trim() === ''
          ? numericAmount
          : Math.round(parseFloat(paidAmount) * 100) / 100;

      const fields = {
        expenseDate: expenseDate.trim(),
        categoryCode,
        title: title.trim(),
        amount: String(numericAmount),
        paymentMode,
        paidAmount: String(resolvedPaid),
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim(),
        clientRequestId: clientRequestIdRef.current,
      };

      if (selectedPartyId) {
        fields.partyId = selectedPartyId;
      } else if (payeeName.trim()) {
        fields.payeeName = payeeName.trim();
      }

      let payload;
      if (attachment) {
        const formData = new FormData();
        Object.entries(fields).forEach(([k, v]) => {
          formData.append(k, v);
        });
        formData.append('attachment', {
          uri: attachment.uri,
          name: attachment.name,
          type: attachment.type,
        });
        payload = formData;
      } else {
        payload = {
          ...fields,
          amount: numericAmount,
          paidAmount: resolvedPaid,
        };
      }

      const res = await apiClient.post('/expenses', payload);
      if (!res.data?.success || !res.data?.data?.expense) {
        throw new Error(res.data?.message || 'Unexpected response while saving expense.');
      }

      const saved = res.data.data.expense;
      const voucherNo = res.data.data.voucher?.voucherNumber || saved.voucherNumber || '';

      Alert.alert(
        'Expense Recorded',
        `${saved.expenseNumber} (${formatINR(saved.amount)}) has been saved and posted to accounting${
          voucherNo ? ` under voucher ${voucherNo}` : ''
        }.`,
        [
          {
            text: 'View Details',
            onPress: () =>
              navigation.replace('ExpenseDetail', {
                expenseId: saved._id,
                expenseNumber: saved.expenseNumber,
              }),
          },
          {
            text: 'Done',
            style: 'cancel',
            onPress: () => navigation.goBack(),
          },
        ],
      );
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to save expense. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container} testID="add-expense-screen">
      <AppHeader
        title="Add Expense"
        subtitle="Double-Entry Reconciled"
        onBack={() => navigation.goBack()}
      />

      <KeyboardAwareContainer contentContainerStyle={styles.formContent}>
        {error ? (
          <View style={styles.errorBanner} testID="add-expense-error">
            <AlertCircle size={16} color={colors.red} />
            <Text style={styles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {/* Section 1: Core Expense Details */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading}>EXPENSE DETAILS</Text>

          <Text style={styles.label}>Expense Date (YYYY-MM-DD) *</Text>
          <View style={styles.iconInputWrap}>
            <Calendar size={16} color={colors.muted} />
            <TextInput
              testID="add-expense-date"
              style={styles.iconInput}
              value={expenseDate}
              onChangeText={(text) => {
                setExpenseDate(text);
                setError('');
              }}
              placeholder="2026-11-18"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
            />
          </View>

          <SearchableSelectModal
            label="Expense Category *"
            value={categoryLabel}
            placeholder="Select expense category"
            modalTitle="Select Expense Category"
            searchPlaceholder="Search rent, salary, delivery, fuel..."
            options={categoryOptions}
            loading={loadingMeta && categories.length === 0}
            testID="add-expense-category"
            onSelect={(val, item) => {
              setCategoryCode(val);
              setCategoryLabel(item.label);
              setError('');
            }}
          />

          <Text style={styles.label}>Expense Title / Description *</Text>
          <TextInput
            testID="add-expense-title"
            style={styles.input}
            value={title}
            onChangeText={(t) => {
              setTitle(t);
              setError('');
            }}
            placeholder="e.g. November Showroom Electricity Bill"
            placeholderTextColor={colors.muted}
            maxLength={200}
          />
        </View>

        {/* Section 2: Amount & Payment Mode */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading}>AMOUNT & PAYMENT</Text>

          <Text style={styles.label}>Total Expense Amount (₹) *</Text>
          <TextInput
            testID="add-expense-amount"
            style={[styles.input, styles.amountInput]}
            value={amount}
            onChangeText={handleAmountChange}
            placeholder="0.00"
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
          />

          <Text style={styles.label}>Payment Mode *</Text>
          <View style={styles.modeGrid}>
            {EXPENSE_PAYMENT_MODES.map((m) => {
              const active = paymentMode === m.key;
              return (
                <TouchableOpacity
                  key={m.key}
                  testID={`add-expense-mode-${m.key}`}
                  activeOpacity={0.75}
                  style={[styles.modeChip, active && styles.modeChipActive]}
                  onPress={() => setPaymentMode(m.key)}>
                  <Text
                    style={[
                      styles.modeChipText,
                      active && styles.modeChipTextActive,
                    ]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.paidHeaderRow}>
            <Text style={styles.label}>Paid Amount (₹)</Text>
            <View style={styles.quickSplitRow}>
              <TouchableOpacity
                onPress={() => handleQuickPaymentSplit('FULL')}
                style={styles.quickChip}>
                <Text style={styles.quickChipText}>Full</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleQuickPaymentSplit('HALF')}
                style={styles.quickChip}>
                <Text style={styles.quickChipText}>50%</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleQuickPaymentSplit('UNPAID')}
                style={styles.quickChip}>
                <Text style={styles.quickChipText}>Unpaid</Text>
              </TouchableOpacity>
            </View>
          </View>
          <TextInput
            testID="add-expense-paid-amount"
            style={styles.input}
            value={paidAmount}
            onChangeText={handlePaidAmountChange}
            placeholder={amount || '0.00'}
            placeholderTextColor={colors.muted}
            keyboardType="decimal-pad"
          />

          <View
            style={[
              styles.outstandingBox,
              outstandingAmount > 0 && styles.outstandingBoxDue,
            ]}>
            <Text style={styles.outstandingLabel}>Outstanding Payable</Text>
            <Text
              testID="add-expense-outstanding"
              style={[
                styles.outstandingValue,
                outstandingAmount > 0 && { color: colors.amber },
              ]}>
              {formatINR(outstandingAmount)}
            </Text>
          </View>
        </View>

        {/* Section 3: Payee, Reference & Attachment */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading}>PAYEE & DOCUMENTATION (OPTIONAL)</Text>

          <SearchableSelectModal
            label="Link Supplier / Payee Party"
            value={selectedPartyLabel}
            placeholder="Optional — select party for ledger tracking"
            modalTitle="Select Supplier / Payee"
            searchPlaceholder="Search party name or phone..."
            emptyText="No parties found. You can enter a Payee Name below."
            options={partyOptions}
            loading={loadingMeta}
            testID="add-expense-party"
            onSelect={(val, item) => {
              setSelectedPartyId(val);
              setSelectedPartyLabel(item.label);
              setPayeeName(item.label);
            }}
          />

          {selectedPartyId ? (
            <TouchableOpacity
              style={styles.clearPartyBtn}
              onPress={() => {
                setSelectedPartyId('');
                setSelectedPartyLabel('');
                setPayeeName('');
              }}>
              <X size={13} color={colors.red} />
              <Text style={styles.clearPartyText}>Unlink Party</Text>
            </TouchableOpacity>
          ) : (
            <>
              <Text style={styles.label}>Payee / Vendor Name</Text>
              <TextInput
                testID="add-expense-payee-name"
                style={styles.input}
                value={payeeName}
                onChangeText={setPayeeName}
                placeholder="e.g. Landlord, Transport Agency, MSEB"
                placeholderTextColor={colors.muted}
                maxLength={140}
              />
            </>
          )}

          <Text style={styles.label}>Reference Number (Bill / UTR / Cheque No.)</Text>
          <TextInput
            testID="add-expense-ref"
            style={styles.input}
            value={referenceNumber}
            onChangeText={setReferenceNumber}
            placeholder="Optional reference number"
            placeholderTextColor={colors.muted}
            maxLength={80}
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput
            testID="add-expense-notes"
            style={[styles.input, styles.notesInput]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional remarks or bill breakdown"
            placeholderTextColor={colors.muted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            maxLength={1000}
          />

          <Text style={styles.label}>Bill / Receipt Attachment (JPG, PNG, PDF · max 5 MB)</Text>
          {attachment ? (
            <View style={styles.attachmentCard} testID="add-expense-attachment-preview">
              <View style={styles.attachmentInfo}>
                <FileText size={18} color={colors.forestGreen} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {attachment.name}
                  </Text>
                  <Text style={styles.attachmentSize}>
                    {formatFileSize(attachment.size)} · {attachment.type}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                testID="add-expense-remove-attachment"
                onPress={() => setAttachment(null)}
                style={styles.removeAttachBtn}>
                <Trash2 size={16} color={colors.red} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              testID="add-expense-attach-btn"
              activeOpacity={0.75}
              style={styles.attachBtn}
              onPress={handleChooseAttachment}>
              <Paperclip size={16} color={colors.forestGreen} />
              <Text style={styles.attachBtnText}>Attach Bill / Receipt</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.submitWrap}>
          <PrimaryButton
            title={submitting ? 'Posting to Accounting...' : 'Save Expense'}
            onPress={handleSubmit}
            loading={submitting}
            disabled={submitting}
            testID="add-expense-submit-btn"
          />
          <Text style={styles.accountingNote}>
            Automatically posts a balanced double-entry accounting voucher to your Profit & Loss, Day Book, Trial Balance, and linked Party Ledger.
          </Text>
        </View>
      </KeyboardAwareContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  formContent: {
    padding: spacing.md,
    paddingBottom: 40,
  },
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
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.red,
  },
  sectionCard: {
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
    letterSpacing: 0.6,
    marginBottom: 12,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 13,
    minHeight: 48,
    fontSize: 14.5,
    color: colors.ink,
    marginBottom: 14,
  },
  amountInput: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.navy,
  },
  notesInput: {
    minHeight: 82,
    paddingTop: 12,
  },
  iconInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 13,
    minHeight: 48,
    marginBottom: 14,
  },
  iconInput: {
    flex: 1,
    fontSize: 14.5,
    color: colors.ink,
    paddingVertical: 10,
  },
  modeGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  modeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  modeChipActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  modeChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.muted,
  },
  modeChipTextActive: {
    color: colors.white,
  },
  paidHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  quickSplitRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quickChip: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.blueDark,
  },
  outstandingBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.emeraldSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  outstandingBoxDue: {
    backgroundColor: colors.amberSoft,
    borderColor: '#FDE68A',
  },
  outstandingLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
  },
  outstandingValue: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.forestGreen,
  },
  clearPartyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: -6,
    marginBottom: 14,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: colors.redSoft,
  },
  clearPartyText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.red,
  },
  attachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.forestGreen,
    backgroundColor: colors.emeraldSoft,
    borderRadius: 12,
    paddingVertical: 14,
  },
  attachBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.forestGreen,
  },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.emeraldSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 12,
  },
  attachmentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  attachmentName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.navy,
  },
  attachmentSize: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  removeAttachBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  submitWrap: {
    marginTop: 4,
  },
  accountingNote: {
    fontSize: 11.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 16,
  },
});
