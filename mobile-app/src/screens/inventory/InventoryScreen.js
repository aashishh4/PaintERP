import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
  ScrollView,
} from 'react-native';
import {
  Boxes,
  Search,
  AlertTriangle,
  Plus,
  Minus,
  X,
  Warehouse,
  History,
  Palette,
} from 'lucide-react-native';
import { useAuth } from '../../auth/AuthContext';
import { apiClient, verifyBackendHealth } from '../../services/apiClient';
import NetworkErrorBanner from '../../components/NetworkErrorBanner';
import { formatINR } from '../../components/DashboardShared';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useAppInsets } from '../../utils/useAppInsets';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { NtpAmbientBackground } from '../../components/NtpDesignPrimitives';
import { colors, spacing } from '../../theme';

export default function InventoryScreen({ navigation }) {
  const { top } = useAppInsets();
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canManageStock = hasPermission(roleInfo, 'inventory:manage');

  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [connectionError, setConnectionError] = useState(null);
  const [retrying, setRetrying] = useState(false);

  // Modal State for stock adjustment
  const [adjustModalVisible, setAdjustModalVisible] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustType, setAdjustType] = useState('ADD'); // 'ADD' or 'SUBTRACT'
  const [reason, setReason] = useState('Physical Stock Audit');
  const [adjusting, setAdjusting] = useState(false);

  const fetchBatches = useCallback(async (isManualRetry = false) => {
    if (isManualRetry) setRetrying(true);
    try {
      const health = await verifyBackendHealth();
      if (!health.connected) {
        setConnectionError(
          health.message ||
            'Cannot connect to PaintERP server. Check your connection or PC LAN IP.',
        );
        setBatches([]);
        return;
      }

      const res = await apiClient.get('/inventory');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setBatches(res.data.data);
        setConnectionError(null);
      } else {
        setBatches([]);
      }
    } catch (err) {
      console.warn('Failed to load inventory batches:', err?.message);
      const isNetworkErr = !err.response || err.message?.includes('Network Error');
      setConnectionError(
        isNetworkErr
          ? `Network Error: Unable to reach backend at ${
              apiClient.defaults?.baseURL || 'configured URL'
            }. Check your Wi-Fi or ADB reverse connection.`
          : err.response?.data?.message ||
              err.message ||
              'Failed to load inventory batches',
      );
      setBatches([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setRetrying(false);
    }
  }, []);

  const { refreshNow } = useScreenFocusRefresh(fetchBatches, { navigation });

  const onRefresh = () => {
    setRefreshing(true);
    refreshNow();
  };

  const summary = useMemo(() => {
    let totalSellable = 0;
    let totalDamaged = 0;
    let totalValuation = 0;
    let lowStockCount = 0;
    let damagedBatchCount = 0;

    for (const b of batches) {
      const avail = Number(b.availableQuantity) || 0;
      const dmg = Number(b.damagedQuantity) || 0;
      const unitCost = Number(b.unitCost ?? b.costPrice) || 0;
      const val =
        b.stockValuation !== undefined
          ? Number(b.stockValuation) || 0
          : Math.round(avail * unitCost * 100) / 100;

      totalSellable += avail;
      totalDamaged += dmg;
      totalValuation += val;
      if (avail <= 5) lowStockCount += 1;
      if (dmg > 0) damagedBatchCount += 1;
    }

    return {
      totalSellable,
      totalDamaged,
      totalValuation: Math.round(totalValuation * 100) / 100,
      lowStockCount,
      damagedBatchCount,
    };
  }, [batches]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      const prodName = (b.productId?.name || '').toLowerCase();
      const batchNum = (b.batchNumber || '').toLowerCase();
      const shadeName = (b.shadeName || '').toLowerCase();
      const shadeCode = (b.shadeCode || '').toLowerCase();
      const packSize = (b.packSize || '').toLowerCase();
      const matchesSearch =
        !q ||
        prodName.includes(q) ||
        batchNum.includes(q) ||
        shadeName.includes(q) ||
        shadeCode.includes(q) ||
        packSize.includes(q);

      if (!matchesSearch) return false;

      if (filter === 'LOW_STOCK') return (Number(b.availableQuantity) || 0) <= 5;
      if (filter === 'DAMAGED') return (Number(b.damagedQuantity) || 0) > 0;
      if (filter === 'DEPLETED') return (Number(b.availableQuantity) || 0) === 0;
      return true;
    });
  }, [batches, search, filter]);

  const handleOpenAdjust = (batch) => {
    setSelectedBatch(batch);
    setAdjustQty('10');
    setAdjustType('ADD');
    setReason('Physical Stock Audit');
    setAdjustModalVisible(true);
  };

  const handleOpenHistory = (batch = null) => {
    if (batch) {
      navigation.navigate('StockMovementHistory', {
        batchId: batch._id,
        batchNumber: batch.batchNumber,
        productName: batch.productId?.name || 'Paint Product',
      });
    } else {
      navigation.navigate('StockMovementHistory');
    }
  };

  const handleSaveAdjustment = async () => {
    if (!selectedBatch) return;
    const qty = Number(adjustQty);
    if (!qty || qty <= 0) {
      Alert.alert('Invalid Quantity', 'Please enter a valid positive quantity');
      return;
    }

    const delta = adjustType === 'ADD' ? qty : -qty;
    const clientRequestId = `adj-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    setAdjusting(true);
    try {
      const res = await apiClient.post('/inventory/adjust', {
        batchId: selectedBatch._id,
        adjustmentQuantity: delta,
        reason,
        clientRequestId,
      });

      if (res.data?.success) {
        Alert.alert('Success', 'Stock adjusted successfully');
        setAdjustModalVisible(false);
        fetchBatches();
      }
    } catch (err) {
      Alert.alert(
        'Failed',
        err?.response?.data?.message || err?.message || 'Adjustment failed',
      );
    } finally {
      setAdjusting(false);
    }
  };

  const renderBatchItem = ({ item }) => {
    const avail = Number(item.availableQuantity) || 0;
    const damaged = Number(item.damagedQuantity) || 0;
    const unitCost = Number(item.unitCost ?? item.costPrice) || 0;
    const valuation =
      item.stockValuation !== undefined
        ? Number(item.stockValuation) || 0
        : Math.round(avail * unitCost * 100) / 100;
    const isLow = avail <= 5;
    const isDepleted = avail === 0;
    const shadeLabel =
      item.shadeName || item.shadeCode
        ? [item.shadeName, item.shadeCode].filter(Boolean).join(' · ')
        : '';

    return (
      <View style={styles.card} testID={`batch-card-${item._id}`}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.productName}>
              {item.productId?.name || 'Paint Product'}
            </Text>
            <Text style={styles.batchSub}>
              Batch: {item.batchNumber} · Pack: {item.packSize}
            </Text>
            {shadeLabel ? (
              <View style={styles.shadeRow}>
                <Palette size={12} color={colors.purple} />
                <Text style={styles.shadeText}>{shadeLabel}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.badgesCol}>
            <View
              style={[
                styles.qtyBadge,
                isDepleted
                  ? { backgroundColor: colors.redSoft }
                  : isLow
                  ? { backgroundColor: colors.amberSoft }
                  : { backgroundColor: colors.greenSoft },
              ]}>
              <Text
                style={[
                  styles.qtyText,
                  {
                    color: isDepleted
                      ? colors.red
                      : isLow
                      ? colors.amber
                      : colors.green,
                  },
                ]}>
                {avail} sellable
              </Text>
            </View>

            {damaged > 0 ? (
              <View style={[styles.qtyBadge, styles.damagedBadge]}>
                <Text style={styles.damagedText}>{damaged} damaged</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Unit Cost, Damaged & Stock Valuation Strip */}
        <View style={styles.metricsStrip}>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Unit Cost</Text>
            <Text style={styles.metricValue}>{formatINR(unitCost)}</Text>
          </View>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Stock Value</Text>
            <Text style={[styles.metricValue, { color: colors.navy }]}>
              {formatINR(valuation)}
            </Text>
          </View>
          <View style={styles.metricItem}>
            <Text style={styles.metricLabel}>Damaged Qty</Text>
            <Text
              style={[
                styles.metricValue,
                { color: damaged > 0 ? colors.amber : colors.muted },
              ]}>
              {damaged}
            </Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View style={styles.locationRow}>
            <Warehouse size={13} color={colors.muted} />
            <Text style={styles.locationText} numberOfLines={1}>
              {item.location || 'Main Warehouse'}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.historyBtn}
              testID={`batch-history-btn-${item._id}`}
              onPress={() => handleOpenHistory(item)}>
              <History size={13} color={colors.navy} />
              <Text style={styles.historyBtnText}>History</Text>
            </TouchableOpacity>

            {canManageStock ? (
              <TouchableOpacity
                style={styles.adjustBtn}
                testID={`batch-adjust-btn-${item._id}`}
                onPress={() => handleOpenAdjust(item)}>
                <Text style={styles.adjustBtnText}>Adjust Stock</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <NtpAmbientBackground />
      {/* Header with Safe Area Inset */}
      <View style={[styles.topBar, { paddingTop: top + 6 }]}>
        <View style={styles.topBarRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Inventory & Stock</Text>
            <Text style={styles.headerSubtitle}>
              {batches.length} batches · {summary.totalSellable} sellable units
            </Text>
          </View>
          <TouchableOpacity
            style={styles.headerHistoryBtn}
            testID="inventory-history-btn"
            onPress={() => handleOpenHistory(null)}>
            <History size={15} color={colors.white} />
            <Text style={styles.headerHistoryText}>Movements</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Network Error Diagnostic Banner */}
      {connectionError ? (
        <NetworkErrorBanner
          title="Inventory Sync Offline"
          message={connectionError}
          onRetry={() => fetchBatches(true)}
          retrying={retrying}
        />
      ) : null}

      {/* Valuation & Stock Health Summary Strip */}
      <View style={styles.summaryStrip}>
        <View style={styles.summaryTile}>
          <Text style={styles.summaryTileLabel}>Sellable Stock</Text>
          <Text style={[styles.summaryTileVal, { color: colors.green }]}>
            {summary.totalSellable}
          </Text>
        </View>
        <View style={styles.summaryTile}>
          <Text style={styles.summaryTileLabel}>Damaged</Text>
          <Text
            style={[
              styles.summaryTileVal,
              { color: summary.totalDamaged > 0 ? colors.amber : colors.muted },
            ]}>
            {summary.totalDamaged}
          </Text>
        </View>
        <View style={[styles.summaryTile, { flex: 1.4 }]}>
          <Text style={styles.summaryTileLabel}>Stock Valuation</Text>
          <Text
            style={[styles.summaryTileVal, { color: colors.navy }]}
            numberOfLines={1}>
            {formatINR(summary.totalValuation)}
          </Text>
        </View>
      </View>

      {/* Low Stock Warning Banner */}
      {summary.lowStockCount > 0 ? (
        <View style={styles.lowStockBanner}>
          <AlertTriangle size={16} color={colors.amber} />
          <Text style={styles.lowStockBannerText}>
            {summary.lowStockCount} batch
            {summary.lowStockCount === 1 ? '' : 'es'} at low stock (≤ 5 units).
          </Text>
        </View>
      ) : null}

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <Search size={16} color={colors.muted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search product, batch #, pack or shade..."
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}>
          {[
            { label: 'ALL', key: 'ALL' },
            { label: `LOW STOCK (${summary.lowStockCount})`, key: 'LOW_STOCK' },
            { label: `DAMAGED (${summary.damagedBatchCount})`, key: 'DAMAGED' },
            { label: 'DEPLETED', key: 'DEPLETED' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.filterPill,
                filter === tab.key && styles.filterPillActive,
              ]}
              onPress={() => setFilter(tab.key)}>
              <Text
                style={[
                  styles.filterPillText,
                  filter === tab.key && styles.filterPillTextActive,
                ]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Batches List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={filteredBatches}
          keyExtractor={(item) => item._id}
          renderItem={renderBatchItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Boxes size={44} color={colors.borderDark} />
              <Text style={styles.emptyTitle}>
                {connectionError
                  ? 'Inventory Data Unavailable'
                  : 'No Stock Batches Found'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {connectionError
                  ? 'Resolve server connectivity using the banner above to load your inventory batches.'
                  : 'Add purchases or initial inventory to start tracking stock.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Adjust Stock Modal */}
      <Modal visible={adjustModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Adjust Stock Quantity</Text>
              <TouchableOpacity onPress={() => setAdjustModalVisible(false)}>
                <X size={20} color={colors.muted} />
              </TouchableOpacity>
            </View>

            {selectedBatch && (
              <View style={styles.batchInfoPreview}>
                <Text style={styles.previewName}>
                  {selectedBatch.productId?.name}
                </Text>
                <Text style={styles.previewSub}>
                  Batch: {selectedBatch.batchNumber} · Sellable:{' '}
                  {selectedBatch.availableQuantity} · Damaged:{' '}
                  {selectedBatch.damagedQuantity || 0}
                </Text>
              </View>
            )}

            {/* Type selector: Add or Subtract */}
            <View style={styles.typeSelectorRow}>
              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  adjustType === 'ADD' && {
                    backgroundColor: colors.green,
                    borderColor: colors.green,
                  },
                ]}
                onPress={() => setAdjustType('ADD')}>
                <Plus
                  size={16}
                  color={adjustType === 'ADD' ? colors.white : colors.ink}
                />
                <Text
                  style={[
                    styles.typeBtnText,
                    adjustType === 'ADD' && { color: colors.white },
                  ]}>
                  Add Stock In (+)
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.typeBtn,
                  adjustType === 'SUBTRACT' && {
                    backgroundColor: colors.red,
                    borderColor: colors.red,
                  },
                ]}
                onPress={() => setAdjustType('SUBTRACT')}>
                <Minus
                  size={16}
                  color={adjustType === 'SUBTRACT' ? colors.white : colors.ink}
                />
                <Text
                  style={[
                    styles.typeBtnText,
                    adjustType === 'SUBTRACT' && { color: colors.white },
                  ]}>
                  Deduct Stock (-)
                </Text>
              </TouchableOpacity>
            </View>

            {/* Qty Input */}
            <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>
              Quantity to Adjust:
            </Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              value={adjustQty}
              onChangeText={setAdjustQty}
              placeholder="10"
            />

            {/* Reason Input */}
            <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>
              Reason for Adjustment:
            </Text>
            <TextInput
              style={styles.modalInput}
              value={reason}
              onChangeText={setReason}
              placeholder="Physical Stock Audit / Damage / Correction"
            />

            <TouchableOpacity
              style={[styles.saveAdjustBtn, adjusting && { opacity: 0.7 }]}
              onPress={handleSaveAdjustment}
              disabled={adjusting}>
              {adjusting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.saveAdjustBtnText}>Confirm Adjustment</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topBar: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  topBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.navy,
  },
  headerSubtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  headerHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.navy,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    gap: 5,
  },
  headerHistoryText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  summaryStrip: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 8,
  },
  summaryTile: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryTileLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.muted,
  },
  summaryTileVal: {
    fontSize: 14.5,
    fontWeight: '800',
    marginTop: 2,
  },
  lowStockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.amberSoft,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  lowStockBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400e',
    marginLeft: 8,
    flex: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    height: 40,
    fontSize: 13,
    color: colors.ink,
  },
  filterWrap: {
    paddingVertical: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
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
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  filterPillTextActive: {
    color: colors.white,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 110,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  productName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.navy,
  },
  batchSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  shadeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  shadeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.purple,
  },
  badgesCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  qtyBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  qtyText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  damagedBadge: {
    backgroundColor: colors.amberSoft,
  },
  damagedText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.amber,
  },
  metricsStrip: {
    flexDirection: 'row',
    backgroundColor: colors.canvas,
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 8,
    marginTop: 10,
    gap: 8,
  },
  metricItem: {
    flex: 1,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.muted,
  },
  metricValue: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 1,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 8,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  locationText: {
    fontSize: 11,
    color: colors.muted,
    marginLeft: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  historyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    gap: 4,
  },
  historyBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.navy,
  },
  adjustBtn: {
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  adjustBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.blue,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl * 2,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    marginTop: spacing.sm,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    textAlign: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  batchInfoPreview: {
    backgroundColor: colors.canvas,
    padding: spacing.sm,
    borderRadius: 8,
    marginBottom: spacing.md,
  },
  previewName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
  },
  previewSub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  typeSelectorRow: {
    flexDirection: 'row',
  },
  typeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 8,
    borderRadius: 6,
    marginRight: 6,
  },
  typeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
    marginLeft: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    color: colors.ink,
  },
  saveAdjustBtn: {
    backgroundColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  saveAdjustBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
