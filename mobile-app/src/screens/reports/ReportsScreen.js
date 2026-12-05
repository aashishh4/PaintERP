import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import {
  AlertCircle,
  ArrowLeft,
  FileSpreadsheet,
  PieChart,
  BarChart3,
  TrendingUp,
  CreditCard,
  Building,
  Receipt
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import PrimaryButton from '../../components/PrimaryButton';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function ReportsScreen({ navigation }) {
  const [gstSummary, setGstSummary] = useState(null);
  const [dashSummary, setDashSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadReports = useCallback(async () => {
    setError('');
    try {
      const [gstRes, dashRes] = await Promise.all([
        apiClient.get('/reports/gst-summary'),
        apiClient.get('/reports/dashboard')
      ]);

      if (!gstRes.data?.success || !dashRes.data?.success) {
        throw new Error('Invalid response received from reports API.');
      }

      setGstSummary(gstRes.data.data);
      setDashSummary(dashRes.data.data);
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
  }
});
