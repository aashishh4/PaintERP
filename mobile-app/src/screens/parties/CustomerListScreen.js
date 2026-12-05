import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  ScrollView,
  Alert
} from 'react-native';
import {
  Users,
  Search,
  Plus,
  Phone,
  Building,
  ChevronRight,
  X,
  CreditCard
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { useAppInsets } from '../../utils/useAppInsets';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

export default function CustomerListScreen({ route, navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canCreateParty = hasPermission(roleInfo, 'party:manage');

  const routeMode = route?.params?.mode || 'ALL';
  const initialFilter = route?.params?.initialFilter || 'ALL';
  const headerTitle =
    route?.params?.title ||
    (initialFilter === 'SUPPLIER'
      ? 'Suppliers'
      : routeMode === 'CUSTOMERS'
        ? 'Customers'
        : 'Customers & Parties');

  const { top } = useAppInsets();
  const [parties, setParties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState(initialFilter);

  // Add Party Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [partyType, setPartyType] = useState(
    initialFilter === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER',
  );
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [creditLimit, setCreditLimit] = useState('50000');
  const [city, setCity] = useState('');

  useEffect(() => {
    setCategoryFilter(initialFilter);
    setPartyType(initialFilter === 'SUPPLIER' ? 'SUPPLIER' : 'CUSTOMER');
  }, [initialFilter]);

  const fetchParties = useCallback(async () => {
    try {
      const res = await apiClient.get('/parties');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setParties(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load parties:', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useScreenFocusRefresh(fetchParties, { navigation });

  const onRefresh = () => {
    setRefreshing(true);
    fetchParties();
  };

  const categories =
    initialFilter === 'SUPPLIER'
      ? ['SUPPLIER']
      : routeMode === 'CUSTOMERS'
        ? ['ALL', 'CUSTOMER', 'RETAILER', 'PAINT_SHOP', 'CONTRACTOR', 'PAINTER']
        : [
            'ALL',
            ...(roleInfo.isDistributor ? ['DEALER'] : []),
            'RETAILER',
            'PAINT_SHOP',
            'CONTRACTOR',
            'PAINTER',
            'CUSTOMER',
            'SUPPLIER',
          ];

  const filteredParties = parties.filter((p) => {
    const matchesSearch =
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      p.tradeName?.toLowerCase().includes(search.toLowerCase()) ||
      p.phone?.includes(search) ||
      p.gstin?.toLowerCase().includes(search.toLowerCase());

    if (routeMode === 'CUSTOMERS' && p.partyType === 'SUPPLIER') {
      return false;
    }

    const matchesCategory =
      categoryFilter === 'ALL' || p.partyType === categoryFilter;

    return matchesSearch && matchesCategory;
  });

  const handleCreateParty = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Please enter legal customer/business name');
      return;
    }
    if (!phone.trim()) {
      Alert.alert('Required', 'Please enter phone number');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        tradeName: tradeName.trim() || name.trim(),
        partyType,
        phone: phone.trim(),
        gstin: gstin.trim().toUpperCase(),
        creditLimit: Number(creditLimit) || 0,
        address: {
          city: city.trim() || 'Bhopal'
        }
      };

      const res = await apiClient.post('/parties', payload);
      if (res.data?.success) {
        Alert.alert('Success', `Party ${res.data.data.name} added successfully`);
        setModalVisible(false);
        // Reset form
        setName('');
        setTradeName('');
        setPhone('');
        setGstin('');
        fetchParties();
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to create party');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPartyItem = ({ item }) => {
    const hasDue = item.outstandingBalance > 0;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.7}
        onPress={() => navigation.navigate('CustomerDetail', { partyId: item._id })}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.partyName}>{item.name}</Text>
            {item.tradeName && item.tradeName !== item.name && (
              <Text style={styles.tradeName}>{item.tradeName}</Text>
            )}
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{item.partyType}</Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.infoRow}>
            <Phone size={13} color={colors.muted} />
            <Text style={styles.infoText}>{item.phone || 'No phone'}</Text>
            {item.gstin ? (
              <Text style={styles.gstinText}> · GSTIN: {item.gstin}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.balanceLabel}>Outstanding Balance</Text>
            <Text
              style={[
                styles.balanceValue,
                { color: hasDue ? colors.red : colors.green }
              ]}>
              {hasDue
                ? `Due: ₹${Number(item.outstandingBalance).toLocaleString('en-IN')}`
                : 'Settled (₹0)'}
            </Text>
          </View>

          <ChevronRight size={18} color={colors.muted} />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title={headerTitle}
        subtitle={`${filteredParties.length} contacts shown`}
        onBack={() => navigation.goBack()}
        rightElement={
          canCreateParty ? (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => setModalVisible(true)}>
              <Plus size={16} color={colors.white} />
              <Text style={styles.addBtnText}>
                {initialFilter === 'SUPPLIER' ? 'Add Supplier' : 'Add Party'}
              </Text>
            </TouchableOpacity>
          ) : null
        }
      />

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <Search size={16} color={colors.muted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, phone, trade name..."
          placeholderTextColor={colors.muted}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Category Pills */}
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat}
              style={[
                styles.filterPill,
                categoryFilter === cat && styles.filterPillActive
              ]}
              onPress={() => setCategoryFilter(cat)}>
              <Text
                style={[
                  styles.filterPillText,
                  categoryFilter === cat && styles.filterPillTextActive
                ]}>
                {cat.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Party List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.blue} />
        </View>
      ) : (
        <FlatList
          data={filteredParties}
          keyExtractor={(item) => item._id}
          renderItem={renderPartyItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Users size={44} color={colors.border} />
              <Text style={styles.emptyTitle}>No Parties Found</Text>
              <Text style={styles.emptySubtitle}>
                Add customers, dealers, painters, or contractors to record invoices.
              </Text>
            </View>
          }
        />
      )}

      {/* Add Party Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Party</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={20} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: spacing.md }}>
              <Text style={styles.fieldLabel}>Business / Customer Legal Name *:</Text>
              <TextInput
                style={styles.modalInput}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Modern Decor & Paints"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Trade / Shop Name:</Text>
              <TextInput
                style={styles.modalInput}
                value={tradeName}
                onChangeText={setTradeName}
                placeholder="e.g. Modern Paints"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Category / Type:</Text>
              <View style={styles.rowWrap}>
                {['CUSTOMER', 'DEALER', 'RETAILER', 'PAINT_SHOP', 'CONTRACTOR', 'PAINTER', 'SUPPLIER'].map(
                  (type) => (
                    <TouchableOpacity
                      key={type}
                      style={[
                        styles.typeChip,
                        partyType === type && styles.typeChipActive
                      ]}
                      onPress={() => setPartyType(type)}>
                      <Text
                        style={[
                          styles.typeChipText,
                          partyType === type && styles.typeChipTextActive
                        ]}>
                        {type.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Mobile Phone *:</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 9876543210"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>GSTIN (Optional):</Text>
              <TextInput
                style={styles.modalInput}
                autoCapitalize="characters"
                value={gstin}
                onChangeText={setGstin}
                placeholder="23AAAAA0000A1Z5"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>City / Town:</Text>
              <TextInput
                style={styles.modalInput}
                value={city}
                onChangeText={setCity}
                placeholder="Bhopal"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Credit Limit (₹):</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={creditLimit}
                onChangeText={setCreditLimit}
                placeholder="50000"
              />

              <TouchableOpacity
                style={[styles.saveBtn, submitting && { opacity: 0.7 }]}
                onPress={handleCreateParty}
                disabled={submitting}>
                {submitting ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.saveBtnText}>Save Party Account</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink
  },
  headerSubtitle: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blue,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8
  },
  addBtnText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: 13,
    marginLeft: 6
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border
  },
  searchIcon: {
    marginRight: 6
  },
  searchInput: {
    flex: 1,
    height: 40,
    fontSize: 13,
    color: colors.ink
  },
  filterScroll: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  filterPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 20,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.xs
  },
  filterPillActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted
  },
  filterPillTextActive: {
    color: colors.white
  },
  listContent: {
    paddingHorizontal: spacing.md,
    paddingBottom: 110
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  partyName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink
  },
  tradeName: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 1
  },
  badge: {
    backgroundColor: colors.blueSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.blue
  },
  cardBody: {
    marginVertical: spacing.xs
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  infoText: {
    fontSize: 12,
    color: colors.muted,
    marginLeft: 4
  },
  gstinText: {
    fontSize: 12,
    color: colors.muted
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border
  },
  balanceLabel: {
    fontSize: 10,
    color: colors.muted
  },
  balanceValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl * 2
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
    marginTop: spacing.sm
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
    textAlign: 'center'
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end'
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: spacing.md,
    maxHeight: '85%'
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 4
  },
  modalInput: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    color: colors.ink
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  typeChip: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 6
  },
  typeChipActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  typeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink
  },
  typeChipTextActive: {
    color: colors.white
  },
  saveBtn: {
    backgroundColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: spacing.md
  },
  saveBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700'
  }
});
