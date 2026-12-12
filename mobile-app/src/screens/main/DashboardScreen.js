import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import { useAuth } from '../../auth/AuthContext';
import PrimaryButton from '../../components/PrimaryButton';
import {
  DashboardErrorState,
  DashboardHeader,
  DashboardLoadingState,
} from '../../components/DashboardShared';
import { NtpAmbientBackground } from '../../components/NtpDesignPrimitives';
import DistributorDashboardScreen from './DistributorDashboardScreen';
import DealerDashboardScreen from './DealerDashboardScreen';
import { apiClient } from '../../services/apiClient';
import { resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

export default function DashboardScreen({ navigation }) {
  const { profile, signOut } = useAuth();
  const [summary, setSummary] = useState(null);
  const [alertCount, setAlertCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const roleInfo = resolveWorkspaceRole(profile);

  const loadSummary = useCallback(async () => {
    if (!roleInfo.isValid) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    setError('');
    try {
      const response = await apiClient.get('/reports/dashboard');
      if (!response.data?.success || !response.data?.data) {
        throw new Error('Invalid dashboard response from server.');
      }
      const dashData = response.data.data;
      setSummary(dashData);

      // Compute combined live alert badge (Low Stock + Pending NTP Mall Orders + Unpaid Bills)
      const mallEndpoint = roleInfo.isDistributor
        ? '/integrations/mall/distributor/orders'
        : '/integrations/mall/dealer/orders';
      const [mallRes, invRes] = await Promise.all([
        apiClient.get(mallEndpoint).catch(() => null),
        apiClient.get('/invoices').catch(() => null),
      ]);
      const lowCount =
        dashData?.metrics?.lowStockCount ?? dashData?.lowStockItems?.length ?? 0;
      const pendingMallCount = Array.isArray(mallRes?.data?.data)
        ? mallRes.data.data.filter(
            (o) =>
              !o.grn?.dealerPurchaseId &&
              !['DELIVERED', 'SETTLED', 'CANCELLED', 'REFUNDED'].includes(o.status),
          ).length
        : 0;
      const dueInvCount = Array.isArray(invRes?.data?.data)
        ? invRes.data.data.filter((inv) => Number(inv.dueAmount || 0) > 0).length
        : 0;
      setAlertCount(lowCount + pendingMallCount + dueInvCount);
    } catch (requestError) {
      setSummary(null);
      setError(
        requestError?.response?.data?.message ||
          requestError?.message ||
          'Failed to load dashboard metrics.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [roleInfo.isValid, roleInfo.isDistributor]);

  const { refreshNow } = useScreenFocusRefresh(loadSummary, {
    navigation,
    enabled: roleInfo.isValid,
  });

  const user = profile?.user;
  const seller = profile?.seller;
  const ownerName = user?.name ? user.name.split(' ')[0] : 'Partner';
  const businessName =
    seller?.tradeName || seller?.businessName || 'Business Workspace';

  if (!roleInfo.isValid) {
    return (
      <View style={styles.screen} testID="dashboard-invalid-role">
        <DashboardHeader
          ownerName={ownerName}
          businessName={businessName}
          roleBadgeText="UNASSIGNED"
          isDealer={false}
          onPressProfile={() => navigation?.navigate?.('Profile')}
        />
        <View style={styles.invalidRoleBox}>
          <ShieldAlert size={40} color={colors.red} />
          <Text style={styles.invalidRoleTitle}>
            Unsupported Account Role
          </Text>
          <Text style={styles.invalidRoleDesc}>
            Your business workspace role could not be verified as an authorized
            Distributor or Dealer. Please sign in again or contact Nature Tree
            Paints administration.
          </Text>
          <View style={styles.invalidRoleBtn}>
            <PrimaryButton
              title="Sign Out"
              variant="danger"
              onPress={() => signOut?.()}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <NtpAmbientBackground />
      <DashboardHeader
        ownerName={ownerName}
        businessName={businessName}
        roleBadgeText={roleInfo.roleBadgeText}
        isDealer={roleInfo.isDealer}
        onPressProfile={() => navigation.navigate('Profile')}
        onPressAlerts={() => navigation.navigate('Notifications')}
        alertCount={alertCount}
      />

      {loading ? (
        <DashboardLoadingState />
      ) : error || !summary ? (
        <DashboardErrorState
          message={error}
          onRetry={() => {
            setLoading(true);
            refreshNow();
          }}
        />
      ) : roleInfo.isDistributor ? (
        <DistributorDashboardScreen
          summary={summary}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            refreshNow();
          }}
          navigation={navigation}
        />
      ) : (
        <DealerDashboardScreen
          summary={summary}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            refreshNow();
          }}
          navigation={navigation}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  invalidRoleBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  invalidRoleTitle: {
    color: colors.navy,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 14,
    textAlign: 'center',
  },
  invalidRoleDesc: {
    color: colors.muted,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'center',
  },
  invalidRoleBtn: {
    width: '60%',
    marginTop: 20,
  },
});
