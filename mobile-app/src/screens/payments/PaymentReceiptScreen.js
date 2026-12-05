import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert
} from 'react-native';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle,
  CreditCard,
  User,
  Calendar
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function PaymentReceiptScreen({ navigation }) {
  const [parties, setParties] = useState([]);
  const [recentPayments, setRecentPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [paymentType, setPaymentType] = useState('RECEIPT'); // 'RECEIPT' or 'PAYMENT'
  const [selectedParty, setSelectedParty] = useState(null);
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [partiesRes, paymentsRes] = await Promise.all([
        apiClient.get('/parties'),
        apiClient.get('/payments')
      ]);

      if (partiesRes.data?.success && Array.isArray(partiesRes.data.data)) {
        setParties(partiesRes.data.data);
        if (partiesRes.data.data.length > 0) {
          setSelectedParty(partiesRes.data.data[0]);
        }
      }

      if (paymentsRes.data?.success && Array.isArray(paymentsRes.data.data)) {
        setRecentPayments(paymentsRes.data.data.slice(0, 5));
      }
    } catch (err) {
      console.warn('Failed to load payment prerequisites:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmit = async () => {
    if (!selectedParty) {
      Alert.alert('Required', 'Please select a party');
      return;
    }
    const num = Number(amount);
    if (!num || num <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount greater than 0');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        partyId: selectedParty._id,
        paymentType,
        amount: num,
        paymentMode,
        referenceNumber: referenceNumber.trim(),
        notes: notes.trim()
      };

      const res = await apiClient.post('/payments', payload);
      if (res.data?.success) {
        Alert.alert(
          'Voucher Recorded',
          `${paymentType === 'RECEIPT' ? 'Receipt' : 'Payment'} voucher #${res.data.data.voucherNumber} recorded successfully!`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Payment entry failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader
        title="Record Payment / Receipt"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {/* 1. Transaction Type Toggle */}
        <View style={styles.typeToggle}>
          <TouchableOpacity
            style={[
              styles.typeTab,
              paymentType === 'RECEIPT' && styles.typeTabActiveReceipt
            ]}
            onPress={() => setPaymentType('RECEIPT')}>
            <ArrowDownLeft
              size={16}
              color={paymentType === 'RECEIPT' ? colors.green : colors.muted}
            />
            <Text
              style={[
                styles.typeTabText,
                paymentType === 'RECEIPT' && styles.typeTabTextActiveReceipt
              ]}>
              Payment In (Receipt)
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.typeTab,
              paymentType === 'PAYMENT' && styles.typeTabActivePayment
            ]}
            onPress={() => setPaymentType('PAYMENT')}>
            <ArrowUpRight
              size={16}
              color={paymentType === 'PAYMENT' ? colors.red : colors.muted}
            />
            <Text
              style={[
                styles.typeTabText,
                paymentType === 'PAYMENT' && styles.typeTabTextActivePayment
              ]}>
              Payment Out (Paid)
            </Text>
          </TouchableOpacity>
        </View>

        {/* 2. Party Selector */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>
            {paymentType === 'RECEIPT' ? 'Received From Customer:' : 'Paid To Supplier / Party:'}
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {parties.map((p) => {
              const isSelected = selectedParty?._id === p._id;
              return (
                <TouchableOpacity
                  key={p._id}
                  style={[styles.partyChip, isSelected && styles.partyChipSelected]}
                  onPress={() => setSelectedParty(p)}>
                  <Text style={[styles.partyChipName, isSelected && styles.partyChipNameSelected]}>
                    {p.name}
                  </Text>
                  <Text style={styles.partyChipSub}>{p.partyType}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {selectedParty && (
            <View style={styles.partyDetailsBox}>
              <View style={styles.partyRow}>
                <Text style={styles.partyLabel}>Current Outstanding:</Text>
                <Text
                  style={[
                    styles.partyVal,
                    { color: selectedParty.outstandingBalance > 0 ? colors.red : colors.green }
                  ]}>
                  ₹{Number(selectedParty.outstandingBalance || 0).toLocaleString('en-IN')}
                </Text>
              </View>
              <View style={styles.partyRow}>
                <Text style={styles.partyLabel}>Phone:</Text>
                <Text style={styles.partyVal}>{selectedParty.phone || 'N/A'}</Text>
              </View>
            </View>
          )}
        </View>

        {/* 3. Amount & Payment Mode */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Amount (₹) *:</Text>
          <TextInput
            style={styles.amountInput}
            keyboardType="numeric"
            value={amount}
            onChangeText={setAmount}
            placeholder="0.00"
          />

          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Payment Mode:</Text>
          <View style={styles.rowWrap}>
            {['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE'].map((mode) => {
              const isSelected = paymentMode === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  style={[styles.modeChip, isSelected && styles.modeChipSelected]}
                  onPress={() => setPaymentMode(mode)}>
                  <Text style={[styles.modeChipText, isSelected && styles.modeChipTextSelected]}>
                    {mode.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>
            Reference / UTR / Cheque Number:
          </Text>
          <TextInput
            style={styles.textInput}
            value={referenceNumber}
            onChangeText={setReferenceNumber}
            placeholder="e.g. UPI39281729102"
          />

          <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Notes / Remarks:</Text>
          <TextInput
            style={styles.textInput}
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Advance bill settlement"
          />
        </View>

        {/* 4. Submit Button */}
        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
          onPress={handleSubmit}
          disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <CheckCircle size={18} color={colors.white} />
              <Text style={styles.submitBtnText}>
                {paymentType === 'RECEIPT' ? 'Save Receipt Voucher' : 'Save Payment Voucher'}
              </Text>
            </>
          )}
        </TouchableOpacity>

        {/* 5. Recent Payments List */}
        {recentPayments.length > 0 && (
          <View style={[styles.card, { marginTop: spacing.md }]}>
            <Text style={styles.recentTitle}>Recent Transactions</Text>
            {recentPayments.map((p) => (
              <View key={p._id} style={styles.trxItem}>
                <View
                  style={[
                    styles.trxIcon,
                    p.paymentType === 'RECEIPT'
                      ? { backgroundColor: colors.greenSoft }
                      : { backgroundColor: colors.redSoft }
                  ]}>
                  {p.paymentType === 'RECEIPT' ? (
                    <ArrowDownLeft size={16} color={colors.green} />
                  ) : (
                    <ArrowUpRight size={16} color={colors.red} />
                  )}
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.trxParty}>{p.partyName}</Text>
                  <Text style={styles.trxMeta}>
                    {p.voucherNumber} · {p.paymentMode}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.trxAmount,
                    { color: p.paymentType === 'RECEIPT' ? colors.green : colors.red }
                  ]}>
                  {p.paymentType === 'RECEIPT' ? '+' : '-'} ₹{Number(p.amount).toLocaleString('en-IN')}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  backBtn: {
    padding: 6
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2
  },
  typeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: 4,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  typeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8
  },
  typeTabActiveReceipt: {
    backgroundColor: colors.greenSoft
  },
  typeTabActivePayment: {
    backgroundColor: colors.redSoft
  },
  typeTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.muted,
    marginLeft: 6
  },
  typeTabTextActiveReceipt: {
    color: colors.green
  },
  typeTabTextActivePayment: {
    color: colors.red
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 4
  },
  chipsScroll: {
    marginVertical: 4
  },
  partyChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8
  },
  partyChipSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.blue
  },
  partyChipName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink
  },
  partyChipNameSelected: {
    color: colors.blue
  },
  partyChipSub: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2
  },
  partyDetailsBox: {
    backgroundColor: colors.canvas,
    padding: spacing.sm,
    borderRadius: 8,
    marginTop: spacing.sm
  },
  partyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2
  },
  partyLabel: {
    fontSize: 11,
    color: colors.muted
  },
  partyVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink
  },
  amountInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 48,
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  modeChip: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 6
  },
  modeChipSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  modeChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.ink
  },
  modeChipTextSelected: {
    color: colors.white
  },
  textInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    color: colors.ink
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: spacing.xs
  },
  submitBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8
  },
  recentTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: spacing.sm
  },
  trxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  trxIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  trxParty: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  trxMeta: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1
  },
  trxAmount: {
    fontSize: 13,
    fontWeight: '800'
  }
});
