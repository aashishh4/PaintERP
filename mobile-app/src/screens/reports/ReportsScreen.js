import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Share,
  Alert
} from 'react-native';
import {
  AlertCircle,
  FileSpreadsheet,
  Share2,
  BarChart3,
  TrendingUp,
  CreditCard,
  Building,
  Receipt,
  Boxes,
  Users,
  BookOpen,
  Scale,
  ChevronRight,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function ReportsScreen({ navigation }) {
  const [gstSummary, setGstSummary] = useState(null);
  const [gstr3b, setGstr3b] = useState(null);
  const [exportingGstr1, setExportingGstr1] = useState(false);
  const [dashSummary, setDashSummary] = useState(null);
  const [parties, setParties] = useState([]);
  const [trialBalance, setTrialBalance] = useState(null);
  const [trialBalanceRestricted, setTrialBalanceRestricted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setError('');
    setTrialBalanceRestricted(false);
    try {
      const [gstRes, dashRes, partiesRes, tbRes, gstr3bRes] = await Promise.all([
        apiClient.get('/reports/gst-summary'),
        apiClient.get('/reports/dashboard'),
        apiClient.get('/parties').catch(() => null),
        apiClient.get('/accounting/trial-balance').catch((tbErr) => {
          if (tbErr?.response?.status === 403) {
            setTrialBalanceRestricted(true);
          }
          return null;
        }),
        apiClient.get('/gst/gstr-3b').catch(() => null),
      ]);

      if (!gstRes.data?.success || !dashRes.data?.success) {
        throw new Error('Invalid response received from reports API.');
      }

      setGstSummary(gstRes.data.data);
      setGstr3b(gstr3bRes?.data?.success ? gstr3bRes.data.data : null);
      setDashSummary(dashRes.data.data);
      setParties(Array.isArray(partiesRes?.data?.data) ? partiesRes.data.data : []);
      setTrialBalance(tbRes?.data?.success ? tbRes.data.data : null);
    } catch (err) {
      setGstSummary(null);
      setDashSummary(null);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load financial & GST reports. Please try again.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const onRefresh = () => {
    setRefreshing(true);
    loadReports();
  };

  const handleExportGstr1 = async () => {
    setExportingGstr1(true);
    try {
      const res = await apiClient.get('/gst/gstr-1/export-json');
      const payload = res.data?.data ?? res.data;
      await Share.share({
        title: 'GSTR-1 Export JSON',
        message: JSON.stringify(payload, null, 2),
      });
    } catch (err) {
      Alert.alert(
        'Export Failed',
        err?.response?.data?.message || err?.message || 'Unable to export GSTR-1 JSON.',
      );
    } finally {
      setExportingGstr1(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <AppHeader
          title="Financial & GST Reports"
          onBack={() => navigation.goBack()}
        />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      </View>
    );
  }

  if (error || !gstSummary || !dashSummary) {
    return (
      <View style={styles.container}>
        <AppHeader
          title="Financial & GST Reports"
          onBack={() => navigation.goBack()}
        />
        <View style={styles.errorContainer} testID="reports-error-state">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Reports</Text>
          <Text style={styles.errorMessage}>
            {error || 'Report data could not be retrieved from the server.'}
          </Text>
          <View style={styles.retryBtnWrap}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                loadReports();
              }}
              testID="reports-retry-button"
            />
          </View>
        </View>
      </View>
    );
  }

  const metrics = dashSummary.metrics || {};
  const gst = gstSummary;
  const outstandingParties = parties.filter(
    (p) => Math.abs(Number(p.outstandingBalance || p.currentBalance || 0)) > 0,
  );

  return (
    <View style={styles.container}>
      <AppHeader
        title="Financial & GST Reports"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.blue}
          />
        }>
        {/* Quick Report Modules (Stock, Sales, Purchase, Customer & Supplier Ledgers) */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <TrendingUp size={18} color={colors.blue} />
            <Text style={styles.cardTitle}>Business & Ledger Reports</Text>
          </View>
          {[
            {
              key: 'stock',
              title: 'Stock Report',
              sub: `${metrics.totalProducts ?? 0} SKUs · ${Number(metrics.availableStockUnits || 0).toLocaleString('en-IN')} units (₹${Number(metrics.availableStockValue || 0).toLocaleString('en-IN')})`,
              icon: Boxes,
              color: colors.forestGreen,
              onPress: () => navigation.navigate('Workspace', { screen: 'Inventory' }),
            },
            {
              key: 'sales',
              title: 'Sales Report',
              sub: `Total Sales: ₹${Number(metrics.totalSales || 0).toLocaleString('en-IN')} · Monthly: ₹${Number(metrics.monthlySales || 0).toLocaleString('en-IN')}`,
              icon: Receipt,
              color: colors.blue,
              onPress: () => navigation.navigate('Workspace', { screen: 'Billing' }),
            },
            {
              key: 'purchase',
              title: 'Purchase Report',
              sub: `Total Purchases: ₹${Number(metrics.totalPurchases || 0).toLocaleString('en-IN')}`,
              icon: Building,
              color: colors.amber,
              onPress: () => navigation.navigate('PurchaseEntry'),
            },
            {
              key: 'cust-ledger',
              title: 'Customer Ledger',
              sub: `Receivables: ₹${Number(metrics.totalReceivables || 0).toLocaleString('en-IN')}`,
              icon: Users,
              color: colors.emerald,
              onPress: () => navigation.navigate('Ledger'),
            },
            {
              key: 'supp-ledger',
              title: 'Supplier Ledger',
              sub: `Payables: ₹${Number(metrics.totalPayables || 0).toLocaleString('en-IN')}`,
              icon: BookOpen,
              color: colors.purple,
              onPress: () => navigation.navigate('Ledger'),
            },
          ].map((rep) => {
            const Icon = rep.icon;
            return (
              <TouchableOpacity
                key={rep.key}
                style={styles.reportNavRow}
                onPress={rep.onPress}>
                <View style={[styles.reportNavIcon, { backgroundColor: `${rep.color}15` }]}>
                  <Icon size={17} color={rep.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reportNavTitle}>{rep.title}</Text>
                  <Text style={styles.reportNavSub} numberOfLines={1}>
                    {rep.sub}
                  </Text>
                </View>
                <ChevronRight size={17} color={colors.muted} />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Outstanding Report */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Users size={18} color={colors.amber} />
            <Text style={styles.cardTitle}>
              Outstanding Report ({outstandingParties.length} parties)
            </Text>
          </View>
          <View style={styles.statGrid}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Receivables</Text>
              <Text style={[styles.statVal, { color: colors.green }]}>
                ₹{Number(metrics.totalReceivables || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Payables</Text>
              <Text style={[styles.statVal, { color: colors.red }]}>
                ₹{Number(metrics.totalPayables || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>
          {outstandingParties.slice(0, 6).map((p) => {
            const bal = Number(p.outstandingBalance || p.currentBalance || 0);
            return (
              <TouchableOpacity
                key={p._id}
                style={styles.partyOutRow}
                onPress={() =>
                  navigation.navigate('PartyLedgerDetail', {
                    partyId: p._id,
                    partyName: p.name,
                  })
                }>
                <View style={{ flex: 1 }}>
                  <Text style={styles.partyOutName}>{p.name}</Text>
                  <Text style={styles.partyOutType}>{p.partyType}</Text>
                </View>
                <Text
                  style={[
                    styles.partyOutAmt,
                    { color: p.partyType === 'SUPPLIER' ? colors.red : colors.forestGreen },
                  ]}>
                  ₹{Math.abs(bal).toLocaleString('en-IN')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Trial Balance */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Scale size={18} color={colors.purple} />
            <Text style={styles.cardTitle}>Trial Balance</Text>
          </View>
          {trialBalanceRestricted ? (
            <Text style={styles.b2bText}>
              Trial Balance requires accounting read permission for your account role.
            </Text>
          ) : trialBalance ? (
            <>
              <View style={styles.statGrid}>
                <View style={styles.statCol}>
                  <Text style={styles.statLabel}>Total Debit</Text>
                  <Text style={styles.statVal}>
                    ₹{Number(trialBalance.totalDebit || trialBalance.totals?.debit || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
                <View style={styles.statCol}>
                  <Text style={styles.statLabel}>Total Credit</Text>
                  <Text style={styles.statVal}>
                    ₹{Number(trialBalance.totalCredit || trialBalance.totals?.credit || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
              </View>
              {(trialBalance.accounts || trialBalance.rows || []).slice(0, 6).map((acc, idx) => (
                <View key={acc._id || acc.code || idx} style={styles.partyOutRow}>
                  <Text style={[styles.partyOutName, { flex: 1 }]} numberOfLines={1}>
                    {acc.name || acc.accountName}
                  </Text>
                  <Text style={styles.partyOutType}>
                    Dr ₹{Number(acc.debit || 0).toLocaleString('en-IN')} · Cr ₹{Number(acc.credit || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.b2bText}>No Trial Balance entries recorded yet.</Text>
          )}
        </View>
        {/* 1. GST Return Summary */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <FileSpreadsheet size={18} color={colors.blue} />
            <Text style={styles.cardTitle}>GST Compliance & Tax Summary</Text>
          </View>

          <View style={styles.statGrid}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Taxable Value</Text>
              <Text style={styles.statVal}>
                ₹{Number(gst.totalTaxableValue || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Tax Collected</Text>
              <Text style={[styles.statVal, { color: colors.blue }]}>
                ₹{Number(gst.totalTax || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <View style={styles.taxSplitRow}>
            <View style={styles.taxBox}>
              <Text style={styles.taxBoxLabel}>CGST (Central)</Text>
              <Text style={styles.taxBoxVal}>
                ₹{Number(gst.totalCGST || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.taxBox}>
              <Text style={styles.taxBoxLabel}>SGST (State)</Text>
              <Text style={styles.taxBoxVal}>
                ₹{Number(gst.totalSGST || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.taxBox}>
              <Text style={styles.taxBoxLabel}>IGST (Inter-state)</Text>
              <Text style={styles.taxBoxVal}>
                ₹{Number(gst.totalIGST || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          <View style={styles.b2bBox}>
            <Text style={styles.b2bText}>
              B2B Registered Invoices: {gst.b2bCount || 0} · B2C Consumer Bills: {gst.b2cCount || 0}
            </Text>
          </View>

          {gstr3b ? (
            <View style={styles.gstr3bBox}>
              <Text style={styles.gstr3bTitle}>GSTR-3B Monthly Return Summary</Text>
              <View style={styles.taxSplitRow}>
                <View style={styles.taxBox}>
                  <Text style={styles.taxBoxLabel}>Output GST</Text>
                  <Text style={styles.taxBoxVal}>
                    ₹{Number(gstr3b.table31_outwardSupplies?.totalOutputTax || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
                <View style={styles.taxBox}>
                  <Text style={styles.taxBoxLabel}>Eligible ITC</Text>
                  <Text style={[styles.taxBoxVal, { color: colors.forestGreen }]}>
                    ₹{Number(gstr3b.table4_eligibleItc?.totalItc || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
                <View style={styles.taxBox}>
                  <Text style={styles.taxBoxLabel}>Net Payable</Text>
                  <Text style={[styles.taxBoxVal, { color: colors.blue }]}>
                    ₹{Number(gstr3b.table61_taxPayable?.totalNetPayable || 0).toLocaleString('en-IN')}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.exportBtn, exportingGstr1 && { opacity: 0.7 }]}
            disabled={exportingGstr1}
            onPress={handleExportGstr1}>
            {exportingGstr1 ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <>
                <Share2 size={16} color={colors.white} />
                <Text style={styles.exportBtnText}>Export / Share GSTR-1 JSON</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* 2. Cash & Bank Balances */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <CreditCard size={18} color={colors.green} />
            <Text style={styles.cardTitle}>Liquidity & Bank Balances</Text>
          </View>

          <View style={styles.statGrid}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Cash in Hand</Text>
              <Text style={[styles.statVal, { color: colors.green }]}>
                ₹{Number(metrics.cashInHand || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Bank Account Balance</Text>
              <Text style={[styles.statVal, { color: colors.blue }]}>
                ₹{Number(metrics.bankBalance || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          </View>

          <View style={[styles.statGrid, { marginTop: spacing.sm }]}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>UPI Digital Collections</Text>
              <Text style={styles.statVal}>
                ₹{Number(metrics.upiCollections || 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Invoices Count</Text>
              <Text style={styles.statVal}>{dashSummary?.sales?.count || 0}</Text>
            </View>
          </View>
        </View>

        {/* 3. Receivables & Payables */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <TrendingUp size={18} color={colors.amber} />
            <Text style={styles.cardTitle}>Working Capital & Outstandings</Text>
          </View>

          <View style={styles.statGrid}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Receivables (Due In)</Text>
              <Text style={[styles.statVal, { color: colors.red }]}>
                ₹{Number(metrics.totalReceivables || 0).toLocaleString('en-IN')}
              </Text>
              <Text style={styles.subNote}>Amount customers owe you</Text>
            </View>

            <View style={styles.statCol}>
              <Text style={styles.statLabel}>Total Payables (Due Out)</Text>
              <Text style={[styles.statVal, { color: colors.amber }]}>
                ₹{Number(metrics.totalPayables || 0).toLocaleString('en-IN')}
              </Text>
              <Text style={styles.subNote}>Amount you owe suppliers</Text>
            </View>
          </View>
        </View>

        {/* 4. Sales Trend (Last 7 Days) */}
        {dashSummary?.salesChart?.length > 0 && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <BarChart3 size={18} color={colors.blue} />
              <Text style={styles.cardTitle}>7-Day Sales Trend</Text>
            </View>

            <View style={styles.chartRow}>
              {dashSummary.salesChart.map((bar, idx) => {
                const maxAmount = Math.max(...dashSummary.salesChart.map((b) => b.amount), 1);
                const heightPct = Math.max(15, Math.round((bar.amount / maxAmount) * 100));

                return (
                  <View key={idx} style={styles.chartBarCol}>
                    <View style={styles.barContainer}>
                      <View style={[styles.barFill, { height: `${heightPct}%` }]} />
                    </View>
                    <Text style={styles.barDay}>{bar.day}</Text>
                    <Text style={styles.barAmt}>₹{Math.round(bar.amount / 1000)}k</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 12
  },
  errorMessage: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 18
  },
  retryBtnWrap: {
    width: '60%'
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  backBtn: {
    padding: 6
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginLeft: 6
  },
  statGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  statCol: {
    flex: 1
  },
  statLabel: {
    fontSize: 11,
    color: colors.muted
  },
  statVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 2
  },
  subNote: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  taxSplitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  taxBox: {
    flex: 1,
    backgroundColor: colors.canvas,
    padding: spacing.xs,
    borderRadius: 6,
    alignItems: 'center',
    marginHorizontal: 2
  },
  taxBoxLabel: {
    fontSize: 10,
    color: colors.muted
  },
  taxBoxVal: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2
  },
  b2bBox: {
    backgroundColor: colors.blueSoft,
    padding: spacing.xs,
    borderRadius: 6,
    marginTop: spacing.sm,
    alignItems: 'center'
  },
  b2bText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.blue
  },
  chartRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 120,
    paddingTop: spacing.sm
  },
  chartBarCol: {
    flex: 1,
    alignItems: 'center',
    height: '100%'
  },
  barContainer: {
    flex: 1,
    width: 14,
    backgroundColor: colors.canvas,
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden'
  },
  barFill: {
    backgroundColor: colors.blue,
    borderRadius: 7
  },
  barDay: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 4
  },
  barAmt: {
    fontSize: 9,
    color: colors.muted
  },
  reportNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 10,
  },
  reportNavIcon: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportNavTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.navy,
  },
  reportNavSub: {
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 1,
  },
  partyOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 6,
  },
  partyOutName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.navy,
  },
  partyOutType: {
    fontSize: 11,
    color: colors.muted,
  },
  partyOutAmt: {
    fontSize: 13,
    fontWeight: '800',
  },
  gstr3bBox: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  gstr3bTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.navy,
    marginBottom: 8,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.navy,
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: spacing.sm,
  },
  exportBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
