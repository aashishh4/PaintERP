import React from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  ChevronRight,
  CircleUserRound,
  PackageSearch,
  ReceiptText,
  Wallet,
} from 'lucide-react-native';
import PrimaryButton from './PrimaryButton';
import { BRAND } from '../config/branding';
import { useAppInsets } from '../utils/useAppInsets';
import { colors, spacing } from '../theme';

const LOGO_SOURCE = require('../assets/logo.jpg');

/**
 * Formats a number in standard Indian Rupee grouping (e.g. ₹1,24,500).
 */
export function formatINR(value) {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

/**
 * Compact Indian currency label for chart columns.
 * Never shows "₹0k" for non-zero amounts under ₹1,000.
 */
export function formatCompactINR(value) {
  const num = Number(value);
  const safe = Number.isFinite(num) && num > 0 ? num : 0;
  if (safe === 0) {
    return '₹0';
  }
  if (safe < 1000) {
    return `₹${Math.round(safe)}`;
  }
  if (safe < 100000) {
    const k = safe / 1000;
    return k >= 10 || Number.isInteger(k)
      ? `₹${Math.round(k)}k`
      : `₹${k.toFixed(1)}k`;
  }
  const l = safe / 100000;
  return l >= 10 ? `₹${Math.round(l)}L` : `₹${l.toFixed(1)}L`;
}

export function formatUnits(value) {
  const num = Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return `${Math.round(safe).toLocaleString('en-IN')}`;
}

export function DashboardHeader({
  ownerName,
  businessName,
  roleBadgeText,
  isDealer,
  onPressProfile,
  onPressAlerts,
  alertCount = 0,
}) {
  const { top } = useAppInsets();

  return (
    <View style={[styles.headerContainer, { paddingTop: top + 8 }]}>
      <View style={styles.header}>
        <View style={styles.headerBrandRow}>
          <TouchableOpacity
            onPress={onPressProfile}
            activeOpacity={0.75}
            style={styles.headerLeft}>
            <Text style={styles.ntpBrandTitle} numberOfLines={1}>
              {BRAND.companyName === 'NATURE TREE PAINTS'
                ? 'Nature Tree Paints'
                : BRAND.companyName}
            </Text>
            <View style={styles.ntpSubRow}>
              <Text style={styles.business} numberOfLines={1} ellipsizeMode="tail">
                {ownerName} · {businessName}
              </Text>
              <View
                testID="dashboard-role-badge"
                style={[
                  styles.roleBadge,
                  isDealer ? styles.roleBadgeDealer : styles.roleBadgeDistributor,
                ]}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.roleText,
                    isDealer ? styles.roleTextDealer : styles.roleTextDistributor,
                  ]}>
                  {roleBadgeText}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="View stock alerts"
            onPress={onPressAlerts || onPressProfile}>
            <Bell size={21} color={colors.headerText} strokeWidth={2} />
            {alertCount > 0 ? (
              <View style={styles.alertBadge}>
                <Text style={styles.alertBadgeText}>
                  {alertCount > 99 ? '99+' : alertCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            onPress={onPressProfile}>
            <CircleUserRound size={22} color={colors.headerText} strokeWidth={2} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export function MetricCard({
  title,
  value,
  caption,
  icon: Icon,
  tone,
  onPress,
  testID,
}) {
  const Container = onPress ? TouchableOpacity : View;
  return (
    <Container
      testID={testID}
      activeOpacity={onPress ? 0.72 : 1}
      onPress={onPress}
      style={styles.metric}>
      <View style={styles.metricTopRow}>
        <View style={[styles.metricIcon, { backgroundColor: tone.background }]}>
          <Icon color={tone.foreground} size={18} />
        </View>
        {onPress ? <ChevronRight size={14} color={colors.mutedLight} /> : null}
      </View>
      <Text style={styles.metricValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.metricTitle} numberOfLines={1}>
        {title}
      </Text>
      {caption ? (
        <Text style={styles.metricCaption} numberOfLines={1}>
          {caption}
        </Text>
      ) : null}
    </Container>
  );
}

export function QuickActionsStrip({ actions }) {
  return (
    <View style={styles.quickActionsContainer}>
      {actions.map((act) => {
        const Icon = act.icon;
        return (
          <TouchableOpacity
            key={act.key}
            testID={act.testID}
            activeOpacity={0.72}
            style={styles.quickActionBtn}
            onPress={act.onPress}>
            <View style={[styles.quickActionIconBox, { backgroundColor: act.bg }]}>
              <Icon size={19} color={act.color} />
            </View>
            <Text style={styles.quickActionText} numberOfLines={1}>
              {act.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function SalesActivityChart({ salesChart = [], accentColor = colors.blue }) {
  const hasAnySales = salesChart.some((b) => (Number(b.amount) || 0) > 0);
  const maxAmount = Math.max(...salesChart.map((b) => Number(b.amount) || 0), 1);

  return (
    <View style={styles.card} testID="dashboard-sales-chart">
      <View style={styles.cardHeaderRow}>
        <View style={styles.cardTitleGroup}>
          <BarChart3 size={16} color={accentColor} />
          <Text style={styles.cardTitle}>7-Day Sales Activity (IST)</Text>
        </View>
      </View>

      {!salesChart.length || !hasAnySales ? (
        <View style={styles.chartEmptyBox}>
          <Text style={styles.emptyText}>
            No active sales recorded in the last 7 days
          </Text>
        </View>
      ) : (
        <View style={styles.chartRow}>
          {salesChart.map((bar, idx) => {
            const amount = Number(bar.amount) || 0;
            const heightPct =
              amount <= 0
                ? 0
                : Math.max(8, Math.round((amount / maxAmount) * 100));

            return (
              <View key={bar.date || idx} style={styles.chartBarCol}>
                <View style={styles.barContainer}>
                  {heightPct > 0 ? (
                    <View
                      testID={`chart-bar-fill-${idx}`}
                      style={[
                        styles.barFill,
                        { height: `${heightPct}%`, backgroundColor: accentColor },
                      ]}
                    />
                  ) : (
                    <View testID={`chart-bar-zero-${idx}`} style={styles.barZeroBaseline} />
                  )}
                </View>
                <Text style={styles.barDay}>{bar.day}</Text>
                <Text
                  style={[styles.barAmt, amount === 0 && styles.barAmtZero]}
                  numberOfLines={1}>
                  {formatCompactINR(amount)}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export function LowStockAlertsCard({
  lowStockItems = [],
  lowStockCount = 0,
  onPressInventory,
}) {
  return (
    <View style={styles.card} testID="dashboard-low-stock-card">
      <View style={styles.cardHeaderRow}>
        <View style={styles.cardTitleGroup}>
          <AlertTriangle
            size={16}
            color={lowStockCount > 0 ? colors.red : colors.emerald}
          />
          <Text style={styles.cardTitle}>
            Low Stock Alerts {lowStockCount > 0 ? `(${lowStockCount})` : ''}
          </Text>
        </View>
        <TouchableOpacity
          testID="low-stock-view-all"
          onPress={onPressInventory}
          activeOpacity={0.7}
          style={styles.viewAllBtn}>
          <Text style={styles.viewAllText}>Inventory</Text>
          <ChevronRight size={14} color={colors.blue} />
        </TouchableOpacity>
      </View>

      {lowStockItems.length > 0 ? (
        lowStockItems.map((item, idx) => {
          const isOut = Number(item.availableQuantity) === 0;
          return (
            <TouchableOpacity
              key={item._id || `${item.productName}-${idx}`}
              testID={`low-stock-item-${idx}`}
              activeOpacity={0.7}
              onPress={onPressInventory}
              style={[
                styles.alertRow,
                idx < lowStockItems.length - 1 && styles.rowBorder,
              ]}>
              <View
                style={[
                  styles.alertIconBox,
                  { backgroundColor: isOut ? colors.redSoft : colors.amberSoft },
                ]}>
                <PackageSearch
                  size={16}
                  color={isOut ? colors.red : colors.amber}
                />
              </View>
              <View style={styles.alertCopy}>
                <Text style={styles.alertTitle} numberOfLines={1}>
                  {item.productName}
                </Text>
                <Text style={styles.alertMeta} numberOfLines={1}>
                  {[item.packSize, item.batchNumber ? `Batch ${item.batchNumber}` : '']
                    .filter(Boolean)
                    .join(' · ') || 'Stock batch'}{' '}
                  · Reorder ≤ {item.reorderLevel ?? 5}
                </Text>
              </View>
              <View
                style={[
                  styles.stockPill,
                  isOut ? styles.stockPillOut : styles.stockPillLow,
                ]}>
                <Text
                  style={[
                    styles.stockPillText,
                    isOut ? styles.stockPillTextOut : styles.stockPillTextLow,
                  ]}>
                  {isOut ? '0 left' : `${item.availableQuantity} left`}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })
      ) : (
        <View style={styles.emptyInline}>
          <Text style={styles.emptyText}>
            All inventory batches are healthy (above reorder level)
          </Text>
        </View>
      )}
    </View>
  );
}

export function RecentTransactionsCard({ transactions = [], onPressViewAll }) {
  return (
    <View style={styles.card} testID="dashboard-recent-transactions">
      <View style={styles.cardHeaderRow}>
        <View style={styles.cardTitleGroup}>
          <Wallet size={16} color={colors.blue} />
          <Text style={styles.cardTitle}>Recent Transactions</Text>
        </View>
        {onPressViewAll ? (
          <TouchableOpacity
            onPress={onPressViewAll}
            activeOpacity={0.7}
            style={styles.viewAllBtn}>
            <Text style={styles.viewAllText}>Record</Text>
            <ChevronRight size={14} color={colors.blue} />
          </TouchableOpacity>
        ) : null}
      </View>

      {transactions.length > 0 ? (
        transactions.slice(0, 5).map((trx, idx) => {
          const isReceipt = trx.paymentType === 'RECEIPT';
          return (
            <View
              key={trx._id || idx}
              style={[
                styles.listRow,
                idx < Math.min(transactions.length, 5) - 1 && styles.rowBorder,
              ]}>
              <View
                style={[
                  styles.listIconBox,
                  { backgroundColor: isReceipt ? colors.greenSoft : colors.amberSoft },
                ]}>
                {isReceipt ? (
                  <ArrowDownLeft size={16} color={colors.green} />
                ) : (
                  <ArrowUpRight size={16} color={colors.amber} />
                )}
              </View>
              <View style={styles.listCopy}>
                <Text style={styles.listTitle} numberOfLines={1}>
                  {trx.partyName || trx.voucherNumber || 'Payment Voucher'}
                </Text>
                <Text style={styles.listSub} numberOfLines={1}>
                  {isReceipt ? 'Receipt' : 'Payment'} · {trx.paymentMode || 'CASH'}
                  {trx.voucherNumber ? ` · ${trx.voucherNumber}` : ''}
                </Text>
              </View>
              <Text
                style={[
                  styles.listAmount,
                  { color: isReceipt ? colors.green : colors.amber },
                ]}>
                {isReceipt ? '+' : '-'}
                {formatINR(trx.amount)}
              </Text>
            </View>
          );
        })
      ) : (
        <View style={styles.emptyInline}>
          <Text style={styles.emptyText}>No recent payment transactions yet</Text>
        </View>
      )}
    </View>
  );
}

export function RecentInvoicesCard({ invoices = [], onPressInvoice, onPressViewAll }) {
  return (
    <View style={styles.card} testID="dashboard-recent-invoices">
      <View style={styles.cardHeaderRow}>
        <View style={styles.cardTitleGroup}>
          <ReceiptText size={16} color={colors.navy} />
          <Text style={styles.cardTitle}>Recent Invoices</Text>
        </View>
        {onPressViewAll ? (
          <TouchableOpacity
            onPress={onPressViewAll}
            activeOpacity={0.7}
            style={styles.viewAllBtn}>
            <Text style={styles.viewAllText}>All Bills</Text>
            <ChevronRight size={14} color={colors.blue} />
          </TouchableOpacity>
        ) : null}
      </View>

      {invoices.length > 0 ? (
        invoices.slice(0, 5).map((invoice, idx) => (
          <TouchableOpacity
            key={invoice._id || idx}
            testID={`recent-invoice-item-${idx}`}
            activeOpacity={0.7}
            onPress={() => onPressInvoice(invoice._id)}
            style={[
              styles.listRow,
              idx < Math.min(invoices.length, 5) - 1 && styles.rowBorder,
            ]}>
            <View style={[styles.listIconBox, { backgroundColor: colors.blueSoft }]}>
              <ReceiptText size={16} color={colors.blue} />
            </View>
            <View style={styles.listCopy}>
              <Text style={styles.listTitle} numberOfLines={1}>
                {invoice.invoiceNumber || 'Sales Invoice'}
              </Text>
              <Text style={styles.listSub} numberOfLines={1}>
                {invoice.buyerDetails?.name || 'Customer'} ·{' '}
                {invoice.paymentStatus || 'Recorded'}
              </Text>
            </View>
            <Text style={styles.listAmount}>{formatINR(invoice.grandTotal)}</Text>
          </TouchableOpacity>
        ))
      ) : (
        <View style={styles.emptyInline}>
          <Text style={styles.emptyText}>No active sales invoices recorded yet</Text>
        </View>
      )}
    </View>
  );
}

export function DashboardLoadingState() {
  return (
    <View style={styles.stateContainer} testID="dashboard-loading-state">
      <ActivityIndicator size="large" color={colors.blue} />
      <Text style={styles.stateSub}>Loading live business metrics...</Text>
    </View>
  );
}

export function DashboardErrorState({ message, onRetry }) {
  return (
    <View style={styles.stateContainer} testID="dashboard-error-state">
      <AlertCircle size={36} color={colors.red} />
      <Text style={styles.stateTitle}>Dashboard Unavailable</Text>
      <Text style={styles.stateSub}>
        {message || 'Could not retrieve live dashboard metrics from the server.'}
      </Text>
      <View style={styles.retryWrap}>
        <PrimaryButton
          title="Retry"
          onPress={onRetry}
          testID="dashboard-retry-button"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingBottom: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  headerBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
    marginRight: spacing.xs,
  },
  menuBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ntpBrandTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.headerText,
    letterSpacing: -0.2,
  },
  ntpSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 1,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  alertBadge: {
    position: 'absolute',
    top: 1,
    right: 0,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  alertBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  headerLogoContainer: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.gold,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogo: {
    width: 42,
    height: 42,
  },
  headerLeft: {
    flex: 1,
  },
  brandBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 1,
  },
  brandEyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.goldDark,
    letterSpacing: 0.5,
  },
  brandTaglineDot: {
    fontSize: 8,
    color: colors.mutedLight,
  },
  brandTaglineText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: colors.muted,
    flexShrink: 1,
  },
  greeting: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.navy,
  },
  business: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: 112,
  },
  roleBadgeDistributor: {
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  roleBadgeDealer: {
    backgroundColor: colors.emeraldSoft,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  roleText: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  roleTextDistributor: {
    color: colors.blueDark,
  },
  roleTextDealer: {
    color: colors.forestGreen,
  },
  profileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderRadius: 14,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickActionBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  quickActionIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  quickActionText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
  },
  metric: {
    width: '48.5%',
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metricTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  metricIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
  },
  metricTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  metricCaption: {
    fontSize: 10.5,
    color: colors.muted,
    marginTop: 2,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
  },
  viewAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 2,
    paddingLeft: 8,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.blue,
  },
  chartRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 112,
    paddingTop: 8,
  },
  chartBarCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
  },
  barContainer: {
    flex: 1,
    width: 16,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 8,
  },
  barZeroBaseline: {
    width: '100%',
    height: 2,
    backgroundColor: '#CBD5E1',
  },
  barDay: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 5,
  },
  barAmt: {
    fontSize: 9.5,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 1,
  },
  barAmtZero: {
    color: colors.mutedLight,
  },
  chartEmptyBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  alertIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertCopy: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
  },
  alertMeta: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  stockPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stockPillOut: {
    backgroundColor: colors.redSoft,
  },
  stockPillLow: {
    backgroundColor: colors.amberSoft,
  },
  stockPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  stockPillTextOut: {
    color: colors.red,
  },
  stockPillTextLow: {
    color: colors.amber,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  listIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listCopy: {
    flex: 1,
  },
  listTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink,
  },
  listSub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  listAmount: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.navy,
  },
  emptyInline: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  emptyText: {
    color: colors.muted,
    fontSize: 12.5,
    textAlign: 'center',
  },
  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  stateTitle: {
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
