import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  BookOpen,
  CreditCard,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import DateFilterBar from '../../components/DateFilterBar';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatBalanceLabel, formatDateIN } from '../../utils/dateFilters';
import { colors, spacing } from '../../theme';

function getEntryTypeBadge(type) {
  switch (type) {
    case 'INVOICE':
      return { bg: colors.blueSoft, text: colors.blueDark, label: 'INVOICE' };
    case 'PAYMENT':
      return { bg: colors.greenSoft, text: colors.green, label: 'PAYMENT' };
    case 'PURCHASE':
      return { bg: colors.amberSoft, text: colors.amber, label: 'PURCHASE' };
    case 'CREDIT_NOTE':
      return { bg: colors.purpleSoft, text: colors.purple, label: 'CREDIT NOTE' };
    case 'DEBIT_NOTE':
      return { bg: colors.redSoft, text: colors.red, label: 'DEBIT NOTE' };
    default:
      return { bg: '#F1F5F9', text: colors.ink, label: type || 'ENTRY' };
  }
}

export default function PartyLedgerDetailScreen({ route, navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canRecordPayment = hasPermission(roleInfo, 'payment:record');

  const {
    partyId,
    partyName = 'Party Ledger',
    initialDatePreset = 'ALL',
    fromDate: initialFrom = null,
    toDate: initialTo = null,
  } = route?.params || {};

  const [party, setParty] = useState(null);
  const [summary, setSummary] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [dateFilter, setDateFilter] = useState({
    preset: initialDatePreset,
    fromDate: initialFrom,
    toDate: initialTo,
  });

  const fetchStatement = useCallback(async () => {
    if (!partyId) {
      setError('Invalid party ID.');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const params = {};
      if (dateFilter.fromDate) params.fromDate = dateFilter.fromDate;
      if (dateFilter.toDate) params.toDate = dateFilter.toDate;

      const res = await apiClient.get(`/ledger/${partyId}`, { params });
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Invalid party ledger statement response.');
      }

      setParty(res.data.data.party || null);
      setSummary(res.data.data.summary || null);
      setEntries(Array.isArray(res.data.data.entries) ? res.data.data.entries : []);
    } catch (err) {
      setParty(null);
      setSummary(null);
      setEntries([]);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Unable to load party ledger statement.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [partyId, dateFilter.fromDate, dateFilter.toDate]);

  const { refreshNow } = useScreenFocusRefresh(fetchStatement, { navigation });

  useEffect(() => {
    refreshNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter.fromDate, dateFilter.toDate]);

  const handleDateRangeChange = (nextRange) => {
    setDateFilter(nextRange);
    setLoading(true);
  };

  return (
    <View style={styles.container} testID="party-ledger-detail-screen">
      <AppHeader
        title={party?.name || partyName}
        subtitle="Ledger Statement"
        onBack={() => navigation.goBack()}
        rightElement={
          canRecordPayment ? (
            <TouchableOpacity
              onPress={() => navigation.navigate('PaymentReceipt')}
              style={styles.payActionBtn}
              activeOpacity={0.7}>
              <CreditCard size={15} color={colors.white} />
              <Text style={styles.payActionText}>Pay/Rec</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Date Filter Controls */}
      <DateFilterBar
        activePreset={dateFilter.preset}
        fromDate={dateFilter.fromDate}
        toDate={dateFilter.toDate}
        onChangeRange={handleDateRangeChange}
        testIDPrefix="detail-date"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={styles.stateSub}>Loading ledger statement...</Text>
        </View>
      ) : error || !party || !summary ? (
        <View style={styles.center} testID="party-ledger-error-state">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Statement Unavailable</Text>
          <Text style={styles.stateSub}>
            {error || 'Party ledger statement could not be retrieved.'}
          </Text>
          <View style={styles.retryWrap}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                refreshNow();
              }}
            />
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                refreshNow();
              }}
              tintColor={colors.blue}
            />
          }>
          {/* 1. Party Information Card */}
          <View style={styles.partyCard}>
            <View style={styles.partyCardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.partyLegalName}>{party.name}</Text>
                {party.tradeName && party.tradeName !== party.name ? (
                  <Text style={styles.partyTradeName}>{party.tradeName}</Text>
                ) : null}
              </View>
              <View style={styles.partyTypeBadge}>
                <Text style={styles.partyTypeText}>
                  {String(party.partyType || '').replace('_', ' ')}
                </Text>
              </View>
            </View>

            <View style={styles.partyMetaGrid}>
              {party.phone ? (
                <View style={styles.metaRow}>
                  <Phone size={13} color={colors.muted} />
                  <Text style={styles.metaVal}>{party.phone}</Text>
                </View>
              ) : null}
              {party.stateName ? (
                <View style={styles.metaRow}>
                  <MapPin size={13} color={colors.muted} />
                  <Text style={styles.metaVal}>{party.stateName}</Text>
                </View>
              ) : null}
              <View style={styles.metaRow}>
                <ShieldCheck size={13} color={colors.blue} />
                <Text style={styles.metaVal}>
                  GSTIN: {party.gstin || 'Unregistered'}
                </Text>
              </View>
            </View>
          </View>

          {/* 2. Opening / Debit / Credit / Closing Balance Summary */}
          <View style={styles.summaryCard} testID="party-ledger-summary">
            <View style={styles.summaryGrid}>
              <View style={styles.summaryTile}>
                <Text style={styles.tileLabel}>Opening Balance</Text>
                <Text style={styles.tileValue} testID="ledger-opening-balance">
                  {formatBalanceLabel(summary.openingBalance)}
                </Text>
              </View>
              <View style={styles.summaryTile}>
                <Text style={styles.tileLabel}>Closing Balance</Text>
                <Text
                  testID="ledger-closing-balance"
                  style={[
                    styles.tileValue,
                    summary.closingBalance > 0
                      ? { color: colors.green }
                      : summary.closingBalance < 0
                        ? { color: colors.red }
                        : { color: colors.navy },
                  ]}>
                  {formatBalanceLabel(summary.closingBalance)}
                </Text>
              </View>
            </View>

            <View style={styles.summaryDividerH} />

            <View style={styles.summaryGrid}>
              <View style={styles.summaryTile}>
                <Text style={styles.tileLabel}>Total Debit (Dr)</Text>
                <Text
                  style={[styles.tileValue, { color: colors.blueDark }]}
                  testID="ledger-total-debit">
                  {formatINR(summary.totalDebit)}
                </Text>
              </View>
              <View style={styles.summaryTile}>
                <Text style={styles.tileLabel}>Total Credit (Cr)</Text>
                <Text
                  style={[styles.tileValue, { color: colors.emerald }]}
                  testID="ledger-total-credit">
                  {formatINR(summary.totalCredit)}
                </Text>
              </View>
            </View>
          </View>

          {/* 3. Chronological Statement Section */}
          <Text style={styles.sectionTitle}>
            Statement Entries ({entries.length})
          </Text>

          {/* Explicit Opening Balance Banner Row */}
          <View style={styles.balanceMarkerRow}>
            <Text style={styles.balanceMarkerLabel}>Opening Balance B/F</Text>
            <Text style={styles.balanceMarkerVal}>
              {formatBalanceLabel(summary.openingBalance)}
            </Text>
          </View>

          {entries.length === 0 ? (
            <View style={styles.emptyBox}>
              <BookOpen size={32} color={colors.mutedLight} />
              <Text style={styles.emptyTitle}>No Entries in Selected Period</Text>
              <Text style={styles.stateSub}>
                Opening and closing balances remain{' '}
                {formatBalanceLabel(summary.closingBalance)}.
              </Text>
            </View>
          ) : (
            entries.map((entry, idx) => {
              const badge = getEntryTypeBadge(entry.transactionType || entry.entryType);
              return (
                <View
                  key={entry._id || idx}
                  testID={`ledger-entry-row-${idx}`}
                  style={styles.entryCard}>
                  <View style={styles.entryTop}>
                    <View style={styles.entryTopLeft}>
                      <Text style={styles.entryDate}>
                        {formatDateIN(entry.date)}
                      </Text>
                      <Text style={styles.entryVoucher} numberOfLines={1}>
                        {entry.voucherNumber || entry.referenceNumber || '—'}
                      </Text>
                    </View>
                    <View
                      style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.typeBadgeText, { color: badge.text }]}>
                        {badge.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.entryParticulars}>
                    {entry.particulars || entry.description}
                  </Text>

                  <View style={styles.entryAmounts}>
                    <View style={styles.amountCol}>
                      <Text style={styles.amountLabel}>Debit</Text>
                      <Text
                        style={[
                          styles.amountVal,
                          entry.debit > 0 && { color: colors.blueDark },
                        ]}>
                        {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                      </Text>
                    </View>
                    <View style={styles.amountCol}>
                      <Text style={styles.amountLabel}>Credit</Text>
                      <Text
                        style={[
                          styles.amountVal,
                          entry.credit > 0 && { color: colors.emerald },
                        ]}>
                        {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                      </Text>
                    </View>
                    <View style={[styles.amountCol, { alignItems: 'flex-end' }]}>
                      <Text style={styles.amountLabel}>Running Bal.</Text>
                      <Text
                        style={[
                          styles.amountVal,
                          styles.runningVal,
                          entry.runningBalance > 0
                            ? { color: colors.green }
                            : entry.runningBalance < 0
                              ? { color: colors.red }
                              : { color: colors.navy },
                        ]}>
                        {formatBalanceLabel(entry.runningBalance)}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}

          {/* Explicit Closing Balance Footer Row */}
          <View style={[styles.balanceMarkerRow, styles.closingMarkerRow]}>
            <Text style={[styles.balanceMarkerLabel, { color: colors.white }]}>
              Closing Balance C/F ({summary.closingBalanceType})
            </Text>
            <Text style={[styles.balanceMarkerVal, { color: colors.gold }]}>
              {formatBalanceLabel(summary.closingBalance)}
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  payActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.blue,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  payActionText: {
    color: colors.white,
    fontSize: 11.5,
    fontWeight: '700',
  },
  content: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  partyCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  partyCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  partyLegalName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
  },
  partyTradeName: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  partyTypeBadge: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  partyTypeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.blueDark,
  },
  partyMetaGrid: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    gap: 5,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  metaVal: {
    fontSize: 12,
    color: colors.ink,
  },
  summaryCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  summaryGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryTile: {
    flex: 1,
  },
  summaryDividerH: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  tileValue: {
    fontSize: 15.5,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.navy,
    marginBottom: 8,
  },
  balanceMarkerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 8,
  },
  closingMarkerRow: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
    marginTop: 4,
  },
  balanceMarkerLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.navy,
  },
  balanceMarkerVal: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.blueDark,
  },
  entryCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  entryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    gap: 8,
  },
  entryTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  entryDate: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
  },
  entryVoucher: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.navy,
    flexShrink: 1,
  },
  typeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  typeBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  entryParticulars: {
    fontSize: 12.5,
    color: colors.ink,
    lineHeight: 18,
    marginBottom: 8,
  },
  entryAmounts: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 7,
  },
  amountCol: {
    flex: 1,
  },
  amountLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    color: colors.muted,
  },
  amountVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  runningVal: {
    fontWeight: '800',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 28,
    paddingHorizontal: spacing.lg,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 10,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 12,
  },
  stateSub: {
    fontSize: 12.5,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 5,
  },
  retryWrap: {
    width: '60%',
    marginTop: 16,
  },
});
