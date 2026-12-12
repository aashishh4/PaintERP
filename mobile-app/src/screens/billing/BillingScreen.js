import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import { Plus, Search, ReceiptText, Calendar, User, ChevronRight } from 'lucide-react-native';
import { useAuth } from '../../auth/AuthContext';
import { apiClient, verifyBackendHealth } from '../../services/apiClient';
import NetworkErrorBanner from '../../components/NetworkErrorBanner';
import { useAppInsets } from '../../utils/useAppInsets';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { NtpAmbientBackground } from '../../components/NtpDesignPrimitives';
import { colors, spacing } from '../../theme';

export default function BillingScreen({ navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canCreateInvoice = hasPermission(roleInfo, 'billing:create');
  const { top } = useAppInsets();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [connectionError, setConnectionError] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const fetchInvoices = useCallback(async (isManualRetry = false) => {
    if (isManualRetry) setRetrying(true);
    try {
      // First verify backend health before loading invoices
      const health = await verifyBackendHealth();
      if (!health.connected) {
        setConnectionError(
          health.message || 'Cannot connect to PaintERP server. Check your connection or PC LAN IP.'
        );
        setInvoices([]);
        return;
      }

      const res = await apiClient.get('/invoices');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setInvoices(res.data.data);
        setConnectionError(null);
      } else {
        setInvoices([]);
      }
    } catch (err) {
      console.warn('Failed to load invoices:', err?.message);
      const isNetworkErr = !err.response || err.message?.includes('Network Error');
      setConnectionError(
        isNetworkErr
          ? `Network Error: Unable to reach backend at ${apiClient.defaults.baseURL || 'configured URL'}. Check your Wi-Fi or ADB reverse connection.`
          : (err.response?.data?.message || err.message || 'Failed to load invoices')
      );
      setInvoices([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setRetrying(false);
    }
  }, []);

  const { refreshNow } = useScreenFocusRefresh(fetchInvoices, { navigation });

  const onRefresh = () => {
    setRefreshing(true);
    refreshNow();
  };

  const filteredInvoices = invoices.filter((inv) => {
    const matchesSearch =
      inv.invoiceNumber?.toLowerCase().includes(search.toLowerCase()) ||
      inv.buyerDetails?.name?.toLowerCase().includes(search.toLowerCase()) ||
      inv.partyId?.name?.toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === 'ALL' || inv.paymentStatus === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const getStatusColor = (status) => {
    switch (status) {
      case 'PAID':
        return { bg: colors.greenSoft, text: colors.green };
      case 'PARTIAL':
        return { bg: colors.amberSoft, text: colors.amber };
      case 'UNPAID':
      default:
        return { bg: colors.redSoft, text: colors.red };
    }
  };

  const renderInvoiceItem = ({ item }) => {
    const statusTone = getStatusColor(item.paymentStatus);
    const dateFormatted = new Date(item.invoiceDate || item.createdAt).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: item._id })}>
        <View style={styles.cardHeader}>
          <View style={styles.invoiceNumberRow}>
            <ReceiptText size={16} color={colors.blue} />
            <Text style={styles.invoiceNumber}>{item.invoiceNumber}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusTone.bg }]}>
            <Text style={[styles.statusText, { color: statusTone.text }]}>
              {item.paymentStatus || 'UNPAID'}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.infoRow}>
            <User size={14} color={colors.muted} />
            <Text style={styles.partyName} numberOfLines={1}>
              {item.buyerDetails?.name || item.partyId?.name || 'Walk-in Customer'}
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Calendar size={14} color={colors.muted} />
            <Text style={styles.dateText}>{dateFormatted}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.amountLabel}>Grand Total</Text>
            <Text style={styles.amountValue}>
              ₹{Number(item.grandTotal || 0).toLocaleString('en-IN')}
            </Text>
          </View>

          {item.dueAmount > 0 && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.dueLabel}>Balance Due</Text>
              <Text style={styles.dueValue}>
                ₹{Number(item.dueAmount || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          )}

          <ChevronRight size={18} color={colors.muted} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <NtpAmbientBackground />
      {/* Header with Safe Area Inset */}
      <View style={[styles.topBar, { paddingTop: top + 6 }]}>
        <View>
          <Text style={styles.headerTitle}>Billing & Invoices</Text>
          <Text style={styles.headerSubtitle}>
            {invoices.length} sales invoices recorded
          </Text>
        </View>
        {canCreateInvoice ? (
          <TouchableOpacity
            style={styles.createButton}
            onPress={() => navigation.navigate('CreateInvoice')}>
            <Plus size={16} color={colors.white} />
            <Text style={styles.createButtonText}>New Invoice</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Network Error Diagnostic Banner */}
      {connectionError ? (
        <NetworkErrorBanner
          title="Billing Sync Offline"
          message={connectionError}
          onRetry={() => fetchInvoices(true)}
          retrying={retrying}
        />
      ) : null}

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <Search size={16} color={colors.muted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by invoice # or customer..."
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {['ALL', 'UNPAID', 'PARTIAL', 'PAID'].map((status) => (
          <TouchableOpacity
            key={status}
            style={[
              styles.filterPill,
              statusFilter === status && styles.filterPillActive
            ]}
            onPress={() => setStatusFilter(status)}>
            <Text
              style={[
                styles.filterPillText,
                statusFilter === status && styles.filterPillTextActive
              ]}>
              {status}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Invoice List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={filteredInvoices}
          keyExtractor={(item) => item._id}
          renderItem={renderInvoiceItem}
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
              <ReceiptText size={48} color={colors.border} />
              <Text style={styles.emptyTitle}>
                {connectionError ? 'Invoices Data Unavailable' : 'No Invoices Found'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {connectionError
                  ? 'Resolve server connectivity using the banner above to load your invoices.'
                  : search
                  ? 'Try adjusting your search criteria'
                  : 'Create your first GST invoice'}
              </Text>
              {!search && !connectionError && (
                <TouchableOpacity
                  style={[styles.createButton, { marginTop: spacing.md }]}
                  onPress={() => navigation.navigate('CreateInvoice')}>
                  <Plus size={16} color={colors.white} />
                  <Text style={styles.createButtonText}>Create Tax Invoice</Text>
                </TouchableOpacity>
              )}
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
    backgroundColor: colors.canvas
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink
  },
  headerSubtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blue,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8
  },
  createButtonText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: 13,
    marginLeft: 6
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
    borderColor: colors.border
  },
  searchIcon: {
    marginRight: 6
  },
  searchInput: {
    flex: 1,
    height: 40,
    fontSize: 13,
    color: colors.ink
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  filterPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.xs
  },
  filterPillActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted
  },
  filterPillTextActive: {
    color: colors.white
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 110
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs
  },
  invoiceNumberRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  invoiceNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginLeft: 6
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700'
  },
  cardBody: {
    marginVertical: spacing.xs
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4
  },
  partyName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
    marginLeft: 6
  },
  dateText: {
    fontSize: 12,
    color: colors.muted,
    marginLeft: 6
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  amountLabel: {
    fontSize: 11,
    color: colors.muted
  },
  amountValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink
  },
  dueLabel: {
    fontSize: 11,
    color: colors.red
  },
  dueValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.red
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl * 2
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    marginTop: spacing.sm
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    textAlign: 'center'
  }
});
