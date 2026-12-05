import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  RefreshCw,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatDateIN } from '../../utils/dateFilters';
import { colors, spacing } from '../../theme';

const MOVEMENT_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'PURCHASE_IN', label: 'Purchase In' },
  { key: 'SALE_OUT', label: 'Sale Out' },
  { key: 'SALES_RETURN_IN', label: 'Sales Return' },
  { key: 'PURCHASE_RETURN_OUT', label: 'Purchase Return' },
  { key: 'INVOICE_CANCEL_IN', label: 'Cancel Restore' },
  { key: 'DAMAGE_IN', label: 'Damage In' },
  { key: 'DAMAGE_OUT', label: 'Damage Out' },
  { key: 'STOCK_ADJUSTMENT_IN', label: 'Adj In' },
  { key: 'STOCK_ADJUSTMENT_OUT', label: 'Adj Out' },
  { key: 'OTHER_REVERSAL', label: 'Reversal' },
];

const MOVEMENT_META = {
  PURCHASE_IN: { label: 'Purchase In', sign: '+', tone: 'in' },
  SALE_OUT: { label: 'Sale Out', sign: '-', tone: 'out' },
  SALES_RETURN_IN: { label: 'Sales Return In', sign: '+', tone: 'in' },
  PURCHASE_RETURN_OUT: { label: 'Purchase Return Out', sign: '-', tone: 'out' },
  STOCK_ADJUSTMENT_IN: { label: 'Adjustment In', sign: '+', tone: 'in' },
  STOCK_ADJUSTMENT_OUT: { label: 'Adjustment Out', sign: '-', tone: 'out' },
  DAMAGE_IN: { label: 'Damage In', sign: '+', tone: 'damage' },
  DAMAGE_OUT: { label: 'Damage Out', sign: '-', tone: 'damage' },
  INVOICE_CANCEL_IN: { label: 'Invoice Cancel In', sign: '+', tone: 'reversal' },
  OTHER_REVERSAL: { label: 'Reversal', sign: '±', tone: 'reversal' },
};

function getToneStyles(tone) {
  if (tone === 'in') {
    return { bg: colors.greenSoft, text: colors.green };
  }
  if (tone === 'out') {
    return { bg: colors.redSoft, text: colors.red };
  }
  if (tone === 'damage') {
    return { bg: colors.amberSoft, text: colors.amber };
  }
  return { bg: colors.purpleSoft, text: colors.purple };
}

export default function StockMovementHistoryScreen({ navigation, route }) {
  const batchId = route?.params?.batchId || null;
  const batchNumber = route?.params?.batchNumber || '';
  const productName = route?.params?.productName || '';

  const [movements, setMovements] = useState([]);
  const [movementType, setMovementType] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchMovements = useCallback(async () => {
    setError('');
    try {
      const params = { limit: 100 };
      if (batchId) params.batchId = batchId;
      if (movementType && movementType !== 'ALL') {
        params.movementType = movementType;
      }

      const res = await apiClient.get('/inventory/movements', { params });
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Invalid stock movement response received from server.');
      }
      const payload = res.data.data;
      const list = Array.isArray(payload) ? payload : payload.movements || [];
      setMovements(list);
    } catch (err) {
      setMovements([]);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load stock movement history.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [batchId, movementType]);

  const { refreshNow } = useScreenFocusRefresh(fetchMovements, { navigation });

  useEffect(() => {
    refreshNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movementType, batchId]);

  const onRefresh = () => {
    setRefreshing(true);
    refreshNow();
  };

  const summary = useMemo(() => {
    let inUnits = 0;
    let outUnits = 0;
    for (const m of movements) {
      const q = Number(m.quantity) || 0;
      const meta = MOVEMENT_META[m.movementType] || { sign: '+' };
      if (meta.sign === '-') {
        outUnits += q;
      } else if (meta.sign === '+') {
        inUnits += q;
      }
    }
    return { count: movements.length, inUnits, outUnits };
  }, [movements]);

  const renderMovement = ({ item }) => {
    const meta = MOVEMENT_META[item.movementType] || {
      label: item.movementType,
      sign: '',
      tone: 'reversal',
    };
    const tone = getToneStyles(meta.tone);
    const prodTitle = item.productId?.name || productName || 'Paint Product';
    const shadeLabel =
      item.shadeName || item.shadeCode
        ? [item.shadeName, item.shadeCode].filter(Boolean).join(' · ')
        : '';
    const isDamage =
      item.movementType === 'DAMAGE_IN' ||
      item.movementType === 'DAMAGE_OUT' ||
      (Number(item.damagedQuantityBefore) || 0) !==
        (Number(item.damagedQuantityAfter) || 0);

    return (
      <View style={styles.card} testID={`movement-card-${item._id}`}>
        <View style={styles.cardTop}>
          <View style={[styles.typeBadge, { backgroundColor: tone.bg }]}>
            {meta.sign === '-' ? (
              <ArrowUpRight size={13} color={tone.text} />
            ) : (
              <ArrowDownLeft size={13} color={tone.text} />
            )}
            <Text style={[styles.typeBadgeText, { color: tone.text }]}>
              {meta.label}
            </Text>
          </View>
          <Text style={[styles.qtyDelta, { color: tone.text }]}>
            {meta.sign}
            {item.quantity} units
          </Text>
        </View>

        <Text style={styles.productName}>{prodTitle}</Text>
        <Text style={styles.metaLine}>
          Batch: {item.batchNumber || item.batchId?.batchNumber || '—'} · Pack:{' '}
          {item.packSize || item.batchId?.packSize || '—'}
          {shadeLabel ? ` · Shade: ${shadeLabel}` : ''}
        </Text>

        <View style={styles.balanceStrip}>
          <View style={styles.balanceBox}>
            <Text style={styles.balanceLabel}>Sellable Stock</Text>
            <Text style={styles.balanceVal}>
              {item.availableQuantityBefore} → {item.availableQuantityAfter}
            </Text>
          </View>
          {isDamage ? (
            <View style={styles.balanceBox}>
              <Text style={styles.balanceLabel}>Damaged Stock</Text>
              <Text style={[styles.balanceVal, { color: colors.amber }]}>
                {item.damagedQuantityBefore ?? 0} → {item.damagedQuantityAfter ?? 0}
              </Text>
            </View>
          ) : (
            <View style={styles.balanceBox}>
              <Text style={styles.balanceLabel}>Unit Cost</Text>
              <Text style={styles.balanceVal}>
                {formatINR(item.unitCost || 0)}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.refText} numberOfLines={1}>
            Ref: {item.referenceType}
            {item.referenceNumber ? ` · ${item.referenceNumber}` : ''}
          </Text>
          <Text style={styles.dateText}>
            {item.createdAt ? formatDateIN(item.createdAt) : ''}
          </Text>
        </View>

        {item.remarks ? (
          <Text style={styles.remarksText} numberOfLines={2}>
            {item.remarks}
          </Text>
        ) : null}

        {item.createdBy?.name ? (
          <Text style={styles.actorText}>By: {item.createdBy.name}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title={batchNumber ? 'Batch Movements' : 'Stock Movements'}
        subtitle={
          batchNumber
            ? `${productName || 'Batch'} · ${batchNumber}`
            : 'Immutable Inventory Audit Trail'
        }
        onBack={() => navigation.goBack()}
        rightElement={
          <TouchableOpacity
            onPress={onRefresh}
            style={styles.refreshBtn}
            accessibilityLabel="Refresh movements">
            <RefreshCw size={17} color={colors.navy} />
          </TouchableOpacity>
        }
      />

      {/* Summary KPI Strip */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Entries</Text>
          <Text style={styles.summaryValue}>{summary.count}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Stock In</Text>
          <Text style={[styles.summaryValue, { color: colors.green }]}>
            +{summary.inUnits}
          </Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Stock Out</Text>
          <Text style={[styles.summaryValue, { color: colors.red }]}>
            -{summary.outUnits}
          </Text>
        </View>
      </View>

      {/* Movement Type Filter Pills */}
      <View style={styles.filterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}>
          {MOVEMENT_FILTERS.map((f) => {
            const active = movementType === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                testID={`movement-filter-${f.key}`}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setMovementType(f.key)}>
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {error ? (
        <View style={styles.errorBox}>
          <AlertCircle size={18} color={colors.red} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={refreshNow}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={movements}
          keyExtractor={(item) => item._id}
          renderItem={renderMovement}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <History size={42} color={colors.borderDark} />
              <Text style={styles.emptyTitle}>No Stock Movements Yet</Text>
              <Text style={styles.emptySubtitle}>
                Every purchase, invoice, return, adjustment, and cancellation
                will appear here automatically.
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
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  summaryValue: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 2,
  },
  filterBar: {
    paddingVertical: spacing.sm,
  },
  filterScroll: {
    paddingHorizontal: spacing.md,
    gap: 6,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  filterText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.muted,
  },
  filterTextActive: {
    color: colors.white,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.redSoft,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: colors.red,
    fontWeight: '600',
  },
  retryBtn: {
    backgroundColor: colors.red,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  retryText: {
    color: colors.white,
    fontSize: 11.5,
    fontWeight: '700',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 32,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  qtyDelta: {
    fontSize: 14,
    fontWeight: '800',
  },
  productName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.navy,
  },
  metaLine: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  balanceStrip: {
    flexDirection: 'row',
    backgroundColor: colors.canvas,
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
    gap: 12,
  },
  balanceBox: {
    flex: 1,
  },
  balanceLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.muted,
  },
  balanceVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  refText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink,
  },
  dateText: {
    fontSize: 11,
    color: colors.muted,
  },
  remarksText: {
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 4,
  },
  actorText: {
    fontSize: 10.5,
    color: colors.mutedLight,
    marginTop: 3,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: spacing.lg,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 10,
  },
  emptySubtitle: {
    fontSize: 12.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
  },
});
