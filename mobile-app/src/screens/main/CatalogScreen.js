import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Modal,
  Alert
} from 'react-native';
import { PackageSearch, Search, Layers, Tag, Plus, X, Check } from 'lucide-react-native';
import { useAuth } from '../../auth/AuthContext';
import { apiClient } from '../../services/apiClient';
import { useAppInsets } from '../../utils/useAppInsets';
import { hasPermission, resolveWorkspaceRole } from '../../utils/roleUtils';
import { useScreenFocusRefresh } from '../../utils/useScreenFocusRefresh';
import { colors, spacing } from '../../theme';

export default function CatalogScreen({ navigation }) {
  const { profile } = useAuth();
  const roleInfo = resolveWorkspaceRole(profile);
  const canAddProduct = hasPermission(roleInfo, 'products:create');

  const { top } = useAppInsets();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Add Product Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('Nature Tree Paints');
  const [category, setCategory] = useState('INTERIOR_EMULSION');
  const [finish, setFinish] = useState('MATT');
  const [retailPrice, setRetailPrice] = useState('3500');

  const categories = [
    'ALL',
    'INTERIOR_EMULSION',
    'EXTERIOR_EMULSION',
    'PRIMER',
    'WALL_PUTTY',
    'ENAMEL',
    'WATERPROOFING'
  ];

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await apiClient.get('/products');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setProducts(res.data.data);
      }
    } catch (err) {
      console.warn('Failed to load products:', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const { refreshNow } = useScreenFocusRefresh(fetchCatalog, { navigation });

  const onRefresh = () => {
    setRefreshing(true);
    refreshNow();
  };

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.name?.toLowerCase().includes(search.toLowerCase()) ||
      p.brand?.toLowerCase().includes(search.toLowerCase()) ||
      p.shades?.some((s) => s.name?.toLowerCase().includes(search.toLowerCase()));

    const matchesCategory =
      selectedCategory === 'ALL' || p.category === selectedCategory;

    return matchesSearch && matchesCategory;
  });

  const handleCreateProduct = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Please enter product name');
      return;
    }
    const price = Number(retailPrice);
    if (!price || price <= 0) {
      Alert.alert('Required', 'Please enter valid retail price');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        brand: brand.trim() || 'PaintERP Brand',
        category,
        finish,
        hsnCode: '3209',
        gstRate: 18,
        packSizes: [
          { size: '20L', unit: 'L', mrp: price * 1.1, retailPrice: price },
          { size: '4L', unit: 'L', mrp: Math.round(price * 0.25 * 1.1), retailPrice: Math.round(price * 0.25) }
        ],
        shades: [{ code: 'SH-01', name: 'Brilliant White', hex: '#ffffff' }]
      };

      const res = await apiClient.post('/products', payload);
      if (res.data?.success) {
        Alert.alert('Success', `Product ${res.data.data.name} added to catalog`);
        setModalVisible(false);
        setName('');
        fetchCatalog();
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to create product');
    } finally {
      setSubmitting(false);
    }
  };

  const renderProductItem = ({ item }) => {
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandName}>{item.brand || 'PaintERP'}</Text>
            <Text style={styles.productName}>{item.name}</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{item.category?.replace('_', ' ') || 'PAINT'}</Text>
          </View>
        </View>

        {/* Pack Sizes Grid */}
        {item.packSizes?.length > 0 && (
          <View style={styles.packSizesContainer}>
            <Text style={styles.packSizesHeader}>Available Sizes & Prices:</Text>
            <View style={styles.packRowWrap}>
              {item.packSizes.map((ps) => (
                <View key={ps.size} style={styles.packBadge}>
                  <Text style={styles.packBadgeText}>
                    {ps.size}: <Text style={{ fontWeight: '800' }}>₹{ps.retailPrice || ps.mrp}</Text>
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Shades Chips */}
        {item.shades?.length > 0 && (
          <View style={styles.shadesContainer}>
            <Text style={styles.shadesHeader}>Shades Catalogue:</Text>
            <View style={styles.shadesRowWrap}>
              {item.shades.map((sh) => (
                <View key={sh.code} style={styles.shadeChip}>
                  <View style={[styles.shadeDot, { backgroundColor: sh.hex || '#ffffff' }]} />
                  <Text style={styles.shadeName}>{sh.name}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={styles.cardFooter}>
          <Text style={styles.gstInfo}>
            HSN: {item.hsnCode || '3209'} · GST: {item.gstRate || 18}%
          </Text>
          <Text style={styles.finishInfo}>Finish: {item.finish || 'Standard'}</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header with Safe Area Inset */}
      <View style={[styles.header, { paddingTop: top + 6 }]}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.title}>Products & Shades</Text>
            <Text style={styles.subTitle}>{products.length} catalog items</Text>
          </View>
          {canAddProduct ? (
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => setModalVisible(true)}>
              <Plus size={16} color={colors.white} />
              <Text style={styles.addBtnText}>Add Product</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.searchBar}>
          <Search size={16} color={colors.muted} />
          <TextInput
            placeholder="Search paint, brand, shade..."
            placeholderTextColor={colors.muted}
            value={search}
            onChangeText={setSearch}
            style={styles.searchInput}
          />
        </View>

        {/* Category Filter Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
          {categories.map((item) => {
            const isSelected = selectedCategory === item;
            return (
              <TouchableOpacity
                key={item}
                onPress={() => setSelectedCategory(item)}
                style={[
                  styles.categoryPill,
                  isSelected && styles.categoryPillSelected
                ]}>
                <Text
                  style={[
                    styles.categoryPillText,
                    isSelected && styles.categoryPillTextSelected
                  ]}>
                  {item.replace('_', ' ')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Body List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={styles.loadingText}>Loading paint catalog...</Text>
        </View>
      ) : filteredProducts.length === 0 ? (
        <View style={styles.centerContainer}>
          <PackageSearch size={42} color={colors.muted} />
          <Text style={styles.emptyText}>No matching products found</Text>
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item._id}
          renderItem={renderProductItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
            />
          }
        />
      )}

      {/* Add Product Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Product to Catalog</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={20} color={colors.muted} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: spacing.md }}>
              <Text style={styles.fieldLabel}>Product Name *:</Text>
              <TextInput
                style={styles.modalInput}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Royal Satin Enamel"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Brand:</Text>
              <TextInput
                style={styles.modalInput}
                value={brand}
                onChangeText={setBrand}
                placeholder="PaintERP Brand"
              />

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Paint Category:</Text>
              <View style={styles.wrapRow}>
                {['INTERIOR_EMULSION', 'EXTERIOR_EMULSION', 'PRIMER', 'WALL_PUTTY', 'ENAMEL', 'WATERPROOFING'].map(
                  (c) => (
                    <TouchableOpacity
                      key={c}
                      style={[
                        styles.catChoice,
                        category === c && styles.catChoiceActive
                      ]}
                      onPress={() => setCategory(c)}>
                      <Text
                        style={[
                          styles.catChoiceText,
                          category === c && styles.catChoiceTextActive
                        ]}>
                        {c.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Finish Type:</Text>
              <View style={styles.wrapRow}>
                {['MATT', 'GLOSS', 'SEMI_GLOSS', 'SATIN'].map((f) => (
                  <TouchableOpacity
                    key={f}
                    style={[styles.catChoice, finish === f && styles.catChoiceActive]}
                    onPress={() => setFinish(f)}>
                    <Text
                      style={[
                        styles.catChoiceText,
                        finish === f && styles.catChoiceTextActive
                      ]}>
                      {f}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Standard Pack 20L Price (₹):</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={retailPrice}
                onChangeText={setRetailPrice}
                placeholder="3500"
              />

              <TouchableOpacity
                style={[styles.saveBtn, submitting && { opacity: 0.7 }]}
                onPress={handleCreateProduct}
                disabled={submitting}>
                {submitting ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.saveBtnText}>Save Paint Product</Text>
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
  header: {
    backgroundColor: colors.white,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink
  },
  subTitle: {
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.sm,
    height: 40,
    marginTop: spacing.sm
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: colors.ink,
    marginLeft: 8
  },
  categoryScroll: {
    marginVertical: spacing.sm
  },
  categoryPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: colors.canvas,
    marginRight: 6,
    borderWidth: 1,
    borderColor: colors.border
  },
  categoryPillSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted
  },
  categoryPillTextSelected: {
    color: colors.white
  },
  listContent: {
    padding: spacing.md,
    paddingBottom: 110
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
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  brandName: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted
  },
  productName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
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
  packSizesContainer: {
    marginTop: spacing.sm
  },
  packSizesHeader: {
    fontSize: 11,
    color: colors.muted,
    marginBottom: 4
  },
  packRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  packBadge: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 6,
    marginBottom: 4
  },
  packBadgeText: {
    fontSize: 11,
    color: colors.ink
  },
  shadesContainer: {
    marginTop: spacing.xs
  },
  shadesHeader: {
    fontSize: 11,
    color: colors.muted,
    marginBottom: 4
  },
  shadesRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  shadeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    marginRight: 6,
    marginBottom: 4
  },
  shadeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#cbd5e1'
  },
  shadeName: {
    fontSize: 10,
    color: colors.ink,
    marginLeft: 4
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
  gstInfo: {
    fontSize: 11,
    color: colors.muted
  },
  finishInfo: {
    fontSize: 11,
    color: colors.muted
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl
  },
  loadingText: {
    marginTop: spacing.sm,
    color: colors.muted,
    fontSize: 13
  },
  emptyText: {
    marginTop: spacing.sm,
    color: colors.muted,
    fontSize: 14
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
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  catChoice: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    marginRight: 6,
    marginBottom: 6
  },
  catChoiceActive: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  catChoiceText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink
  },
  catChoiceTextActive: {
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
