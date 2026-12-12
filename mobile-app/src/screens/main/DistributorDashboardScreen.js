import React from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  CreditCard,
  FileSpreadsheet,
  IndianRupee,
  ReceiptText,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react-native';
import {
  LowStockAlertsCard,
  MetricCard,
  RecentInvoicesCard,
  RecentTransactionsCard,
  SalesActivityChart,
  formatINR,
  formatUnits,
} from '../../components/DashboardShared';
import {
  NtpGradientBannerCard,
  NtpGradientBorderTile,
  NtpPromoBanner,
  NtpSearchPill,
} from '../../components/NtpDesignPrimitives';
import { colors, spacing } from '../../theme';

/**
 * Distinct Wholesale Distributor Dashboard for Nature Tree Paints Distributors & Distributor Staff.
 */
export default function DistributorDashboardScreen({
  summary,
  refreshing,
  onRefresh,
  navigation,
}) {
  const metrics = summary?.metrics || {};
  const lowStockItems = summary?.lowStockItems || [];
  const recentTransactions = summary?.recentTransactions || [];
  const recentInvoices = summary?.recentInvoices || [];
  const salesChart = summary?.salesChart || [];

  const quickActions = [
    {
      key: 'new-bill',
      label: 'New Bill',
      icon: ReceiptText,
      color: colors.blue,
      bg: colors.blueSoft,
      onPress: () => navigation.navigate('CreateInvoice'),
      testID: 'dist-qa-new-bill',
    },
    {
      key: 'dealers',
      label: 'Dealers',
      icon: Users,
      color: colors.emerald,
      bg: colors.emeraldSoft,
      onPress: () => navigation.navigate('CustomerList'),
      testID: 'dist-qa-dealers',
    },
    {
      key: 'purchase',
      label: 'Purchase',
      icon: Truck,
      color: colors.amber,
      bg: colors.amberSoft,
      onPress: () => navigation.navigate('PurchaseEntry'),
      testID: 'dist-qa-purchase',
    },
    {
      key: 'payments',
      label: 'Payments',
      icon: CreditCard,
      color: colors.purple,
      bg: colors.purpleSoft,
      onPress: () => navigation.navigate('PaymentReceipt'),
      testID: 'dist-qa-payments',
    },
    {
      key: 'reports',
      label: 'GST Reports',
      icon: FileSpreadsheet,
      color: colors.navy,
      bg: '#E2E8F0',
      onPress: () => navigation.navigate('Reports'),
      testID: 'dist-qa-reports',
    },
  ];

  return (
    <ScrollView
      testID="distributor-dashboard"
      style={styles.scrollArea}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.blue}
        />
      }>
      {/* NTP Pill Search Bar */}
      <NtpSearchPill
        placeholder="Search paints, primers, emulsions, SKU..."
        onPress={() => navigation.navigate('Products')}
      />

      {/* NTP Categories / Overview Horizontal Gradient Carousel */}
      <Text style={styles.ntpSectionTitle}>Categories & Overview</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.carouselContent}
        style={styles.carouselWrap}>
        <NtpGradientBannerCard
          id="dst-sales"
          eyebrow="Today's Dispatch & Sales"
          title="Wholesale Revenue"
          value={formatINR(metrics.todaySales ?? 0)}
          valueTestID="dist-today-sales"
          subtitle={`Total Sales: ${formatINR(metrics.totalSales ?? 0)}`}
          gradientColors={['#5B67CA', '#B558D4', '#F3AF8E']}
          icon={TrendingUp}
          onPress={() => navigation.navigate('Billing')}
        />
        <NtpGradientBannerCard
          id="dst-stock"
          eyebrow="Warehouse Stock"
          title="Stock Valuation"
          value={formatINR(metrics.availableStockValue ?? 0)}
          subtitle={`${formatUnits(metrics.availableStockUnits ?? 0)} units in godown`}
          gradientColors={['#0284C7', '#2563EB', '#6366F1']}
          icon={Boxes}
          onPress={() => navigation.navigate('Inventory')}
        />
        <NtpGradientBannerCard
          id="dst-recv"
          eyebrow="Dealer Dues"
          title="Receivables"
          value={formatINR(metrics.totalReceivables ?? 0)}
          subtitle="Tap to open dealer ledger"
          gradientColors={['#059669', '#0D9488', '#34D399']}
          icon={ArrowDownLeft}
          onPress={() => navigation.navigate('Ledger')}
        />
        <NtpGradientBannerCard
          id="dst-purch"
          eyebrow="Company Supply"
          title="Total Purchase"
          value={formatINR(metrics.totalPurchases ?? 0)}
          subtitle={`Payables: ${formatINR(metrics.totalPayables ?? 0)}`}
          gradientColors={['#D97706', '#EA580C', '#F59E0B']}
          icon={Truck}
          onPress={() => navigation.navigate('PurchaseEntry')}
        />
      </ScrollView>

      {/* NTP Specialized Services 2x2 Gradient-Bordered Grid */}
      <Text style={styles.ntpSectionTitle}>Specialized Operations</Text>
      <View style={styles.servicesGrid}>
        <NtpGradientBorderTile
          id="dst-qa-bill"
          testID="dist-qa-new-bill"
          eyebrow="Dealer Billing"
          title="New Bill"
          icon={ReceiptText}
          iconColor="#2563EB"
          borderColors={['#2563EB', '#06B6D4']}
          onPress={() => navigation.navigate('CreateInvoice')}
        />
        <NtpGradientBorderTile
          id="dst-qa-dlr"
          testID="dist-qa-dealers"
          eyebrow="Channel Network"
          title="Dealers"
          icon={Users}
          iconColor="#DB2777"
          borderColors={['#DB2777', '#F59E0B']}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <NtpGradientBorderTile
          id="dst-qa-purch"
          testID="dist-qa-purchase"
          eyebrow="Company Inward"
          title="Purchase"
          icon={Truck}
          iconColor="#7C3AED"
          borderColors={['#7C3AED', '#EC4899']}
          onPress={() => navigation.navigate('PurchaseEntry')}
        />
        <NtpGradientBorderTile
          id="dst-qa-pay"
          testID="dist-qa-payments"
          eyebrow="Quick Entry"
          title="Payments"
          icon={CreditCard}
          iconColor="#E11D48"
          borderColors={['#E11D48', '#F59E0B']}
          onPress={() => navigation.navigate('PaymentReceipt')}
        />
      </View>

      {/* NTP Featured Promo Banner */}
      <NtpPromoBanner
        title="NTP PARTNER ORDERS"
        subtitle="Sync Nature Tree Partner Orders & Receive Stock"
        ctaLabel="Open"
        onPress={() => navigation.navigate('MallOrders')}
      />

      {/* Distributor Wholesale Summary Card */}
      <View style={styles.hero}>
        <View style={styles.heroHeaderRow}>
          <View style={styles.heroIcon}>
            <IndianRupee color={colors.gold} size={18} />
          </View>
          <View>
            <Text style={styles.heroEyebrow}>DISTRIBUTOR OVERVIEW</Text>
            <Text style={styles.heroLabel}>SALES & PURCHASE SUMMARY</Text>
          </View>
        </View>

        <View style={styles.heroSplitRow}>
          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel}>Total Sales</Text>
            <Text style={styles.heroSplitValue} testID="dist-total-sales">
              {formatINR(metrics.totalSales ?? 0)}
            </Text>
          </View>
          <View style={styles.heroSplitDivider} />
          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel}>Total Purchase</Text>
            <Text style={styles.heroSplitValue} testID="dist-total-purchase">
              {formatINR(metrics.totalPurchases ?? 0)}
            </Text>
          </View>
        </View>
      </View>

      {/* Distribution & Stock KPI Grid */}
      <Text style={styles.sectionHeading}>Distribution & Stock Summary</Text>
      <View style={styles.metricsGrid}>
        <MetricCard
          testID="dist-available-stock"
          title="Available Stock"
          value={`${formatUnits(metrics.availableStockUnits ?? 0)} units`}
          caption={`${metrics.totalProducts ?? 0} active products`}
          icon={Boxes}
          tone={{ background: colors.blueSoft, foreground: colors.blue }}
          onPress={() => navigation.navigate('Inventory')}
        />
        <MetricCard
          testID="dist-stock-value"
          title="Stock Value"
          value={formatINR(metrics.availableStockValue ?? 0)}
          caption="Warehouse valuation"
          icon={Wallet}
          tone={{ background: colors.goldBadge, foreground: colors.goldDark }}
          onPress={() => navigation.navigate('Inventory')}
        />
        <MetricCard
          testID="dist-total-dealers"
          title="Total Dealers"
          value={formatUnits(metrics.totalDealers ?? 0)}
          caption="Assigned dealer network"
          icon={Users}
          tone={{ background: colors.emeraldSoft, foreground: colors.emerald }}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <MetricCard
          testID="dist-total-sales-card"
          title="Total Sales"
          value={formatINR(metrics.totalSales ?? 0)}
          caption={`This month: ${formatINR(metrics.monthlySales ?? 0)}`}
          icon={TrendingUp}
          tone={{ background: colors.purpleSoft, foreground: colors.purple }}
          onPress={() => navigation.navigate('Billing')}
        />
        <MetricCard
          testID="dist-receivables"
          title="Receivables"
          value={formatINR(metrics.totalReceivables ?? 0)}
          caption="Due from dealers & buyers"
          icon={ArrowDownLeft}
          tone={{ background: colors.greenSoft, foreground: colors.green }}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <MetricCard
          testID="dist-payables"
          title="Payables"
          value={formatINR(metrics.totalPayables ?? 0)}
          caption="Due to company & suppliers"
          icon={ArrowUpRight}
          tone={{ background: colors.amberSoft, foreground: colors.amber }}
          onPress={() => navigation.navigate('PurchaseEntry')}
        />
      </View>

      {/* Low Stock Alerts */}
      <LowStockAlertsCard
        lowStockItems={lowStockItems}
        lowStockCount={metrics.lowStockCount ?? lowStockItems.length}
        onPressInventory={() => navigation.navigate('Inventory')}
      />

      {/* 7-Day Sales Activity (IST) */}
      <SalesActivityChart salesChart={salesChart} accentColor={colors.blue} />

      {/* Recent Transactions (Payment Receipts & Payouts) */}
      <RecentTransactionsCard
        transactions={recentTransactions}
        onPressViewAll={() => navigation.navigate('PaymentReceipt')}
      />

      {/* Recent Invoices */}
      <RecentInvoicesCard
        invoices={recentInvoices}
        onPressInvoice={(invoiceId) =>
          navigation.navigate('InvoiceDetail', { invoiceId })
        }
        onPressViewAll={() => navigation.navigate('Billing')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    padding: spacing.md,
    paddingBottom: 110,
  },
  ntpSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.headerText,
    marginBottom: 10,
  },
  carouselWrap: {
    marginHorizontal: -spacing.md,
    marginBottom: 18,
  },
  carouselContent: {
    paddingHorizontal: spacing.md,
    gap: 12,
  },
  servicesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 18,
  },
  hero: {
    backgroundColor: colors.navy,
    borderRadius: 16,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderBottomWidth: 3,
    borderBottomColor: colors.gold,
    elevation: 4,
    shadowColor: colors.navy,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  heroIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(212, 175, 55, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroEyebrow: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  heroLabel: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 1,
  },
  heroValue: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  heroSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroSplitCol: {
    flex: 1,
  },
  heroSplitDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    marginHorizontal: 12,
  },
  heroSplitLabel: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 11,
    fontWeight: '600',
  },
  heroSplitValue: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
    marginBottom: spacing.xs,
    marginLeft: 2,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
});
