import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  ChevronRight,
  PackageMinus,
  Plus,
  Search,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import DateFilterBar from '../../components/DateFilterBar';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatDateIN } from '../../utils/dateFilters';
import { colors, spacing } from '../../theme';

const STATUS_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'POSTED', label: 'Posted' },
  { key: 'REVERSED', label: 'Reversed' },
];

export default function PurchaseReturnsScreen({ navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canCreate = hasPermission(roleInfo, 'purchase:manage');

  const [returns, setReturns] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState({
    preset: 'ALL',
    fromDate: null,
    toDate: null,
  });

  const fetchReturns = useCallback(async () => {
    setError('');
    try {
      const params = {};
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (dateFilter.fromDate) params.fromDate = dateFilter.fromDate;
      if (dateFilter.toDate) params.toDate = dateFilter.toDate;

      const res = await apiClient.get('/purchases/lifecycle/returns', { params });
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Invalid purchase return response received from server.');
      }
      const payload = res.data.data;
      const list = Array.isArray(payload) ? payload : payload.returns || [];
      setReturns(list);
      setSummary(Array.isArray(payload) ? null : payload.summary || null);
    } catch (err) {
      setReturns([]);
      setSummary(null);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load purchase returns. Please try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, dateFilter.fromDate, dateFilter.toDate]);

  const { refreshNow } = useScreenFocusRefresh(fetchReturns, { navigation });

  useEffect(() => {
    refreshNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, dateFilter.fromDate, dateFilter.toDate]);

  const filteredReturns = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return returns;
    return returns.filter(
      (pr) =>
        String(pr.returnNumber || '').toLowerCase().includes(q) ||
        String(pr.purchaseNumber || pr.purchaseId?.purchaseNumber || '')
          .toLowerCase()
          .includes(q) ||
        String(pr.supplierName || pr.supplierId?.name || '').toLowerCase().includes(q) ||
        String(pr.reason || '').toLowerCase().includes(q),
    );
  }, [returns, search]);

  const renderCard = ({ item }) => {
    const isReversed = item.status === 'REVERSED';
    const purNum = item.purchaseNumber || item.purchaseId?.purchaseNumber || '—';

    return (
      <TouchableOpacity
        testID={`purchase-return-row-${item._id}`}
        activeOpacity={0.75}
        style={[styles.card, isReversed && styles.cardReversed]}
        onPress={() =>
          navigation.navigate('PurchaseReturnDetail', {
            returnId: item._id,
            returnNumber: item.returnNumber,
          })
        }>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <View style={styles.chipRow}>
              <Text style={styles.retNumber}>{item.returnNumber}</Text>
              <View style={styles.typeChip}>
                <Text style={styles.typeChipText}>{item.returnType || 'PARTIAL'}</Text>
              </View>
            </View>
            <Text style={[styles.supplierName, isReversed && styles.strikeText]} numberOfLines={1}>
              {item.supplierName || item.supplierId?.name || 'Supplier'}
            </Text>
            <Text style={styles.subText} numberOfLines={1}>
              Purchase #{purNum} · {item.items?.length || 0} batch item(s)
            </Text>
          </View>

          <View style={styles.amountCol}>
            <Text style={[styles.amountText, isReversed && styles.strikeText]}>
              {formatINR(item.totalAmount)}
            </Text>
            <View
              style={[
                styles.statusBadge,
                isReversed
                  ? { backgroundColor: '#F1F5F9' }
                  : { backgroundColor: colors.amberSoft },
              ]}>
              <Text
                style={[
                  styles.statusText,
                  isReversed ? { color: colors.muted } : { color: colors.amber },
                ]}>
                {isReversed ? 'REVERSED' : 'DEBIT NOTE'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.cardBottom}>
          <Text style={styles.bottomMeta} numberOfLines={1}>
            {formatDateIN(item.returnDate)} · {item.reason || 'Supplier Return'}
          </Text>
          <ChevronRight size={16} color={colors.muted} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container} testID="purchase-returns-screen">
      <AppHeader
        title="Purchase Returns"
        subtitle={
          roleInfo.isDistributor
            ? 'Distributor Debit Notes'
            : 'Dealer Debit Notes'
        }
        onBack={() => navigation.goBack()}
        rightElement={
          canCreate ? (
            <TouchableOpacity
              testID="purchase-returns-add-btn"
              activeOpacity={0.75}
              style={styles.headerAddBtn}
              onPress={() => navigation.navigate('CreatePurchaseReturn')}>
              <Plus size={16} color={colors.white} />
              <Text style={styles.headerAddText}>New</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, { borderLeftColor: colors.amber }]}>
          <Text style={styles.summaryLabel}>DEBIT NOTES</Text>
          <Text style={styles.summaryValue} testID="purchase-returns-summary-total">
            {formatINR(summary?.totalReturnValue || 0)}
          </Text>
          <Text style={styles.summaryHint}>{summary?.postedCount || 0} posted</Text>
        </View>
        <View style={[styles.summaryCard, { borderLeftColor: colors.navy }]}>
          <Text style={styles.summaryLabel}>INPUT GST REV.</Text>
          <Text style={styles.summaryValue}>
            {formatINR(summary?.totalTaxReversed || 0)}
          </Text>
          <Text style={styles.summaryHint}>ITC adjusted</Text>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Search size={16} color={colors.muted} />
        <TextInput
          testID="purchase-returns-search-input"
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search return #, purchase #, supplier..."
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      <View style={styles.statusRow}>
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              testID={`purchase-returns-status-${tab.key}`}
              style={[styles.statusPill, active && styles.statusPillActive]}
              onPress={() => {
                setStatusFilter(tab.key);
                setLoading(true);
              }}>
              <Text style={[styles.statusPillText, active && styles.statusPillTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <DateFilterBar
        activePreset={dateFilter.preset}
        fromDate={dateFilter.fromDate}
        toDate={dateFilter.toDate}
        onChangeRange={(range) => {
          setDateFilter(range);
          setLoading(true);
        }}
        testIDPrefix="purchase-returns-date"
      />

      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.amber} />
          <Text style={styles.loadingText}>Loading purchase returns...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox} testID="purchase-returns-error">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Purchase Returns</Text>
          <Text style={styles.errorText}>{error}</Text>
          <View style={{ width: '65%', marginTop: 14 }}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                fetchReturns();
              }}
              testID="purchase-returns-retry-btn"
            />
          </View>
        </View>
      ) : filteredReturns.length === 0 ? (
        <View style={styles.centerBox} testID="purchase-returns-empty">
          <View style={styles.emptyIconBox}>
            <PackageMinus size={30} color={colors.amber} />
          </View>
          <Text style={styles.emptyTitle}>No Purchase Returns Found</Text>
          <Text style={styles.emptySub}>
            Return defective or excess inward stock to suppliers with automatic batch deduction, Debit Notes, and Input GST reversal.
          </Text>
          {canCreate && !search && statusFilter === 'ALL' && !dateFilter.fromDate ? (
            <View style={{ width: '70%', marginTop: 16 }}>
              <PrimaryButton
                title="Create Purchase Return"
                onPress={() => navigation.navigate('CreatePurchaseReturn')}
                testID="purchase-returns-empty-add-btn"
              />
            </View>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={filteredReturns}
          keyExtractor={(item) => String(item._id)}
          renderItem={renderCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchReturns();
              }}
              colors={[colors.amber]}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.amber,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  headerAddText: { color: colors.white, fontSize: 12.5, fontWeight: '800' },
  summaryRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3.5,
  },
  summaryLabel: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 0.4 },
  summaryValue: { fontSize: 15, fontWeight: '800', color: colors.navy, marginTop: 4 },
  summaryHint: { fontSize: 10.5, color: colors.muted, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.ink, paddingVertical: 6 },
  statusRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    marginTop: 8,
    gap: 6,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusPillActive: { backgroundColor: colors.amber, borderColor: colors.amber },
  statusPillText: { fontSize: 11.5, fontWeight: '700', color: colors.muted },
  statusPillTextActive: { color: colors.white },
  listContent: { padding: spacing.md, paddingBottom: 40, gap: 10 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardReversed: { opacity: 0.72, backgroundColor: '#F8FAFC' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  retNumber: { fontSize: 11.5, fontWeight: '800', color: colors.amber },
  typeChip: {
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeChipText: { fontSize: 10, fontWeight: '800', color: colors.amber },
  supplierName: { fontSize: 14.5, fontWeight: '700', color: colors.navy },
  strikeText: { textDecorationLine: 'line-through', color: colors.muted },
  subText: { fontSize: 12, color: colors.muted, marginTop: 2 },
  amountCol: { alignItems: 'flex-end' },
  amountText: { fontSize: 15, fontWeight: '800', color: colors.navy },
  statusBadge: { marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  statusText: { fontSize: 9.5, fontWeight: '800' },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  bottomMeta: { flex: 1, fontSize: 11.5, color: colors.muted, marginRight: 8 },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  loadingText: { marginTop: 10, fontSize: 13.5, color: colors.muted, fontWeight: '600' },
  errorTitle: { fontSize: 16, fontWeight: '800', color: colors.navy, marginTop: 10 },
  errorText: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6 },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.navy },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
