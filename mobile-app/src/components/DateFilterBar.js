import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Calendar, X } from 'lucide-react-native';
import PrimaryButton from './PrimaryButton';
import {
  DATE_PRESETS,
  computeDateRangeForPreset,
  isValidIsoDate,
} from '../utils/dateFilters';
import { colors, spacing } from '../theme';

export default function DateFilterBar({
  activePreset = 'ALL',
  fromDate = null,
  toDate = null,
  onChangeRange,
  testIDPrefix = 'date-filter',
}) {
  const [modalVisible, setModalVisible] = useState(false);
  const [customFrom, setCustomFrom] = useState(fromDate || '');
  const [customTo, setCustomTo] = useState(toDate || '');
  const [modalError, setModalError] = useState('');

  const handleSelectPreset = (presetKey) => {
    if (presetKey === 'CUSTOM') {
      const defaults = computeDateRangeForPreset('THIS_MONTH');
      setCustomFrom(fromDate || defaults.fromDate);
      setCustomTo(toDate || defaults.toDate);
      setModalError('');
      setModalVisible(true);
      return;
    }
    const range = computeDateRangeForPreset(presetKey);
    onChangeRange?.({
      preset: presetKey,
      fromDate: range.fromDate,
      toDate: range.toDate,
    });
  };

  const handleApplyCustom = () => {
    const cleanFrom = customFrom.trim();
    const cleanTo = customTo.trim();
    if (!isValidIsoDate(cleanFrom) || !isValidIsoDate(cleanTo)) {
      setModalError('Enter valid dates in YYYY-MM-DD format (e.g. 2026-11-01).');
      return;
    }
    if (cleanFrom > cleanTo) {
      setModalError('From Date cannot be after To Date.');
      return;
    }
    setModalError('');
    setModalVisible(false);
    onChangeRange?.({
      preset: 'CUSTOM',
      fromDate: cleanFrom,
      toDate: cleanTo,
    });
  };

  return (
    <View style={styles.wrapper}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}>
        {DATE_PRESETS.map((p) => {
          const isActive = activePreset === p.key;
          return (
            <TouchableOpacity
              key={p.key}
              testID={`${testIDPrefix}-${p.key}`}
              activeOpacity={0.7}
              onPress={() => handleSelectPreset(p.key)}
              style={[styles.pill, isActive && styles.pillActive]}>
              {p.key === 'CUSTOM' ? (
                <Calendar
                  size={12}
                  color={isActive ? colors.white : colors.muted}
                />
              ) : null}
              <Text style={[styles.pillText, isActive && styles.pillTextActive]}>
                {p.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {fromDate && toDate ? (
        <Text style={styles.rangeHint} testID={`${testIDPrefix}-active-range`}>
          Period: {fromDate} to {toDate}
        </Text>
      ) : null}

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setModalVisible(false)}>
        <View style={styles.backdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Custom Date Range</Text>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                style={styles.closeBtn}>
                <X size={18} color={colors.navy} />
              </TouchableOpacity>
            </View>

            <Text style={styles.inputLabel}>From Date (YYYY-MM-DD)</Text>
            <TextInput
              testID={`${testIDPrefix}-custom-from`}
              style={styles.input}
              value={customFrom}
              onChangeText={setCustomFrom}
              placeholder="2026-04-01"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
            />

            <Text style={styles.inputLabel}>To Date (YYYY-MM-DD)</Text>
            <TextInput
              testID={`${testIDPrefix}-custom-to`}
              style={styles.input}
              value={customTo}
              onChangeText={setCustomTo}
              placeholder="2026-11-18"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={10}
            />

            {modalError ? <Text style={styles.errorText}>{modalError}</Text> : null}

            <View style={styles.modalActions}>
              <PrimaryButton
                title="Apply Date Range"
                onPress={handleApplyCustom}
                testID={`${testIDPrefix}-apply-custom`}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingVertical: 6,
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    gap: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  pillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
  },
  pillTextActive: {
    color: colors.white,
  },
  rangeHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.blueDark,
    marginTop: 5,
    marginHorizontal: spacing.md,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.navy,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
    color: colors.ink,
  },
  errorText: {
    color: colors.red,
    fontSize: 12,
    marginTop: 8,
  },
  modalActions: {
    marginTop: 16,
  },
});
