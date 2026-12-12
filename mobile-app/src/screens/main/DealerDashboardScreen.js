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
  Store,
  Truck,
  Users,
  Wallet,
} from 'lucide-react-native';
import {
  LowStockAlertsCard,
  MetricCard,
  RecentInvoicesCard,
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
 * Distinct Retail Dealer Dashboard for Nature Tree Paints Dealers & Dealer Staff.
 */
export default function DealerDashboardScreen({
  summary,
  refreshing,
  onRefresh,
  navigation,
}) {
  const metrics = summary?.metrics || {};
  const lowStockItems = summary?.lowStockItems || [];
  const recentInvoices = summary?.recentInvoices || [];
  const salesChart = summary?.salesChart || [];

  const quickActions = [
    {
      key: 'new-bill',
      label: 'New Bill',
      icon: ReceiptText,
      color: colors.forestGreen,
      bg: colors.emeraldSoft,
      onPress: () => navigation.navigate('CreateInvoice'),
      testID: 'dealer-qa-new-bill',
    },
    {
      key: 'customers',
      label: 'Customers',
      icon: Users,
      color: colors.blue,
      bg: colors.blueSoft,
      onPress: () => navigation.navigate('CustomerList'),
      testID: 'dealer-qa-customers',
    },
    {
      key: 'stock-in',
      label: 'Stock In',
      icon: Truck,
      color: colors.amber,
      bg: colors.amberSoft,
      onPress: () => navigation.navigate('PurchaseEntry'),
      testID: 'dealer-qa-purchase',
    },
    {
      key: 'collections',
      label: 'Collect',
      icon: CreditCard,
      color: colors.purple,
      bg: colors.purpleSoft,
      onPress: () => navigation.navigate('PaymentReceipt'),
      testID: 'dealer-qa-payments',
    },
    {
      key: 'reports',
      label: 'Reports',
      icon: FileSpreadsheet,
      color: colors.navy,
      bg: '#E2E8F0',
      onPress: () => navigation.navigate('Reports'),
      testID: 'dealer-qa-reports',
    },
  ];

  return (
    <ScrollView
      testID="dealer-dashboard"
      style={styles.scrollArea}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.forestGreen}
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
          id="dlr-sales"
          eyebrow="Today's Counter Sales"
          title="Counter Revenue"
          value={formatINR(metrics.todaySales ?? 0)}
          valueTestID="dealer-today-sales"
          subtitle={`Monthly: ${formatINR(metrics.monthlySales ?? 0)}`}
          gradientColors={['#5B67CA', '#B558D4', '#F3AF8E']}
          icon={Store}
          onPress={() => navigation.navigate('Billing')}
        />
        <NtpGradientBannerCard
          id="dlr-stock"
          eyebrow="Store Inventory"
          title="Stock Valuation"
          value={formatINR(metrics.availableStockValue ?? 0)}
          subtitle={`${formatUnits(metrics.availableStockUnits ?? 0)} units available`}
          gradientColors={['#0284C7', '#2563EB', '#6366F1']}
          icon={Boxes}
          onPress={() => navigation.navigate('Inventory')}
        />
        <NtpGradientBannerCard
          id="dlr-recv"
          eyebrow="Customer Dues"
          title="Receivables"
          value={formatINR(metrics.totalReceivables ?? 0)}
          subtitle="Tap to open party ledger"
          gradientColors={['#059669', '#0D9488', '#34D399']}
          icon={ArrowDownLeft}
          onPress={() => navigation.navigate('Ledger')}
        />
        <NtpGradientBannerCard
          id="dlr-purch"
          eyebrow="Distributor Supply"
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
          id="dlr-qa-bill"
          testID="dealer-qa-new-bill"
          eyebrow="Counter Billing"
          title="New Bill"
          icon={ReceiptText}
          iconColor="#2563EB"
          borderColors={['#2563EB', '#06B6D4']}
          onPress={() => navigation.navigate('CreateInvoice')}
        />
        <NtpGradientBorderTile
          id="dlr-qa-cust"
          testID="dealer-qa-customers"
          eyebrow="Party Network"
          title="Customers"
          icon={Users}
          iconColor="#DB2777"
          borderColors={['#DB2777', '#F59E0B']}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <NtpGradientBorderTile
          id="dlr-qa-stock"
          testID="dealer-qa-purchase"
          eyebrow="At Your Store"
          title="Stock In"
          icon={Truck}
          iconColor="#7C3AED"
          borderColors={['#7C3AED', '#EC4899']}
          onPress={() => navigation.navigate('PurchaseEntry')}
        />
        <NtpGradientBorderTile
          id="dlr-qa-pay"
          testID="dealer-qa-payments"
          eyebrow="Quick Entry"
          title="Collect"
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

      {/* Dealer Retail Store Summary Card */}
      <View style={styles.hero}>
        <View style={styles.heroHeaderRow}>
          <View style={styles.heroIcon}>
            <Store color={colors.gold} size={18} />
          </View>
          <View>
            <Text style={styles.heroEyebrow}>DEALER STORE OVERVIEW</Text>
            <Text style={styles.heroLabel}>MONTHLY & PURCHASE SUMMARY</Text>
          </View>
        </View>

        <View style={styles.heroSplitRow}>
          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel}>Monthly Sales</Text>
            <Text style={styles.heroSplitValue} testID="dealer-monthly-sales">
              {formatINR(metrics.monthlySales ?? 0)}
            </Text>
          </View>
          <View style={styles.heroSplitDivider} />
          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel}>Total Purchase</Text>
            <Text style={styles.heroSplitValue} testID="dealer-total-purchase">
              {formatINR(metrics.totalPurchases ?? 0)}
            </Text>
          </View>
        </View>
      </View>

      {/* Retail Store & Inventory KPI Grid */}
      <Text style={styles.sectionHeading}>Store Performance & Inventory</Text>
      <View style={styles.metricsGrid}>
        <MetricCard
          testID="dealer-available-stock"
          title="Available Stock"
          value={`${formatUnits(metrics.availableStockUnits ?? 0)} units`}
          caption={`${metrics.totalProducts ?? 0} store items`}
          icon={Boxes}
          tone={{ background: colors.emeraldSoft, foreground: colors.forestGreen }}
          onPress={() => navigation.navigate('Inventory')}
        />
        <MetricCard
          testID="dealer-stock-value"
          title="Stock Value"
          value={formatINR(metrics.availableStockValue ?? 0)}
          caption="Store inventory value"
          icon={Wallet}
          tone={{ background: colors.goldBadge, foreground: colors.goldDark }}
          onPress={() => navigation.navigate('Inventory')}
        />
        <MetricCard
          testID="dealer-total-customers"
          title="Total Customers"
          value={formatUnits(metrics.totalCustomers ?? 0)}
          caption="Retail, painters & contractors"
          icon={Users}
          tone={{ background: colors.blueSoft, foreground: colors.blue }}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <MetricCard
          testID="dealer-total-purchase-card"
          title="Total Purchase"
          value={formatINR(metrics.totalPurchases ?? 0)}
          caption={`This month: ${formatINR(metrics.monthlyPurchases ?? 0)}`}
          icon={IndianRupee}
          tone={{ background: colors.purpleSoft, foreground: colors.purple }}
          onPress={() => navigation.navigate('PurchaseEntry')}
        />
        <MetricCard
          testID="dealer-receivables"
          title="Receivables"
          value={formatINR(metrics.totalReceivables ?? 0)}
          caption="Pending from customers"
          icon={ArrowDownLeft}
          tone={{ background: colors.greenSoft, foreground: colors.green }}
          onPress={() => navigation.navigate('CustomerList')}
        />
        <MetricCard
          testID="dealer-payables"
          title="Payables"
          value={formatINR(metrics.totalPayables ?? 0)}
          caption="Due to distributor/suppliers"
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
      <SalesActivityChart
        salesChart={salesChart}
        accentColor={colors.forestGreen}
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
    backgroundColor: '#064E3B',
    borderRadius: 16,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderBottomWidth: 3,
    borderBottomColor: colors.gold,
    elevation: 4,
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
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
    color: 'rgba(255, 255, 255, 0.78)',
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
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  heroSplitCol: {
    flex: 1,
  },
  heroSplitDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginHorizontal: 12,
  },
  heroSplitLabel: {
    color: 'rgba(255, 255, 255, 0.74)',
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
