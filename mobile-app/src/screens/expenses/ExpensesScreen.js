import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  ChevronRight,
  Paperclip,
  Plus,
  Receipt,
  Search,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import DateFilterBar from '../../components/DateFilterBar';
import PrimaryButton from '../../components/PrimaryButton';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { formatINR } from '../../components/DashboardShared';
import { formatDateIN } from '../../utils/dateFilters';
import { DEFAULT_EXPENSE_CATEGORIES } from '../../constants/expenseCategories';
import { colors, spacing } from '../../theme';

function getPaymentStatusStyle(expense) {
  if (expense.status === 'REVERSED') {
    return {
      bg: '#F1F5F9',
      fg: colors.muted,
      label: 'REVERSED',
    };
  }
  switch (expense.paymentStatus) {
    case 'PAID':
      return { bg: colors.greenSoft, fg: colors.green, label: 'PAID' };
    case 'PARTIAL':
      return { bg: colors.amberSoft, fg: colors.amber, label: 'PARTIAL' };
    case 'UNPAID':
      return { bg: colors.redSoft, fg: colors.red, label: 'UNPAID' };
    default:
      return { bg: colors.blueSoft, fg: colors.blue, label: expense.paymentStatus || 'POSTED' };
  }
}

export default function ExpensesScreen({ navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canCreate = hasPermission(roleInfo, 'expenses:create');

  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [categories, setCategories] = useState(DEFAULT_EXPENSE_CATEGORIES);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState({
    preset: 'ALL',
    fromDate: null,
    toDate: null,
  });

  const fetchCategories = useCallback(async () => {
    try {
      const res = await apiClient.get('/expenses/categories');
      if (res.data?.success && Array.isArray(res.data.data) && res.data.data.length > 0) {
        setCategories(res.data.data);
      }
    } catch {
      // Fallback to DEFAULT_EXPENSE_CATEGORIES silently
    }
  }, []);

  const fetchExpenses = useCallback(async () => {
    setError('');
    try {
      const params = {};
      if (categoryFilter && categoryFilter !== 'ALL') {
        params.category = categoryFilter;
      }
      if (dateFilter.fromDate) {
        params.fromDate = dateFilter.fromDate;
      }
      if (dateFilter.toDate) {
        params.toDate = dateFilter.toDate;
      }

      const res = await apiClient.get('/expenses', { params });
      if (!res.data?.success || !res.data?.data) {
        throw new Error('Invalid expense response received from server.');
      }
      setExpenses(Array.isArray(res.data.data.expenses) ? res.data.data.expenses : []);
      setSummary(res.data.data.summary || null);
    } catch (err) {
      setExpenses([]);
      setSummary(null);
      setError(
        err?.response?.data?.message ||
          err?.message ||
          'Failed to load expenses. Please try again.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categoryFilter, dateFilter.fromDate, dateFilter.toDate]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const { refreshNow } = useScreenFocusRefresh(fetchExpenses, { navigation });

  useEffect(() => {
    refreshNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryFilter, dateFilter.fromDate, dateFilter.toDate]);

  const handleSelectCategory = (code) => {
    setCategoryFilter(code);
    setLoading(true);
  };

  const handleDateRangeChange = (nextRange) => {
    setDateFilter(nextRange);
    setLoading(true);
  };

  const filteredExpenses = useMemo(() => {
    const clean = search.trim().toLowerCase();
    if (!clean) {
      return expenses;
    }
    return expenses.filter((exp) => {
      return (
        String(exp.title || '').toLowerCase().includes(clean) ||
        String(exp.expenseNumber || '').toLowerCase().includes(clean) ||
        String(exp.categoryLabel || '').toLowerCase().includes(clean) ||
        String(exp.payeeName || '').toLowerCase().includes(clean) ||
        String(exp.referenceNumber || '').toLowerCase().includes(clean)
      );
    });
  }, [expenses, search]);

  const categoryFilterOptions = useMemo(() => {
    return [{ code: 'ALL', label: 'All Categories' }, ...categories];
  }, [categories]);

  const renderExpenseCard = ({ item }) => {
    const statusTone = getPaymentStatusStyle(item);
    const isReversed = item.status === 'REVERSED';
    const payeeDisplay = item.partyId?.name || item.payeeName || '';

    return (
      <TouchableOpacity
        testID={`expense-row-${item._id}`}
        activeOpacity={0.75}
        style={[styles.card, isReversed && styles.cardReversed]}
        onPress={() =>
          navigation.navigate('ExpenseDetail', {
            expenseId: item._id,
            expenseNumber: item.expenseNumber,
          })
        }>
        <View style={styles.cardTop}>
          <View style={styles.cardTitleWrap}>
            <View style={styles.metaRow}>
              <Text style={styles.expenseNumber}>{item.expenseNumber}</Text>
              <View style={styles.categoryChip}>
                <Text style={styles.categoryChipText} numberOfLines={1}>
                  {item.categoryLabel}
                </Text>
              </View>
            </View>
            <Text
              style={[styles.expenseTitle, isReversed && styles.strikeText]}
              numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          <View style={styles.amountCol}>
            <Text style={[styles.amountText, isReversed && styles.strikeText]}>
              {formatINR(item.amount)}
            </Text>
            <View style={[styles.statusBadge, { backgroundColor: statusTone.bg }]}>
              <Text style={[styles.statusBadgeText, { color: statusTone.fg }]}>
                {statusTone.label}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.cardBottom}>
          <View style={styles.bottomLeft}>
            <Text style={styles.subMeta}>
              {formatDateIN(item.expenseDate)} · {item.paymentMode}
              {payeeDisplay ? ` · ${payeeDisplay}` : ''}
            </Text>
            {!isReversed && Number(item.outstandingAmount) > 0 ? (
              <Text style={styles.outstandingHint}>
                Paid {formatINR(item.paidAmount)} · Due {formatINR(item.outstandingAmount)}
              </Text>
            ) : null}
          </View>
          <View style={styles.bottomRight}>
            {item.attachment?.storedName ? (
              <Paperclip size={14} color={colors.muted} style={{ marginRight: 6 }} />
            ) : null}
            <ChevronRight size={16} color={colors.muted} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container} testID="expenses-screen">
      <AppHeader
        title="Expenses"
        subtitle={
          roleInfo.isDistributor
            ? 'Distributor Expense Book'
            : 'Dealer Expense Book'
        }
        onBack={() => navigation.goBack()}
        rightElement={
          canCreate ? (
            <TouchableOpacity
              testID="expenses-add-btn"
              activeOpacity={0.75}
              style={styles.headerAddBtn}
              onPress={() => navigation.navigate('AddExpense')}>
              <Plus size={16} color={colors.white} />
              <Text style={styles.headerAddText}>Add</Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Summary KPI Cards */}
      <View style={styles.summaryRow}>
        <View style={[styles.summaryCard, { borderLeftColor: colors.navy }]}>
          <Text style={styles.summaryLabel}>TOTAL EXPENSES</Text>
          <Text style={styles.summaryValue} testID="expenses-summary-total">
            {formatINR(summary?.totalExpenses || 0)}
          </Text>
          <Text style={styles.summaryHint}>
            {summary?.count || 0} posted
          </Text>
        </View>
        <View style={[styles.summaryCard, { borderLeftColor: colors.blue }]}>
          <Text style={styles.summaryLabel}>TODAY</Text>
          <Text style={styles.summaryValue} testID="expenses-summary-today">
            {formatINR(summary?.todayExpenses || 0)}
          </Text>
          <Text style={styles.summaryHint}>IST today</Text>
        </View>
        <View style={[styles.summaryCard, { borderLeftColor: colors.forestGreen }]}>
          <Text style={styles.summaryLabel}>THIS MONTH</Text>
          <Text style={styles.summaryValue} testID="expenses-summary-month">
            {formatINR(summary?.monthlyExpenses || 0)}
          </Text>
          <Text style={styles.summaryHint}>Current month</Text>
        </View>
      </View>

      {summary && Number(summary.totalOutstanding) > 0 ? (
        <View style={styles.outstandingStrip}>
          <Text style={styles.outstandingStripText}>
            Outstanding Payables: {formatINR(summary.totalOutstanding)} (Paid:{' '}
            {formatINR(summary.totalPaid)})
          </Text>
        </View>
      ) : null}

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <Search size={16} color={colors.muted} />
        <TextInput
          testID="expenses-search-input"
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search title, category, expense #, payee..."
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>

      {/* Category Filter Pills */}
      <View style={styles.categoryBarWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}>
          {categoryFilterOptions.map((cat) => {
            const active = categoryFilter === cat.code;
            return (
              <TouchableOpacity
                key={cat.code}
                testID={`expenses-category-pill-${cat.code}`}
                activeOpacity={0.75}
                style={[styles.catPill, active && styles.catPillActive]}
                onPress={() => handleSelectCategory(cat.code)}>
                <Text style={[styles.catPillText, active && styles.catPillTextActive]}>
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* IST Date Filter Bar */}
      <DateFilterBar
        activePreset={dateFilter.preset}
        fromDate={dateFilter.fromDate}
        toDate={dateFilter.toDate}
        onChangeRange={handleDateRangeChange}
        testIDPrefix="expenses-date-filter"
      />

      {/* Body States */}
      {loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.forestGreen} />
          <Text style={styles.loadingText}>Loading expenses...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox} testID="expenses-error-state">
          <AlertCircle size={36} color={colors.red} />
          <Text style={styles.errorTitle}>Unable to Load Expenses</Text>
          <Text style={styles.errorText}>{error}</Text>
          <View style={{ width: '65%', marginTop: 14 }}>
            <PrimaryButton
              title="Retry"
              onPress={() => {
                setLoading(true);
                fetchExpenses();
              }}
              testID="expenses-retry-btn"
            />
          </View>
        </View>
      ) : filteredExpenses.length === 0 ? (
        <View style={styles.centerBox} testID="expenses-empty-state">
          <View style={styles.emptyIconBox}>
            <Receipt size={32} color={colors.forestGreen} />
          </View>
          <Text style={styles.emptyTitle}>No Expenses Found</Text>
          <Text style={styles.emptySub}>
            {search || categoryFilter !== 'ALL' || dateFilter.fromDate
              ? 'Try clearing your search, category, or date range filters.'
              : 'Record business expenses like rent, delivery, salary, or electricity to track real-time P&L.'}
          </Text>
          {canCreate && !search && categoryFilter === 'ALL' && !dateFilter.fromDate ? (
            <View style={{ width: '70%', marginTop: 16 }}>
              <PrimaryButton
                title="Add First Expense"
                onPress={() => navigation.navigate('AddExpense')}
                testID="expenses-empty-add-btn"
              />
            </View>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={filteredExpenses}
          keyExtractor={(item) => String(item._id)}
          renderItem={renderExpenseCard}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchExpenses();
              }}
              colors={[colors.forestGreen]}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.forestGreen,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  headerAddText: {
    color: colors.white,
    fontSize: 12.5,
    fontWeight: '800',
  },
  summaryRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: 8,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3.5,
  },
  summaryLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.muted,
    letterSpacing: 0.4,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 4,
  },
  summaryHint: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2,
  },
  outstandingStrip: {
    marginHorizontal: spacing.md,
    marginTop: 8,
    backgroundColor: colors.amberSoft,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  outstandingStripText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.amber,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.ink,
    paddingVertical: 6,
  },
  categoryBarWrap: {
    marginTop: 8,
  },
  categoryScroll: {
    paddingHorizontal: spacing.md,
    gap: 6,
  },
  catPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catPillActive: {
    backgroundColor: colors.forestGreen,
    borderColor: colors.forestGreen,
  },
  catPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
  },
  catPillTextActive: {
    color: colors.white,
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: 40,
    gap: 10,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardReversed: {
    opacity: 0.72,
    backgroundColor: '#F8FAFC',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  cardTitleWrap: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  expenseNumber: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.blueDark,
  },
  categoryChip: {
    backgroundColor: colors.emeraldSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    maxWidth: 165,
  },
  categoryChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.forestGreen,
  },
  expenseTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.navy,
  },
  strikeText: {
    textDecorationLine: 'line-through',
    color: colors.muted,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  amountText: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.navy,
  },
  statusBadge: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  bottomLeft: {
    flex: 1,
  },
  subMeta: {
    fontSize: 11.5,
    color: colors.muted,
  },
  outstandingHint: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.amber,
    marginTop: 2,
  },
  bottomRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13.5,
    color: colors.muted,
    fontWeight: '600',
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginTop: 10,
  },
  errorText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: colors.emeraldSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
  },
  emptySub: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
});
