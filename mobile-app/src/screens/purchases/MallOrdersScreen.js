import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CheckCircle2,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  X,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { resolveWorkspaceRole } from '../../utils/roleUtils';
import { useAppInsets } from '../../utils/useAppInsets';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

const DISTRIBUTOR_SECTIONS = [
  { key: 'ALL', label: 'All' },
  { key: 'NEW', label: 'New Orders' },
  { key: 'ACCEPTED', label: 'Accepted' },
  { key: 'PROCESSING', label: 'Processing' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function MallOrdersScreen({ navigation }) {
  const { bottom } = useAppInsets();
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const endpoint = roleInfo.isDistributor
    ? '/integrations/mall/distributor/orders'
    : '/integrations/mall/dealer/orders';

  const [orders, setOrders] = useState([]);
  const [section, setSection] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [stockCheck, setStockCheck] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadOrders = useCallback(async () => {
    setErrorMsg('');
    try {
      await apiClient.post('/integrations/mall/sync-my-orders').catch(() => null);
      const res = await apiClient.get(endpoint);
      if (res.data?.success && Array.isArray(res.data.data)) {
        setOrders(res.data.data);
      }
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.message ||
          err?.message ||
          'Unable to load NTP Partner Orders.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [endpoint]);

  useScreenFocusRefresh(loadOrders, { navigation });

  const filteredOrders = useMemo(() => {
    if (!roleInfo.isDistributor || section === 'ALL') return orders;
    return orders.filter((o) => {
      const rs = String(o.routingStatus || '').toUpperCase();
      const st = String(o.status || '').toUpperCase();
      if (section === 'NEW') return rs === 'WAITING_FOR_DISTRIBUTOR';
      if (section === 'ACCEPTED') return rs === 'DISTRIBUTOR_ACCEPTED';
      if (section === 'PROCESSING')
        return rs === 'COMPANY_PROCESSING' || (rs === 'INVOICED' && !['DELIVERED', 'SETTLED'].includes(st));
      if (section === 'REJECTED')
        return (
          ['DISTRIBUTOR_REJECTED', 'DISTRIBUTOR_UNABLE_TO_FULFIL', 'COMPANY_FALLBACK'].includes(rs) ||
          o.distributorDecision?.decision === 'REJECTED' ||
          o.distributorDecision?.decision === 'UNABLE_TO_FULFIL'
        );
      if (section === 'COMPLETED')
        return rs === 'COMPLETED' || rs === 'INVOICED' || ['DELIVERED', 'SETTLED'].includes(st);
      return true;
    });
  }, [orders, roleInfo.isDistributor, section]);

  const handleSyncFromNtp = async () => {
    setSyncing(true);
    try {
      const res = await apiClient.post('/integrations/mall/sync-my-orders');
      const count = res.data?.data?.syncedOrdersCount ?? 0;
      Alert.alert(
        'NTP Sync Complete',
        count > 0
          ? `Synced ${count} new order(s) from Nature Tree Paints.`
          : 'All Nature Tree Partner orders are already up to date.',
      );
      await loadOrders();
    } catch (err) {
      Alert.alert(
        'Sync Failed',
        err?.response?.data?.message || err?.message || 'Unable to sync from NTP.',
      );
    } finally {
      setSyncing(false);
    }
  };

  const openOrderModal = async (order) => {
    setSelectedOrder(order);
    setStockCheck(null);
    setRejectReason('');
    if (roleInfo.isDistributor && order.channel === 'DISTRIBUTOR_TO_DEALER') {
      try {
        const res = await apiClient.get(`/integrations/mall/orders/${order._id}/stock-check`);
        if (res.data?.success) setStockCheck(res.data.data);
      } catch {
        // non-blocking
      }
    }
  };

  const handleAcceptOrder = async (order) => {
    setBusyAction('ACCEPT');
    try {
      await apiClient.post(`/integrations/mall/distributor/orders/${order._id}/accept`);
      Alert.alert('Order Accepted', 'You accepted this district dealer order.');
      setSelectedOrder(null);
      await loadOrders();
    } catch (err) {
      Alert.alert('Accept Failed', err?.response?.data?.message || err?.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleRejectOrder = async (order) => {
    if (!rejectReason.trim()) {
      Alert.alert('Reason Required', 'Please enter a reason to reject / route to Company Fallback.');
      return;
    }
    setBusyAction('REJECT');
    try {
      await apiClient.post(`/integrations/mall/distributor/orders/${order._id}/reject`, {
        reason: rejectReason.trim(),
        unableToFulfil: true,
      });
      Alert.alert('Routed to Company Fallback', 'Order has been passed to Company Admin.');
      setSelectedOrder(null);
      await loadOrders();
    } catch (err) {
      Alert.alert('Reject Failed', err?.response?.data?.message || err?.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleGenerateDistributorInvoice = async (order) => {
    setBusyAction('INVOICE');
    try {
      const res = await apiClient.post(`/integrations/mall/orders/${order._id}/generate-invoice`);
      const invNo = res.data?.data?.invoice?.invoiceNumber;
      Alert.alert('GST Invoice Generated', `Invoice ${invNo || ''} created and stock deducted.`);
      setSelectedOrder(null);
      await loadOrders();
    } catch (err) {
      Alert.alert('Billing Error', err?.response?.data?.message || err?.message);
    } finally {
      setBusyAction('');
    }
  };

  const handleConvertToPurchase = async (order) => {
    setBusyAction('PURCHASE');
    try {
      const res = await apiClient.post(
        `/integrations/mall/orders/${order._id}/convert-to-purchase`,
      );
      Alert.alert(
        'Stock & Purchase Created',
        res.data?.message ||
          'Order converted into Inventory Stock & Purchase Entry.',
      );
      setSelectedOrder(null);
      await loadOrders();
    } catch (err) {
      Alert.alert(
        'Conversion Error',
        err?.response?.data?.message ||
          err?.message ||
          'Unable to convert order into purchase.',
      );
    } finally {
      setBusyAction('');
    }
  };

  const getStatusColors = (status) => {
    const s = String(status || '').toUpperCase();
    if (['DELIVERED', 'SETTLED', 'INVOICED', 'COMPLETED'].includes(s)) {
      return { bg: colors.emeraldSoft, text: colors.forestGreen };
    }
    if (['DISPATCHED', 'PAYMENT_CAPTURED', 'DISTRIBUTOR_ACCEPTED'].includes(s)) {
      return { bg: colors.blueSoft, text: colors.blue };
    }
    if (['CANCELLED', 'REFUNDED', 'COMPANY_FALLBACK', 'DISTRIBUTOR_REJECTED'].includes(s)) {
      return { bg: colors.redSoft, text: colors.red };
    }
    return { bg: colors.amberSoft, text: colors.amber };
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title="NTP Partner Orders"
        subtitle={`${filteredOrders.length} order(s)`}
        onBack={() => navigation.goBack()}
        rightElement={
          <TouchableOpacity
            onPress={handleSyncFromNtp}
            disabled={syncing}
            style={styles.syncBtn}>
            {syncing ? (
              <ActivityIndicator size="small" color={colors.blue} />
            ) : (
              <RefreshCw size={18} color={colors.blue} />
            )}
          </TouchableOpacity>
        }
      />

      {roleInfo.isDistributor ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.sectionStrip}
          contentContainerStyle={styles.sectionStripContent}>
          {DISTRIBUTOR_SECTIONS.map((sec) => (
            <TouchableOpacity
              key={sec.key}
              style={[
                styles.sectionPill,
                section === sec.key && styles.sectionPillActive,
              ]}
              onPress={() => setSection(sec.key)}>
              <Text
                style={[
                  styles.sectionText,
                  section === sec.key && styles.sectionTextActive,
                ]}>
                {sec.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{errorMsg}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item._id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Math.max(bottom, 16) + 56 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadOrders();
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <ShoppingBag size={42} color={colors.mutedLight} />
              <Text style={styles.emptyTitle}>No NTP Partner Orders Found</Text>
              <Text style={styles.emptySub}>
                Tap the refresh icon above to pull orders from Nature Tree Paints.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const displayStatus = item.routingStatus || item.status;
            const st = getStatusColors(displayStatus);
            const isReceived = Boolean(item.grn?.dealerPurchaseId);
            const isDistDealerOrder = item.channel === 'DISTRIBUTOR_TO_DEALER';
            return (
              <TouchableOpacity
                activeOpacity={0.82}
                style={styles.card}
                onPress={() => openOrderModal(item)}>
                <View style={styles.cardTop}>
                  <View>
                    <Text style={styles.orderNum}>
                      Order {item.externalOrderNumber || item.externalOrderId}
                    </Text>
                    <Text style={styles.dateText}>
                      {item.dealerName ? `${item.dealerName} · ` : ''}
                      {item.district ? `${item.district} · ` : ''}
                      {item.orderDate
                        ? new Date(item.orderDate).toLocaleDateString('en-IN')
                        : ''}
                    </Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: st.bg }]}>
                    <Text style={[styles.badgeText, { color: st.text }]}>
                      {displayStatus}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardBottom}>
                  <Text style={styles.itemsCount}>
                    {item.items?.length || 0} item(s) ·{' '}
                    {isDistDealerOrder ? 'Dealer Order (Bill GST)' : item.payment?.paymentStatus || 'PENDING'}
                  </Text>
                  <Text style={styles.amount}>
                    ₹{Number(item.totals?.grandTotal || 0).toLocaleString('en-IN')}
                  </Text>
                </View>

                {item.invoiceNumber ? (
                  <View style={styles.receivedRow}>
                    <CheckCircle2 size={14} color={colors.forestGreen} />
                    <Text style={styles.receivedText}>
                      GST Invoice: {item.invoiceNumber}
                    </Text>
                  </View>
                ) : isReceived ? (
                  <View style={styles.receivedRow}>
                    <CheckCircle2 size={14} color={colors.forestGreen} />
                    <Text style={styles.receivedText}>
                      Received into Stock &amp; Purchase ({item.grn.dealerPurchaseNumber})
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          }}
        />
      )}

      <Modal
        visible={Boolean(selectedOrder)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedOrder(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { paddingBottom: Math.max(bottom, 16) + 16 }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  Order {selectedOrder?.externalOrderNumber || selectedOrder?.externalOrderId}
                </Text>
                <Text style={styles.modalSub}>
                  NTP Partner Order · {selectedOrder?.routingStatus || selectedOrder?.status}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedOrder(null)}>
                <X size={22} color={colors.navy} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody}>
              {selectedOrder?.dealerName || selectedOrder?.district ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoTitle}>
                    Dealer: {selectedOrder?.dealerName || '-'} ({selectedOrder?.dealerMobile || '-'})
                  </Text>
                  <Text style={styles.infoSub}>
                    District: {selectedOrder?.district || '-'}, {selectedOrder?.state || '-'}
                  </Text>
                </View>
              ) : null}

              {(selectedOrder?.items || []).map((it, idx) => (
                <View key={`${it.externalProductId || idx}-${idx}`} style={styles.itemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemName}>
                      {it.productName} ({it.packSize})
                    </Text>
                    <Text style={styles.itemMeta}>
                      Qty: {it.quantity} × ₹{Number(it.unitPrice || 0).toLocaleString('en-IN')} · GST{' '}
                      {it.gstRate ?? 18}%
                    </Text>
                  </View>
                  <Text style={styles.itemTotal}>
                    ₹{Number(it.lineTotal || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
              ))}

              {stockCheck ? (
                <View style={styles.infoCard}>
                  <Text style={styles.infoTitle}>
                    Stock Check: {stockCheck.allSufficient ? 'Sufficient Stock Available' : 'Insufficient Stock'}
                  </Text>
                  {stockCheck.items.map((sc, i) => (
                    <Text key={i} style={styles.infoSub}>
                      • {sc.productName}: Need {sc.requiredQty}, Available {sc.availableQty}
                    </Text>
                  ))}
                </View>
              ) : null}

              <View style={styles.totalBox}>
                <Text style={styles.totalLabel}>Grand Total</Text>
                <Text style={styles.totalValue}>
                  ₹{Number(selectedOrder?.totals?.grandTotal || 0).toLocaleString('en-IN')}
                </Text>
              </View>

              {roleInfo.isDistributor &&
              selectedOrder?.channel === 'DISTRIBUTOR_TO_DEALER' &&
              selectedOrder?.billingResponsibility === 'DISTRIBUTOR' &&
              !selectedOrder?.invoiceId ? (
                <View style={{ gap: 10 }}>
                  {selectedOrder.routingStatus === 'WAITING_FOR_DISTRIBUTOR' ? (
                    <TouchableOpacity
                      style={[styles.convertBtn, { backgroundColor: colors.blue }]}
                      disabled={Boolean(busyAction)}
                      onPress={() => handleAcceptOrder(selectedOrder)}>
                      <Text style={styles.convertText}>
                        {busyAction === 'ACCEPT' ? 'Accepting...' : 'Accept District Order'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={styles.convertBtn}
                    disabled={Boolean(busyAction)}
                    onPress={() => handleGenerateDistributorInvoice(selectedOrder)}>
                    <PackageCheck size={18} color={colors.white} />
                    <Text style={styles.convertText}>
                      {busyAction === 'INVOICE'
                        ? 'Generating GST Invoice...'
                        : 'Process & Generate GST Invoice'}
                    </Text>
                  </TouchableOpacity>

                  <TextInput
                    style={styles.reasonInput}
                    value={rejectReason}
                    onChangeText={setRejectReason}
                    placeholder="Reason if unable to fulfil / reject..."
                  />
                  <TouchableOpacity
                    style={[styles.convertBtn, { backgroundColor: colors.red }]}
                    disabled={Boolean(busyAction)}
                    onPress={() => handleRejectOrder(selectedOrder)}>
                    <Text style={styles.convertText}>
                      {busyAction === 'REJECT' ? 'Routing...' : 'Unable to Fulfil (Company Fallback)'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </ScrollView>

            {selectedOrder &&
            selectedOrder.channel !== 'DISTRIBUTOR_TO_DEALER' &&
            !selectedOrder.grn?.dealerPurchaseId &&
            !['CANCELLED', 'REFUNDED', 'DELIVERED', 'SETTLED'].includes(selectedOrder.status) ? (
              <TouchableOpacity
                style={styles.convertBtn}
                disabled={Boolean(busyAction)}
                onPress={() => handleConvertToPurchase(selectedOrder)}>
                {busyAction === 'PURCHASE' ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <PackageCheck size={18} color={colors.white} />
                )}
                <Text style={styles.convertText}>
                  {busyAction === 'PURCHASE'
                    ? 'Creating Purchase & Stock...'
                    : 'Convert to Purchase / GRN'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  syncBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.blueSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionStrip: {
    maxHeight: 48,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sectionStripContent: { paddingHorizontal: spacing.sm, alignItems: 'center', gap: 8 },
  sectionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: colors.canvas,
  },
  sectionPillActive: { backgroundColor: colors.forestGreen },
  sectionText: { fontSize: 12, fontWeight: '600', color: colors.ink },
  sectionTextActive: { color: colors.white },
  errorBanner: {
    margin: spacing.sm,
    padding: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.redSoft,
  },
  errorBannerText: { fontSize: 12, color: colors.red, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.md, gap: 12 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderNum: { fontSize: 15, fontWeight: '800', color: colors.navy },
  dateText: { fontSize: 12, color: colors.muted, marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemsCount: { fontSize: 13, color: colors.muted },
  amount: { fontSize: 16, fontWeight: '800', color: colors.navy },
  receivedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 4 },
  receivedText: { fontSize: 12, fontWeight: '600', color: colors.forestGreen },
  emptyBox: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 24, gap: 10 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.navy },
  emptySub: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: spacing.lg,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 12,
    marginBottom: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: colors.navy },
  modalSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  modalBody: { maxHeight: 420 },
  infoCard: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.blueSoft,
    marginBottom: 10,
    gap: 3,
  },
  infoTitle: { fontSize: 13, fontWeight: '700', color: colors.navy },
  infoSub: { fontSize: 12, color: colors.ink },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  itemName: { fontSize: 14, fontWeight: '700', color: colors.navy },
  itemMeta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  itemTotal: { fontSize: 14, fontWeight: '700', color: colors.navy },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 6,
  },
  totalLabel: { fontSize: 15, fontWeight: '700', color: colors.navy },
  totalValue: { fontSize: 17, fontWeight: '800', color: colors.forestGreen },
  reasonInput: {
    borderWidth: 1,
    borderColor: colors.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.navy,
  },
  convertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.forestGreen,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 6,
  },
  convertText: { color: colors.white, fontWeight: '700', fontSize: 15 },
});
