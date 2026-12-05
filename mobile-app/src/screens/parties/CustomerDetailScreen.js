import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert
} from 'react-native';
import {
  ArrowLeft,
  Phone,
  Mail,
  MapPin,
  Building,
  CreditCard,
  Plus,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function CustomerDetailScreen({ route, navigation }) {
  const { partyId } = route.params || {};
  const [party, setParty] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDetails = useCallback(async () => {
    try {
      const [partyRes, invoicesRes, paymentsRes] = await Promise.all([
        apiClient.get(`/parties/${partyId}`),
        apiClient.get(`/invoices?partyId=${partyId}`),
        apiClient.get('/payments')
      ]);

      if (partyRes.data?.success && partyRes.data.data) {
        setParty(partyRes.data.data);
      }

      if (invoicesRes.data?.success && Array.isArray(invoicesRes.data.data)) {
        setInvoices(invoicesRes.data.data.filter((inv) => inv.partyId?._id === partyId || inv.partyId === partyId));
      }

      if (paymentsRes.data?.success && Array.isArray(paymentsRes.data.data)) {
        setPayments(paymentsRes.data.data.filter((pay) => pay.partyId?._id === partyId || pay.partyId === partyId));
      }
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to load party details');
    } finally {
      setLoading(false);
    }
  }, [partyId]);

  useEffect(() => {
    if (partyId) {
      fetchDetails();
    }
  }, [partyId, fetchDetails]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  if (!party) {
    return (
      <View style={styles.container}>
        <AppHeader title="Party Details" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={styles.errorText}>Party account not found</Text>
        </View>
      </View>
    );
  }

  const hasDue = party.outstandingBalance > 0;
  const availableCredit = Math.max(0, (party.creditLimit || 0) - (party.outstandingBalance || 0));

  return (
    <View style={styles.container}>
      <AppHeader
        title={party.name}
        subtitle={party.partyType}
        onBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Card */}
        <View style={styles.card}>
          <View style={styles.profileTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.partyLegalName}>{party.name}</Text>
              {party.tradeName && (
                <Text style={styles.partyTradeName}>{party.tradeName}</Text>
              )}
            </View>
            <View style={styles.typeBadge}>
              <Text style={styles.typeBadgeText}>{party.partyType}</Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.contactRow}>
            <Phone size={14} color={colors.muted} />
            <Text style={styles.contactVal}>{party.phone || 'No phone'}</Text>
          </View>

          {party.gstin ? (
            <View style={styles.contactRow}>
              <Building size={14} color={colors.muted} />
              <Text style={styles.contactVal}>GSTIN: {party.gstin}</Text>
            </View>
          ) : null}

          <View style={styles.contactRow}>
            <MapPin size={14} color={colors.muted} />
            <Text style={styles.contactVal}>
              {party.address?.city || 'Bhopal'}, {party.stateName} ({party.stateCode})
            </Text>
          </View>
        </View>

        {/* Financial Balance Card */}
        <View style={styles.financialCard}>
          <View style={styles.finCol}>
            <Text style={styles.finLabel}>Outstanding Balance</Text>
            <Text
              style={[
                styles.finVal,
                { color: hasDue ? colors.red : colors.green }
              ]}>
              ₹{Number(party.outstandingBalance || 0).toLocaleString('en-IN')}
            </Text>
          </View>

          <View style={styles.finDivider} />

          <View style={styles.finCol}>
            <Text style={styles.finLabel}>Credit Limit</Text>
            <Text style={styles.finVal}>
              ₹{Number(party.creditLimit || 0).toLocaleString('en-IN')}
            </Text>
            <Text style={styles.availCreditText}>
              Available: ₹{availableCredit.toLocaleString('en-IN')}
            </Text>
          </View>
        </View>

        {/* Quick Action Buttons */}
        <View style={styles.quickActionRow}>
          <TouchableOpacity
            style={styles.actionBtnPrimary}
            onPress={() => navigation.navigate('CreateInvoice')}>
            <Receipt size={16} color={colors.white} />
            <Text style={styles.actionBtnTextPrimary}>New Invoice</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionBtnSecondary}
            onPress={() => navigation.navigate('PaymentReceipt')}>
            <CreditCard size={16} color={colors.blue} />
            <Text style={styles.actionBtnTextSecondary}>Record Receipt</Text>
          </TouchableOpacity>
        </View>

        {/* Transactions / Invoices History */}
        <View style={styles.card}>
          <Text style={styles.sectionHeaderTitle}>Invoices History ({invoices.length})</Text>
          {invoices.length > 0 ? (
            invoices.map((inv) => (
              <TouchableOpacity
                key={inv._id}
                style={styles.trxRow}
                onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: inv._id })}>
                <View style={styles.trxIcon}>
                  <Receipt size={16} color={colors.blue} />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.trxTitle}>{inv.invoiceNumber}</Text>
                  <Text style={styles.trxDate}>
                    {new Date(inv.invoiceDate || inv.createdAt).toLocaleDateString('en-IN')} · {inv.paymentStatus}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.trxAmount}>
                    ₹{Number(inv.grandTotal).toLocaleString('en-IN')}
                  </Text>
                  {inv.dueAmount > 0 && (
                    <Text style={styles.trxDue}>Due: ₹{inv.dueAmount}</Text>
                  )}
                </View>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.emptyText}>No invoices recorded for this party yet</Text>
          )}
        </View>

        {/* Payments History */}
        <View style={styles.card}>
          <Text style={styles.sectionHeaderTitle}>Payments & Receipts ({payments.length})</Text>
          {payments.length > 0 ? (
            payments.map((pay) => (
              <View key={pay._id} style={styles.trxRow}>
                <View style={[styles.trxIcon, { backgroundColor: colors.greenSoft }]}>
                  <ArrowDownLeft size={16} color={colors.green} />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.trxTitle}>{pay.voucherNumber || 'Receipt'}</Text>
                  <Text style={styles.trxDate}>
                    {new Date(pay.paymentDate || pay.createdAt).toLocaleDateString('en-IN')} · {pay.paymentMode}
                  </Text>
                </View>
                <Text style={[styles.trxAmount, { color: colors.green }]}>
                  + ₹{Number(pay.amount).toLocaleString('en-IN')}
                </Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No payments recorded for this party yet</Text>
          )}
        </View>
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
    color: colors.ink,
    flex: 1,
    marginLeft: 8
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  profileTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  partyLegalName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink
  },
  partyTradeName: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2
  },
  typeBadge: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4
  },
  typeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.blue
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5
  },
  contactVal: {
    fontSize: 12,
    color: colors.ink,
    marginLeft: 6
  },
  financialCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  finCol: {
    flex: 1
  },
  finLabel: {
    fontSize: 11,
    color: colors.muted
  },
  finVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 2
  },
  availCreditText: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2
  },
  finDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginHorizontal: spacing.sm
  },
  quickActionRow: {
    flexDirection: 'row',
    marginBottom: spacing.md
  },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    marginRight: 6
  },
  actionBtnTextPrimary: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6
  },
  actionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    marginLeft: 6
  },
  actionBtnTextSecondary: {
    color: colors.blue,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6
  },
  sectionHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: spacing.sm
  },
  trxRow: {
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
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center'
  },
  trxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  trxDate: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1
  },
  trxAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  trxDue: {
    fontSize: 10,
    color: colors.red
  },
  emptyText: {
    fontSize: 12,
    color: colors.muted,
    fontStyle: 'italic',
    paddingVertical: spacing.sm
  },
  errorText: {
    color: colors.red,
    fontSize: 14
  }
});
