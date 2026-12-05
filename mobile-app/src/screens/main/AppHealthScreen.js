import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react-native';
import { apiClient } from '../../services/apiClient';
import AppHeader from '../../components/AppHeader';
import KeyboardAwareContainer from '../../components/KeyboardAwareContainer';
import PrimaryButton from '../../components/PrimaryButton';
import { colors, spacing } from '../../theme';

export default function AppHealthScreen({ navigation }) {
  const [healthData, setHealthData] = useState(null);
  const [latency, setLatency] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  // Problem reporting form
  const [reportModule, setReportModule] = useState('CATALOG');
  const [reportMessage, setReportMessage] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [submittedReportId, setSubmittedReportId] = useState('');

  const fetchHealthAndDiagnostics = useCallback(async () => {
    const startTime = Date.now();
    try {
      const response = await apiClient.get('/system/errors/my-health');
      const roundTrip = Date.now() - startTime;
      setLatency(roundTrip);
      setHealthData(response.data?.data || null);
    } catch (err) {
      console.warn('Failed to retrieve app diagnostics:', err.message);
      setHealthData({
        status: 'OFFLINE_OR_ERROR',
        error: err.message,
        myRecentErrors: [],
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchHealthAndDiagnostics();
  }, [fetchHealthAndDiagnostics]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchHealthAndDiagnostics();
  };

  const handleCopy = (text, id) => {
    setCopiedId(id);
    Alert.alert('Copied', `Error ID copied: ${text}`);
    setTimeout(() => setCopiedId(''), 2500);
  };

  const handleSubmitReport = async () => {
    if (!reportMessage.trim()) {
      Alert.alert('Required', 'Please describe the issue you encountered.');
      return;
    }

    setIsSubmittingReport(true);
    try {
      const res = await apiClient.post('/system/errors', {
        source: 'MOBILE_APP',
        module: reportModule,
        message: reportMessage.trim(),
        severity: 'WARNING',
        deviceInfo: {
          platform: Platform.OS,
          osVersion: String(Platform.Version),
          appVersion: '1.0.0',
        },
      });

      const errorId = res.data?.data?.errorId || 'ERR-REPORTED';
      setSubmittedReportId(errorId);
      setReportMessage('');
      fetchHealthAndDiagnostics();
      Alert.alert(
        'Diagnostic Report Sent',
        `Your feedback has been logged under Reference ID:\n${errorId}\nOur support engineers will review it.`,
      );
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to submit report.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title="App Health & Diagnostics"
        subtitle="Connectivity & error tracking"
        onBack={() => navigation?.goBack?.()}
      />
      <KeyboardAwareContainer
        style={styles.container}
        contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Activity color={colors.blue} size={24} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heading}>App Health & Diagnostics</Text>
            <Text style={styles.subheading}>
              Real-time connectivity, latency, and tenant-isolated error tracking.
            </Text>
          </View>
        </View>

        {/* Connectivity Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.titleRow}>
              <Wifi color={colors.blue} size={18} />
              <Text style={styles.cardTitle}>Backend API Connectivity</Text>
            </View>
            <Pressable
              onPress={handleRefresh}
              disabled={refreshing}
              style={styles.refreshBtn}>
              <RefreshCw
                color={colors.blue}
                size={16}
              />
            </Pressable>
          </View>

          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                healthData?.status === 'HEALTHY'
                  ? styles.statusDotGreen
                  : styles.statusDotRed,
              ]}
            />
            <Text style={styles.statusText}>
              {healthData?.status === 'HEALTHY'
                ? 'System Operational (Online)'
                : 'Connection Degraded / Unavailable'}
            </Text>
          </View>

          <View style={styles.metricsGrid}>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Ping Latency</Text>
              <Text style={styles.metricValue}>
                {latency !== null ? `${latency} ms` : '—'}
              </Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>App Version</Text>
              <Text style={styles.metricValue}>
                {healthData?.version || '1.0.0'}
              </Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Platform</Text>
              <Text style={styles.metricValue}>
                {Platform.OS.toUpperCase()} {Platform.Version}
              </Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={styles.metricLabel}>Database</Text>
              <Text style={styles.metricValue}>
                {healthData?.database || 'CONNECTED'}
              </Text>
            </View>
          </View>
        </View>

        {/* Diagnostic Logs (Tenant Isolated) */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.titleRow}>
              <ShieldCheck color={colors.green} size={18} />
              <Text style={styles.cardTitle}>My Diagnostics & Incident Logs</Text>
            </View>
          </View>
          <Text style={styles.tenantNote}>
            Strictly tenant-isolated: only events and API failures related to your
            business organization are displayed.
          </Text>

          {loading ? (
            <Text style={styles.emptyNote}>Checking diagnostic history...</Text>
          ) : !healthData?.myRecentErrors ||
            healthData.myRecentErrors.length === 0 ? (
            <View style={styles.cleanState}>
              <CheckCircle2 color={colors.green} size={28} />
              <Text style={styles.cleanStateText}>
                No errors recorded. Your workspace is running cleanly!
              </Text>
            </View>
          ) : (
            healthData.myRecentErrors.map((item) => (
              <View key={item.errorId || item._id} style={styles.logItem}>
                <View style={styles.logTop}>
                  <Text style={styles.logId}>{item.errorId}</Text>
                  <Pressable
                    onPress={() => handleCopy(item.errorId, item.errorId)}
                    style={styles.copyBtn}>
                    {copiedId === item.errorId ? (
                      <Check color={colors.green} size={13} />
                    ) : (
                      <Copy color={colors.blue} size={13} />
                    )}
                    <Text style={styles.copyBtnText}>Copy ID</Text>
                  </Pressable>
                </View>
                <Text style={styles.logMessage} numberOfLines={2}>
                  {item.message}
                </Text>
                <View style={styles.logMeta}>
                  <Text style={styles.logModule}>{item.module}</Text>
                  <Text style={styles.logStatus}>
                    {item.resolutionStatus || 'UNRESOLVED'}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* Problem Reporting Form */}
        <View style={styles.card}>
          <View style={styles.titleRow}>
            <AlertTriangle color="#D97706" size={18} />
            <Text style={styles.cardTitle}>Report a Technical Issue</Text>
          </View>
          <Text style={styles.formNote}>
            Describe any unexpected behavior or sync problem. Diagnostic metadata
            will be securely attached.
          </Text>

          {/* Module Selector */}
          <View style={styles.chipsRow}>
            {['CATALOG', 'INVENTORY', 'ORDERS', 'PAYMENTS', 'APP'].map((mod) => (
              <Pressable
                key={mod}
                onPress={() => setReportModule(mod)}
                style={[
                  styles.chip,
                  reportModule === mod && styles.chipActive,
                ]}>
                <Text
                  style={[
                    styles.chipText,
                    reportModule === mod && styles.chipTextActive,
                  ]}>
                  {mod}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            placeholder="Explain what went wrong or paste error details..."
            placeholderTextColor={colors.muted}
            value={reportMessage}
            onChangeText={setReportMessage}
            multiline
            numberOfLines={3}
            style={styles.textInput}
          />

          <PrimaryButton
            title={isSubmittingReport ? 'Submitting...' : 'Send Error Report'}
            onPress={handleSubmitReport}
            disabled={isSubmittingReport}
          />
        </View>
      </KeyboardAwareContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.canvas,
    flex: 1,
  },
  content: {
    padding: spacing.md,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginBottom: spacing.md,
    marginTop: 10,
  },
  headerIcon: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  heading: {
    color: colors.ink,
    fontSize: 20,
    fontWeight: '800',
  },
  subheading: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  cardTitle: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  refreshBtn: {
    padding: 6,
  },
  statusRow: {
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    padding: 10,
  },
  statusDot: {
    borderRadius: 5,
    height: 10,
    width: 10,
  },
  statusDotGreen: {
    backgroundColor: colors.green,
  },
  statusDotRed: {
    backgroundColor: colors.red,
  },
  statusText: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  metricItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    flex: 1,
    minWidth: '45%',
    padding: 10,
  },
  metricLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 2,
  },
  metricValue: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  tenantNote: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 12,
  },
  cleanState: {
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 10,
    padding: 14,
  },
  cleanStateText: {
    color: '#166534',
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyNote: {
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
  },
  logItem: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    padding: 10,
  },
  logTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  logId: {
    color: colors.ink,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 12,
    fontWeight: '700',
  },
  copyBtn: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 6,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  copyBtnText: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '700',
  },
  logMessage: {
    color: colors.ink,
    fontSize: 12,
    marginBottom: 6,
  },
  logMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  logModule: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
  },
  logStatus: {
    color: '#D97706',
    fontSize: 10,
    fontWeight: '700',
  },
  formNote: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 12,
    marginTop: 4,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  chip: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  chipActive: {
    backgroundColor: colors.blue,
  },
  chipText: {
    color: colors.ink,
    fontSize: 11,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.white,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.ink,
    fontSize: 13,
    marginBottom: 12,
    minHeight: 70,
    padding: 10,
    textAlignVertical: 'top',
  },
});
