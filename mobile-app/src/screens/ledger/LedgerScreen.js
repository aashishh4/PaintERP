import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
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
  ChevronRight,
  Search,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import DateFilterBar from '../../components/DateFilterBar';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatBalanceLabel } from '../../utils/dateFilters';
import { colors, spacing } from '../../theme';

export default function LedgerScreen({ navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);

  const [ledgers, setLedgers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [partyTypeFilter, setPartyTypeFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState({
    preset: 'ALL',
    fromDate: null,
    toDate: null,
  });

  // Role-aware party filter options
  const partyFilters = useMemo(() => {
    if (roleInfo.isDistributor) {
      return [
        { key: 'ALL', label: 'All Parties' },
        { key: 'DEALER', label: 'Dealers' },
        { key: 'CUSTOMER', label: 'Customers' },
        { key: 'SUPPLIER', label: 'Mfg / Suppliers' },
        { key: 'RETAILER', label: 'Retailers' },
        { key: 'CONTRACTOR', label: 'Contractors' },
        { key: 'PAINTER', label: 'Painters' },
      ];
    }
    return [
      { key: 'ALL', label: 'All Parties' },
      { key: 'CUSTOMER', label: 'Customers' },
      { key: 'SUPPLIER', label: 'Distributor / Suppliers' },
      { key: 'RETAILER', label: 'Retailers' },
      { key: 'CONTRACTOR', label: 'Contractors' },
      { key: 'PAINTER', label: 'Painters' },
      { key: 'PAINT_SHOP', label: 'Paint Shops' },
    ];
  }, [roleInfo.isDistributor]);

  const fetchLedgers = useCallback(async () => {
    setError('');
    try {
      const params = {};
      if (partyTypeFilter && partyTypeFilter !== 'ALL') {
        params.partyType = partyTypeFilter;
      }
      if (dateFilter.fromDate) {
        params.fromDate = dateFilter.fromDate;
      }
      if (dateFilter.toDate) {
        params.toDate = dateFilter.toDate;
      }

      const res = await apiClient.get('/ledger', { params });
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Invalid ledger response received from server.');
      }
      setLedgers(Array.isArray(res.data.data.ledgers) ? res.data.data.ledgers : []);
      setSummary(res.data.data.summary || null);
    } catch (err) {
      setLedgers([]);
      setSummary(null);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load party ledgers. Please try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [partyTypeFilter, dateFilter.fromDate, dateFilter.toDate]);

  const { refreshNow } = useScreenFocusRefresh(fetchLedgers, { navigation });

  const handleFilterPartyType = (nextType) => {
    setPartyTypeFilter(nextType);
    setLoading(true);
  };

  const handleDateRangeChange = (nextRange) => {
    setDateFilter(nextRange);
    setLoading(true);
  };

  // Re-fetch when filter state updates
  React.useEffect(() => {
    refreshNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyTypeFilter, dateFilter.fromDate, dateFilter.toDate]);

  const visibleLedgers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ledgers;
    return ledgers.filter(
      (item) =>
        item.name?.toLowerCase().includes(q) ||
        item.tradeName?.toLowerCase().includes(q) ||
        item.phone?.includes(q) ||
        item.gstin?.toLowerCase().includes(q),
    );
  }, [ledgers, search]);

  const renderLedgerCard = ({ item }) => {
    const status = item.balanceType || 'SETTLED';
    const badgeStyle =
      status === 'RECEIVABLE'
        ? styles.badgeReceivable
        : status === 'PAYABLE'
          ? styles.badgePayable
          : styles.badgeSettled;
    const badgeTextStyle =
      status === 'RECEIVABLE'
        ? styles.badgeTextReceivable
        : status === 'PAYABLE'
          ? styles.badgeTextPayable
          : styles.badgeTextSettled;

    return (
      <TouchableOpacity
        testID={`ledger-party-card-${item.partyId}`}
        activeOpacity={0.72}
        style={styles.card}
        onPress={() =>
          navigation.navigate('PartyLedgerDetail', {
            partyId: item.partyId,
            partyName: item.name,
            initialDatePreset: dateFilter.preset,
            fromDate: dateFilter.fromDate,
            toDate: dateFilter.toDate,
          })
        }>
        <View style={styles.cardTop}>
          <View style={styles.partyInfo}>
            <Text style={styles.partyName} numberOfLines={1}>
              {item.name}
            </Text>
            <View style={styles.partyMetaRow}>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {String(item.partyType || 'PARTY').replace('_', ' ')}
                </Text>
              </View>
              {item.phone ? (
                <Text style={styles.metaSub}>{item.phone}</Text>
              ) : null}
            </View>
          </View>
          <View style={styles.statusCol}>
            <View style={[styles.statusBadge, badgeStyle]}>
              <Text style={[styles.statusBadgeText, badgeTextStyle]}>
                {status}
              </Text>
            </View>
            <ChevronRight size={16} color={colors.mutedLight} style={{ marginTop: 4 }} />
          </View>
        </View>

        <View style={styles.figuresRow}>
          <View style={styles.figureCol}>
            <Text style={styles.figureLabel}>Opening</Text>
            <Text style={styles.figureVal} numberOfLines={1}>
              {formatBalanceLabel(item.openingBalance)}
            </Text>
          </View>
          <View style={styles.figureCol}>
            <Text style={styles.figureLabel}>Total Debit</Text>
            <Text style={[styles.figureVal, { color: colors.blueDark }]} numberOfLines={1}>
              {formatINR(item.totalDebit)}
            </Text>
          </View>
          <View style={styles.figureCol}>
            <Text style={styles.figureLabel}>Total Credit</Text>
            <Text style={[styles.figureVal, { color: colors.emerald }]} numberOfLines={1}>
              {formatINR(item.totalCredit)}
            </Text>
          </View>
          <View style={styles.figureCol}>
            <Text style={styles.figureLabel}>Closing</Text>
            <Text
              style={[
                styles.figureVal,
                styles.closingVal,
                status === 'RECEIVABLE'
                  ? { color: colors.green }
                  : status === 'PAYABLE'
                    ? { color: colors.red }
                    : { color: colors.ink },
              ]}
              numberOfLines={1}>
              {formatBalanceLabel(item.closingBalance)}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container} testID="ledger-list-screen">
      <AppHeader
        title="Party Ledger"
        subtitle={
          roleInfo.isDistributor
            ? 'Dealers, Customers & Suppliers'
            : 'Customers & Suppliers'
        }
        onBack={() => navigation.goBack()}
      />

      {/* Top Receivable / Payable Summary Bar */}
      {summary && !error ? (
        <View style={styles.summaryStrip} testID="ledger-summary-strip">
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>Receivable (Dr)</Text>
            <Text style={[styles.summaryValue, { color: colors.green }]}>
              {formatINR(summary.totalReceivable)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>Payable (Cr)</Text>
            <Text style={[styles.summaryValue, { color: colors.red }]}>
              {formatINR(summary.totalPayable)}
            </Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryBox}>
            <Text style={styles.summaryLabel}>Parties</Text>
            <Text style={styles.summaryValue}>{summary.partyCount ?? 0}</Text>
          </View>
        </View>
      ) : null}

      {/* Search */}
      <View style={styles.searchBar}>
        <Search size={16} color={colors.muted} />
        <TextInput
          testID="ledger-search-input"
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search party name, phone, GSTIN..."
          placeholderTextColor={colors.muted}
          autoCorrect={false}
        />
      </View>

      {/* Role-Aware Party Type Filter Pills */}
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPills}>
          {partyFilters.map((f) => {
            const active = partyTypeFilter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                testID={`ledger-type-filter-${f.key}`}
                activeOpacity={0.7}
                onPress={() => handleFilterPartyType(f.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}>
                <Text
                  style={[
                    styles.filterPillText,
                    active && styles.filterPillTextActive,
                  ]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Date Filter Bar */}
      <DateFilterBar
        activePreset={dateFilter.preset}
        fromDate={dateFilter.fromDate}
        toDate={dateFilter.toDate}
        onChangeRange={handleDateRangeChange}
        testIDPrefix="ledger-date"
      />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={styles.stateSub}>Loading party ledgers...</Text>
        </View>
      ) : error ? (
        <View style={styles.center} testID="ledger-error-state">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Ledger</Text>
          <Text style={styles.stateSub}>{error}</Text>
          <View style={styles.retryWrap}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                refreshNow();
              }}
              testID="ledger-retry-button"
            />
          </View>
        </View>
      ) : (
        <FlatList
          data={visibleLedgers}
          keyExtractor={(item) => String(item.partyId)}
          renderItem={renderLedgerCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                refreshNow();
              }}
              tintColor={colors.blue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <BookOpen size={38} color={colors.mutedLight} />
              <Text style={styles.emptyTitle}>No Party Ledgers Found</Text>
              <Text style={styles.stateSub}>
                {search.trim()
                  ? 'No parties match your search criteria.'
                  : 'Party ledger balances will appear once parties and transactions are recorded.'}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  summaryStrip: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  summaryBox: {
    flex: 1,
    alignItems: 'center',
  },
  summaryDivider: {
    width: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  summaryLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.muted,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    height: 42,
    fontSize: 13.5,
    color: colors.ink,
  },
  filterPills: {
    paddingHorizontal: spacing.md,
    paddingTop: 8,
    paddingBottom: 2,
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  filterPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
  },
  filterPillTextActive: {
    color: colors.white,
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: 36,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 13,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  partyInfo: {
    flex: 1,
  },
  partyName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.navy,
  },
  partyMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  typePill: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  typePillText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.blueDark,
  },
  metaSub: {
    fontSize: 11,
    color: colors.muted,
  },
  statusCol: {
    alignItems: 'flex-end',
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeReceivable: {
    backgroundColor: colors.greenSoft,
  },
  badgePayable: {
    backgroundColor: colors.redSoft,
  },
  badgeSettled: {
    backgroundColor: '#F1F5F9',
  },
  statusBadgeText: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  badgeTextReceivable: {
    color: colors.green,
  },
  badgeTextPayable: {
    color: colors.red,
  },
  badgeTextSettled: {
    color: colors.muted,
  },
  figuresRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 9,
    gap: 4,
  },
  figureCol: {
    flex: 1,
  },
  figureLabel: {
    fontSize: 9.5,
    fontWeight: '600',
    color: colors.muted,
  },
  figureVal: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  closingVal: {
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
    paddingVertical: 44,
    paddingHorizontal: spacing.lg,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 12,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 12,
  },
  stateSub: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
  },
  retryWrap: {
    width: '60%',
    marginTop: 18,
  },
});
