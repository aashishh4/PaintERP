import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  ReceiptText,
  ShoppingBag,
  Truck,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { resolveWorkspaceRole } from '../../utils/roleUtils';
import { useAppInsets } from '../../utils/useAppInsets';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

const FILTERS = ['ALL', 'MALL', 'STOCK', 'RECEIVABLES', 'PAYABLES'];

export default function NotificationsScreen({ navigation }) {
  const { bottom } = useAppInsets();
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const mallEndpoint = roleInfo.isDistributor
    ? '/integrations/mall/distributor/orders'
    : '/integrations/mall/dealer/orders';

  const [notifications, setNotifications] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const [mallRes, dashRes, invRes, purchRes] = await Promise.all([
        apiClient.get(mallEndpoint).catch(() => null),
        apiClient.get('/reports/dashboard').catch(() => null),
        apiClient.get('/invoices').catch(() => null),
        apiClient.get('/purchases').catch(() => null),
      ]);

      const items = [];

      const mallOrders = Array.isArray(mallRes?.data?.data)
        ? mallRes.data.data
        : [];
      mallOrders
        .filter(
          (o) =>
            !o.grn?.dealerPurchaseId &&
            !['DELIVERED', 'SETTLED', 'CANCELLED', 'REFUNDED'].includes(o.status),
        )
        .forEach((o) => {
          items.push({
            id: `mall-${o._id}`,
            type: 'MALL',
            title: `NTP Partner Order ${o.externalOrderNumber || o.externalOrderId} (${o.status})`,
            subtitle: `₹${Number(o.totals?.grandTotal || 0).toLocaleString('en-IN')} · Tap to receive stock & create purchase`,
            tone: colors.forestGreen,
            bg: colors.emeraldSoft,
            icon: ShoppingBag,
            onPress: () => navigation.navigate('MallOrders'),
          });
        });

      const lowStock = dashRes?.data?.data?.lowStockItems || [];
      lowStock.forEach((item, idx) => {
        items.push({
          id: `stock-${item._id || idx}`,
          type: 'STOCK',
          title: `Low Stock: ${item.productName || item.name || 'Paint Item'}`,
          subtitle: `${item.packSize || 'Pack'} · Only ${item.availableStock ?? item.currentStock ?? 0} units left`,
          tone: colors.red,
          bg: colors.redSoft,
          icon: AlertTriangle,
          onPress: () => navigation.navigate('Workspace', { screen: 'Inventory' }),
        });
      });

      const invoices = Array.isArray(invRes?.data?.data) ? invRes.data.data : [];
      invoices
        .filter((inv) => Number(inv.dueAmount || 0) > 0)
        .slice(0, 15)
        .forEach((inv) => {
          items.push({
            id: `inv-${inv._id}`,
            type: 'RECEIVABLES',
            title: `Payment Due: ${inv.invoiceNumber}`,
            subtitle: `${inv.buyerDetails?.name || 'Customer'} · Due ₹${Number(inv.dueAmount || 0).toLocaleString('en-IN')}`,
            tone: colors.amber,
            bg: colors.amberSoft,
            icon: ReceiptText,
            onPress: () =>
              navigation.navigate('InvoiceDetail', { invoiceId: inv._id }),
          });
        });

      const purchases = Array.isArray(purchRes?.data?.data)
        ? purchRes.data.data
        : [];
      purchases
        .filter((p) => Number(p.dueAmount || 0) > 0)
        .slice(0, 15)
        .forEach((p) => {
          items.push({
            id: `purch-${p._id}`,
            type: 'PAYABLES',
            title: `Supplier Bill Due: ${p.supplierInvoiceNumber || p.purchaseNumber || 'Purchase'}`,
            subtitle: `${p.supplierId?.name || 'Supplier'} · Due ₹${Number(p.dueAmount || 0).toLocaleString('en-IN')}`,
            tone: colors.blue,
            bg: colors.blueSoft,
            icon: Truck,
            onPress: () => navigation.navigate('PurchaseEntry'),
          });
        });

      setNotifications(items);
    } catch (err) {
      console.warn('Failed to load notifications:', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [navigation, mallEndpoint]);

  useScreenFocusRefresh(loadNotifications, { navigation });

  const filtered =
    filter === 'ALL'
      ? notifications
      : notifications.filter((n) => n.type === filter);

  return (
    <View style={styles.container}>
      <AppHeader
        title="Notifications & Alerts"
        subtitle={`${notifications.length} active alerts`}
        onBack={() => navigation.goBack()}
      />

      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f;
          return (
            <TouchableOpacity
              key={f}
              style={[styles.filterPill, active && styles.filterPillActive]}
              onPress={() => setFilter(f)}>
              <Text
                style={[styles.filterText, active && styles.filterTextActive]}>
                {f}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Math.max(bottom, 16) + 56 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadNotifications();
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Bell size={40} color={colors.mutedLight} />
              <Text style={styles.emptyTitle}>All Caught Up</Text>
              <Text style={styles.emptySub}>
                No pending stock alerts or overdue bills right now.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const Icon = item.icon;
            return (
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.card}
                onPress={item.onPress}>
                <View style={[styles.iconWrap, { backgroundColor: item.bg }]}>
                  <Icon size={19} color={item.tone} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardSub}>{item.subtitle}</Text>
                </View>
                <ChevronRight size={18} color={colors.muted} />
              </TouchableOpacity>
            );
          }}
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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterPillActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  filterText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
  },
  filterTextActive: {
    color: colors.white,
  },
  list: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.navy,
  },
  cardSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
  },
  emptySub: {
    fontSize: 12.5,
    color: colors.muted,
    textAlign: 'center',
  },
});
