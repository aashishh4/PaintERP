import React, { useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Image,
} from 'react-native';
import {
  Users,
  Store,
  Building2,
  BookOpen,
  Truck,
  ShoppingBag,
  CreditCard,
  Receipt,
  RotateCcw,
  PackageMinus,
  FileSpreadsheet,
  CircleUserRound,
  LogOut,
  ChevronRight,
  Activity,
} from 'lucide-react-native';
import { useAuth } from '../../auth/AuthContext';
import { BRAND } from '../../config/branding';
import { useAppInsets } from '../../utils/useAppInsets';
import { canAccessRoute, resolveWorkspaceRole } from '../../utils/roleUtils';
import { NtpAmbientBackground } from '../../components/NtpDesignPrimitives';
import { colors, spacing } from '../../theme';

const LOGO_SOURCE = require('../../assets/logo.jpg');

export default function MoreMenuScreen({ navigation }) {
  const { top } = useAppInsets();
  const { profile, signOut } = useAuth();

  const roleInfo = resolveWorkspaceRole(profile);
  const seller = profile?.seller || {};
  const user = profile?.user || {};

  const handleLogout = useCallback(() => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            try {
              await signOut();
            } catch (err) {
              console.warn('Sign out error:', err);
            }
          },
        },
      ],
      { cancelable: true },
    );
  }, [signOut]);

  const menuSections = useMemo(() => {
    const networkAndParties = [];

    // Distributor-only Assigned Dealer Network (never visible to Dealer)
    if (roleInfo.isDistributor && canAccessRoute(roleInfo, 'MyDealers')) {
      networkAndParties.push({
        key: 'my-dealers',
        testID: 'more-item-my-dealers',
        label: 'My Dealers',
        sub: 'View active dealers assigned to your distribution network',
        icon: Store,
        color: colors.emerald,
        onPress: () => navigation.navigate('MyDealers'),
      });
    }

    if (canAccessRoute(roleInfo, 'CustomerList')) {
      networkAndParties.push({
        key: 'customers',
        testID: 'more-item-customers',
        label: 'Customers',
        sub: roleInfo.isDistributor
          ? 'Manage trade buyers, contractors & direct customers'
          : 'Manage retail customers, painters & contractors',
        icon: Users,
        color: colors.blue,
        onPress: () =>
          navigation.navigate('CustomerList', {
            mode: 'CUSTOMERS',
            title: 'Customers',
          }),
      });

      networkAndParties.push({
        key: 'suppliers',
        testID: 'more-item-suppliers',
        label: 'Suppliers',
        sub: roleInfo.isDistributor
          ? 'Manage company & raw material suppliers'
          : 'Manage distributors & paint suppliers',
        icon: Building2,
        color: colors.navy,
        onPress: () =>
          navigation.navigate('CustomerList', {
            initialFilter: 'SUPPLIER',
            title: 'Suppliers',
          }),
      });
    }

    const operationsAndFinance = [];

    if (canAccessRoute(roleInfo, 'MallOrders')) {
      operationsAndFinance.push({
        key: 'mall-orders',
        testID: 'more-item-mall-orders',
        label: 'NTP Partner Orders',
        sub: 'View synced Nature Tree Paints orders & receive into stock/purchase',
        icon: ShoppingBag,
        color: colors.amber,
        onPress: () => navigation.navigate('MallOrders'),
      });
    }

    if (canAccessRoute(roleInfo, 'PurchaseEntry')) {
      operationsAndFinance.push({
        key: 'purchase',
        testID: 'more-item-purchase',
        label: 'Purchase',
        sub: 'Record inward supplier bills & update warehouse stock',
        icon: Truck,
        color: colors.green,
        onPress: () => navigation.navigate('PurchaseEntry'),
      });
    }

    if (canAccessRoute(roleInfo, 'PaymentReceipt')) {
      operationsAndFinance.push({
        key: 'payments',
        testID: 'more-item-payments',
        label: 'Payments',
        sub: roleInfo.isDistributor
          ? 'Record dealer collections & supplier payouts'
          : 'Record customer receipts & supplier payments',
        icon: CreditCard,
        color: colors.purple,
        onPress: () => navigation.navigate('PaymentReceipt'),
      });
    }

    if (canAccessRoute(roleInfo, 'Ledger')) {
      operationsAndFinance.push({
        key: 'ledger',
        testID: 'more-item-ledger',
        label: 'Ledger',
        sub: roleInfo.isDistributor
          ? 'Party ledger statements for dealers, customers & suppliers'
          : 'Party ledger statements for customers & suppliers',
        icon: BookOpen,
        color: colors.blueDark,
        onPress: () => navigation.navigate('Ledger'),
      });
    }

    if (canAccessRoute(roleInfo, 'Expenses')) {
      operationsAndFinance.push({
        key: 'expenses',
        testID: 'more-item-expenses',
        label: 'Expenses',
        sub: 'Record business expenses, receipts & double-entry vouchers',
        icon: Receipt,
        color: colors.forestGreen,
        onPress: () => navigation.navigate('Expenses'),
      });
    }

    if (canAccessRoute(roleInfo, 'SalesReturns')) {
      operationsAndFinance.push({
        key: 'sales-returns',
        testID: 'more-item-sales-returns',
        label: 'Sales Returns',
        sub: 'Issue customer Credit Notes, GST reversals & stock returns',
        icon: RotateCcw,
        color: colors.blue,
        onPress: () => navigation.navigate('SalesReturns'),
      });
    }

    if (canAccessRoute(roleInfo, 'PurchaseReturns')) {
      operationsAndFinance.push({
        key: 'purchase-returns',
        testID: 'more-item-purchase-returns',
        label: 'Purchase Returns',
        sub: 'Issue supplier Debit Notes & deduct returned batch stock',
        icon: PackageMinus,
        color: colors.amber,
        onPress: () => navigation.navigate('PurchaseReturns'),
      });
    }

    const complianceAndReports = [];

    if (canAccessRoute(roleInfo, 'GstComplianceHub')) {
      complianceAndReports.push({
        key: 'gst-compliance-hub',
        testID: 'more-item-gst-compliance-hub',
        label: 'GST Compliance Hub (MOCK)',
        sub: 'GSTR-1/3B filing workflow, mock OTP authorization & PMT-06 challans',
        icon: FileSpreadsheet,
        color: colors.forestGreen,
        onPress: () => navigation.navigate('GstComplianceHub'),
      });
    }

    if (canAccessRoute(roleInfo, 'Reports')) {
      complianceAndReports.push({
        key: 'gst-reports',
        testID: 'more-item-gst-reports',
        label: 'GST & Business Reports',
        sub: 'CGST/SGST/IGST summary, liquidity & working capital',
        icon: FileSpreadsheet,
        color: colors.amber,
        onPress: () => navigation.navigate('Reports'),
      });
    }

    const accountItems = [
      {
        key: 'profile',
        testID: 'more-item-profile',
        label: 'Profile & Business Details',
        sub: 'View registered legal business, GSTIN & operator identity',
        icon: CircleUserRound,
        color: colors.ink,
        onPress: () => navigation.navigate('Profile'),
      },
      {
        key: 'app-health',
        testID: 'more-item-app-health',
        label: 'App Health & Diagnostics',
        sub: 'Verify backend connectivity & report technical issues',
        icon: Activity,
        color: colors.blue,
        onPress: () => navigation.navigate('AppHealth'),
      },
      {
        key: 'sign-out',
        testID: 'more-item-sign-out',
        label: 'Sign Out',
        sub: 'Safely sign out of your account on this device',
        icon: LogOut,
        color: colors.red,
        onPress: handleLogout,
      },
    ];

    const sections = [];
    if (networkAndParties.length > 0) {
      sections.push({
        title: roleInfo.isDistributor ? 'NETWORK & PARTIES' : 'CUSTOMERS & SUPPLIERS',
        items: networkAndParties,
      });
    }
    if (operationsAndFinance.length > 0) {
      sections.push({
        title: 'PURCHASES & PAYMENTS',
        items: operationsAndFinance,
      });
    }
    if (complianceAndReports.length > 0) {
      sections.push({
        title: 'GST & REPORTS',
        items: complianceAndReports,
      });
    }
    sections.push({
      title: 'PROFILE & ACCOUNT',
      items: accountItems,
    });

    return sections;
  }, [roleInfo, navigation, handleLogout]);

  return (
    <View style={styles.container} testID="more-menu-screen">
      <NtpAmbientBackground />
      {/* Top Header with Safe Area Inset */}
      <View style={[styles.header, { paddingTop: top + 6 }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerLogoContainer}>
            <Image
              source={LOGO_SOURCE}
              style={styles.headerLogo}
              resizeMode="contain"
              accessibilityLabel="Nature Tree Paints Logo"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandSubtitle}>
              {BRAND.companyName} • {BRAND.tagline}
            </Text>
            <Text style={styles.headerTitle}>
              {roleInfo.isDistributor ? 'Distributor Modules' : 'Dealer Modules'}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {/* Business Profile Summary Banner */}
        <View style={styles.profileBanner}>
          <View style={styles.brandLogoBadge}>
            <Image
              source={LOGO_SOURCE}
              style={styles.brandLogoImage}
              resizeMode="contain"
            />
          </View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.businessName} numberOfLines={1}>
              {seller.businessName || seller.tradeName || 'Authorized Partner'}
            </Text>
            <Text style={styles.ownerName}>
              {user.name || 'Account Owner'} ·{' '}
              <Text
                testID="more-role-tag"
                style={[
                  styles.roleTag,
                  roleInfo.isDealer && { color: colors.forestGreen },
                ]}>
                {roleInfo.roleBadgeText}
              </Text>
            </Text>
            <Text style={styles.gstinText}>
              GSTIN: {seller.gstin || 'UNREGISTERED'}
            </Text>
          </View>
        </View>

        {/* Role & Permission Filtered Menu Sections */}
        {menuSections.map((sec) => (
          <View key={sec.title} style={styles.sectionBox}>
            <Text style={styles.sectionHeading}>{sec.title}</Text>
            <View style={styles.sectionCard}>
              {sec.items.map((item, itemIdx) => {
                const IconComponent = item.icon;
                const isLast = itemIdx === sec.items.length - 1;
                return (
                  <TouchableOpacity
                    key={item.key}
                    testID={item.testID}
                    style={[styles.menuItem, !isLast && styles.menuItemBorder]}
                    activeOpacity={0.7}
                    onPress={item.onPress}>
                    <View
                      style={[
                        styles.menuIconBox,
                        { backgroundColor: item.color + '15' },
                      ]}>
                      <IconComponent size={18} color={item.color} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text
                        style={[
                          styles.menuItemLabel,
                          item.key === 'sign-out' && { color: colors.red },
                        ]}>
                        {item.label}
                      </Text>
                      <Text style={styles.menuItemSub}>{item.sub}</Text>
                    </View>
                    <ChevronRight size={16} color={colors.muted} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}

        {/* Prominent Logout Button */}
        <TouchableOpacity
          style={styles.logoutBtn}
          activeOpacity={0.7}
          onPress={handleLogout}>
          <LogOut size={16} color={colors.red} />
          <Text style={styles.logoutBtnText}>Sign Out from Workspace</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerLogoContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.gold,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogo: {
    width: 40,
    height: 40,
  },
  brandLogoBadge: {
    width: 50,
    height: 50,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.gold,
    overflow: 'hidden',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImage: {
    width: 46,
    height: 46,
  },
  brandSubtitle: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.goldDark,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.navy,
  },
  content: {
    padding: spacing.md,
    paddingBottom: 110,
  },
  profileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  businessName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.navy,
  },
  ownerName: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  roleTag: {
    fontWeight: '800',
    color: colors.blue,
  },
  gstinText: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  sectionBox: {
    marginBottom: spacing.md,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 6,
    marginLeft: 4,
    letterSpacing: 0.5,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
  },
  menuItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemLabel: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.ink,
  },
  menuItemSub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.redSoft,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  logoutBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.red,
    marginLeft: 8,
  },
});
