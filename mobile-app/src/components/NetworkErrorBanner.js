import React, { useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { AlertTriangle, RefreshCw, Settings, Wifi } from 'lucide-react-native';
import { getConfiguredLanIp, updateLanIp } from '../config/api';
import { colors, spacing } from '../theme';

export default function NetworkErrorBanner({
  message,
  onRetry,
  retrying = false,
  title = 'Connection Error',
}) {
  const [modalVisible, setModalVisible] = useState(false);
  const [ipInput, setIpInput] = useState(getConfiguredLanIp());

  const handleSaveIp = async () => {
    const clean = ipInput.trim();
    if (!clean) {
      Alert.alert('Invalid IP', 'Please enter a valid IPv4 address (e.g. 192.168.1.33)');
      return;
    }
    await updateLanIp(clean);
    setModalVisible(false);
    if (onRetry) onRetry();
  };

  return (
    <View style={styles.banner}>
      <View style={styles.headerRow}>
        <View style={styles.iconBox}>
          <AlertTriangle color={colors.red} size={18} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
        </View>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={styles.retryButton}
          activeOpacity={0.7}
          disabled={retrying}
          onPress={onRetry}>
          <RefreshCw color={colors.white} size={14} />
          <Text style={styles.retryText}>
            {retrying ? 'Connecting...' : 'Retry Connection'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.configButton}
          activeOpacity={0.7}
          onPress={() => {
            setIpInput(getConfiguredLanIp());
            setModalVisible(true);
          }}>
          <Wifi color={colors.navy} size={14} />
          <Text style={styles.configText}>Change PC IP</Text>
        </TouchableOpacity>
      </View>

      {/* Modal to configure LAN IP */}
      <Modal visible={modalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Configure Development PC IP</Text>
            <Text style={styles.modalSub}>
              Enter your host computer's local Wi-Fi IPv4 address (e.g. 192.168.1.33)
            </Text>

            <TextInput
              style={styles.input}
              value={ipInput}
              onChangeText={setIpInput}
              placeholder="192.168.1.x"
              keyboardType="numeric"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.tipBox}>
              <Text style={styles.tipTitle}>💡 Quick Troubleshooting:</Text>
              <Text style={styles.tipText}>
                • USB Cable: Run "adb reverse tcp:5000 tcp:5000" in PC terminal.
              </Text>
              <Text style={styles.tipText}>
                • Wi-Fi: Ensure phone and PC are on the same Wi-Fi and Windows Firewall permits port 5000.
              </Text>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveBtn} onPress={handleSaveIp}>
                <Text style={styles.saveText}>Save & Reconnect</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderRadius: 14,
    borderWidth: 1,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    padding: spacing.md,
  },
  headerRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 10,
  },
  iconBox: {
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginTop: 2,
    width: 36,
  },
  title: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '800',
  },
  message: {
    color: colors.ink,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  retryButton: {
    alignItems: 'center',
    backgroundColor: colors.red,
    borderRadius: 8,
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingVertical: 8,
  },
  retryText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  configButton: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  configText: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '700',
  },
  modalOverlay: {
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    elevation: 8,
    maxWidth: 400,
    padding: spacing.lg,
    width: '100%',
  },
  modalTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '800',
  },
  modalSub: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 14,
    marginTop: 4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.navy,
    fontSize: 15,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tipBox: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 12,
    padding: 10,
  },
  tipTitle: {
    color: colors.blue,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 4,
  },
  tipText: {
    color: colors.ink,
    fontSize: 11,
    lineHeight: 16,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
    marginTop: 16,
  },
  cancelBtn: {
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  cancelText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: colors.blue,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  saveText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
