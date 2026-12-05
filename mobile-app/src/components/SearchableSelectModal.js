import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import { useAppInsets } from '../utils/useAppInsets';
import { colors, spacing } from '../theme';

/**
 * Reusable searchable dropdown selector modal for PaintERP mobile forms
 * (e.g. Indian States / Union Territories and dependent City selection).
 */
export default function SearchableSelectModal({
  label,
  value,
  placeholder = 'Select an option',
  disabledPlaceholder = 'Select previous field first',
  modalTitle = 'Select Option',
  searchPlaceholder = 'Search...',
  emptyText = 'No matching options found.',
  options = [],
  onSelect,
  disabled = false,
  loading = false,
  helperText = '',
  error = '',
  testID,
}) {
  const { top, bottom } = useAppInsets();
  const [visible, setVisible] = useState(false);
  const [query, setQuery] = useState('');

  // Normalize options to { label, value, meta }
  const normalizedOptions = useMemo(() => {
    return (options || []).map(item => {
      if (typeof item === 'string') {
        return { label: item, value: item, meta: '' };
      }
      return {
        label: item.label || item.name || String(item.value || ''),
        value: item.value || item.name || item.label || '',
        meta: item.meta || item.type || '',
      };
    });
  }, [options]);

  const filteredOptions = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) {
      return normalizedOptions;
    }
    return normalizedOptions.filter(
      opt =>
        opt.label.toLowerCase().includes(clean) ||
        (opt.meta && opt.meta.toLowerCase().includes(clean)),
    );
  }, [normalizedOptions, query]);

  const openModal = () => {
    if (disabled) {
      return;
    }
    setQuery('');
    setVisible(true);
  };

  const closeModal = () => {
    setVisible(false);
    setQuery('');
  };

  const handleSelectItem = item => {
    if (typeof onSelect === 'function') {
      onSelect(item.value, item);
    }
    closeModal();
  };

  return (
    <View style={styles.fieldGroup}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label || modalTitle}
        accessibilityState={{ disabled }}
        testID={testID}
        onPress={openModal}
        style={({ pressed }) => [
          styles.trigger,
          disabled && styles.triggerDisabled,
          error ? styles.triggerError : null,
          pressed && !disabled ? styles.triggerPressed : null,
        ]}>
        <Text
          numberOfLines={1}
          style={[
            styles.triggerText,
            !value && styles.triggerPlaceholder,
            disabled && styles.triggerDisabledText,
          ]}>
          {value || (disabled ? disabledPlaceholder : placeholder)}
        </Text>
        <ChevronDown
          size={18}
          color={disabled ? colors.mutedLight : colors.muted}
        />
      </Pressable>

      {helperText && !error ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Modal
        visible={visible}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={closeModal}>
        <View style={styles.backdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalWrapper}>
            <View
              style={[
                styles.sheet,
                {
                  marginTop: top + 28,
                  paddingBottom: Math.max(bottom, 14),
                },
              ]}>
              {/* Sheet Header */}
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>{modalTitle}</Text>
                  <Text style={styles.sheetCount}>
                    {filteredOptions.length}{' '}
                    {filteredOptions.length === 1 ? 'option' : 'options'} available
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={closeModal}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Close selector"
                  style={styles.closeBtn}>
                  <X size={20} color={colors.navy} />
                </TouchableOpacity>
              </View>

              {/* Search Bar */}
              <View style={styles.searchBox}>
                <Search size={17} color={colors.muted} />
                <TextInput
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor={colors.muted}
                  autoCorrect={false}
                  autoCapitalize="none"
                  returnKeyType="search"
                  testID={testID ? `${testID}-search` : undefined}
                />
                {query.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setQuery('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <X size={16} color={colors.muted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Options List */}
              {loading ? (
                <View style={styles.stateBox}>
                  <ActivityIndicator size="large" color={colors.blue} />
                  <Text style={styles.stateText}>Loading options...</Text>
                </View>
              ) : filteredOptions.length === 0 ? (
                <View style={styles.stateBox}>
                  <Text style={styles.emptyTitle}>{emptyText}</Text>
                  {query.length > 0 ? (
                    <TouchableOpacity
                      onPress={() => setQuery('')}
                      style={styles.clearSearchBtn}>
                      <Text style={styles.clearSearchText}>Clear search</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <FlatList
                  data={filteredOptions}
                  keyExtractor={item => item.value}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator
                  initialNumToRender={25}
                  maxToRenderPerBatch={30}
                  windowSize={10}
                  contentContainerStyle={styles.listContent}
                  renderItem={({ item }) => {
                    const isSelected =
                      String(value || '').toLowerCase() ===
                      String(item.value).toLowerCase();
                    return (
                      <TouchableOpacity
                        activeOpacity={0.65}
                        onPress={() => handleSelectItem(item)}
                        accessibilityRole="menuitem"
                        accessibilityState={{ selected: isSelected }}
                        style={[
                          styles.optionRow,
                          isSelected && styles.optionRowSelected,
                        ]}>
                        <View style={styles.optionCopy}>
                          <Text
                            style={[
                              styles.optionLabel,
                              isSelected && styles.optionLabelSelected,
                            ]}>
                            {item.label}
                          </Text>
                          {item.meta ? (
                            <Text style={styles.optionMeta}>{item.meta}</Text>
                          ) : null}
                        </View>
                        {isSelected ? (
                          <View style={styles.checkBadge}>
                            <Check size={14} color={colors.white} strokeWidth={2.6} />
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  }}
                />
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldGroup: {
    marginBottom: spacing.md,
  },
  fieldLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 12,
    borderWidth: 1,
    minHeight: 52,
    paddingHorizontal: 14,
    gap: 8,
  },
  triggerPressed: {
    backgroundColor: '#F8FAFC',
    borderColor: colors.blue,
  },
  triggerDisabled: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
  },
  triggerError: {
    borderColor: colors.red,
  },
  triggerText: {
    flex: 1,
    color: colors.ink,
    fontSize: 15,
    fontWeight: '500',
  },
  triggerPlaceholder: {
    color: colors.muted,
    fontWeight: '400',
  },
  triggerDisabledText: {
    color: colors.mutedLight,
  },
  helperText: {
    color: colors.muted,
    fontSize: 11.5,
    marginTop: 5,
  },
  errorText: {
    color: colors.red,
    fontSize: 12,
    marginTop: 5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalWrapper: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    flex: 1,
    maxHeight: '88%',
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: {
    color: colors.navy,
    fontSize: 17,
    fontWeight: '800',
  },
  sheetCount: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginHorizontal: spacing.lg,
    marginVertical: 12,
    paddingHorizontal: 12,
    minHeight: 46,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: colors.ink,
    fontSize: 14.5,
    paddingVertical: 8,
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 24,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 12,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionRowSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: '#BFDBFE',
  },
  optionCopy: {
    flex: 1,
    marginRight: 10,
  },
  optionLabel: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '600',
  },
  optionLabelSelected: {
    color: colors.blueDark,
    fontWeight: '800',
  },
  optionMeta: {
    color: colors.muted,
    fontSize: 11.5,
    marginTop: 2,
  },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  stateText: {
    color: colors.muted,
    fontSize: 13.5,
    marginTop: 12,
  },
  emptyTitle: {
    color: colors.muted,
    fontSize: 14,
    textAlign: 'center',
    fontWeight: '600',
  },
  clearSearchBtn: {
    marginTop: 12,
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  clearSearchText: {
    color: colors.blue,
    fontSize: 13,
    fontWeight: '700',
  },
});
