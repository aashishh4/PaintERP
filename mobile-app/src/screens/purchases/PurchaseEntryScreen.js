import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Modal,
  FlatList,
  RefreshControl,
} from 'react-native';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Building2,
  Package,
  Boxes,
  CheckCircle,
  Truck,
  Search,
  X,
  ReceiptText,
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function PurchaseEntryScreen({ navigation }) {
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [activeTab, setActiveTab] = useState('history');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPurchaseDetail, setSelectedPurchaseDetail] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [supplierInvNo, setSupplierInvNo] = useState('');
  const [lineItems, setLineItems] = useState([]);

  // Item builder
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [packSize, setPackSize] = useState('20L');
  const [quantity, setQuantity] = useState('10');
  const [unitPrice, setUnitPrice] = useState('4000');
  const [paidAmount, setPaidAmount] = useState('0');

  const loadData = useCallback(async () => {
    try {
      const [partiesRes, prodsRes, purchasesRes] = await Promise.all([
        apiClient.get('/parties'),
        apiClient.get('/products'),
        apiClient.get('/purchases')
      ]);

      if (partiesRes.data?.success && Array.isArray(partiesRes.data.data)) {
        const supps = partiesRes.data.data;
        setSuppliers(supps);
        if (supps.length > 0) {
          const defaultSup = supps.find((p) => p.partyType === 'SUPPLIER') || supps[0];
          setSelectedSupplier(defaultSup);
        }
      }

      if (prodsRes.data?.success && Array.isArray(prodsRes.data.data)) {
        setProducts(prodsRes.data.data);
        if (prodsRes.data.data.length > 0) {
          handleSelectProduct(prodsRes.data.data[0]);
        }
      }

      if (purchasesRes.data?.success && Array.isArray(purchasesRes.data.data)) {
        setPurchases(purchasesRes.data.data);
      }
    } catch (err) {
      console.warn('Failed to load purchase prerequisites:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectProduct = (prod) => {
    setSelectedProduct(prod);
    if (prod.packSizes?.length > 0) {
      const ps = prod.packSizes[0];
      setPackSize(ps.size);
      setUnitPrice(String(ps.distributorPrice || Math.round(ps.retailPrice * 0.7) || 3000));
    }
  };

  const handleSelectPackSize = (sizeStr) => {
    setPackSize(sizeStr);
    const found = selectedProduct?.packSizes?.find((ps) => ps.size === sizeStr);
    if (found) {
      setUnitPrice(String(found.distributorPrice || Math.round(found.retailPrice * 0.7) || 3000));
    }
  };

  const addItem = () => {
    if (!selectedProduct) {
      Alert.alert('Required', 'Please select a product');
      return;
    }
    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      Alert.alert('Invalid', 'Enter valid quantity');
      return;
    }
    const price = Number(unitPrice);
    if (!price || price <= 0) {
      Alert.alert('Invalid', 'Enter valid unit price');
      return;
    }

    const taxable = qty * price;
    const gstRate = selectedProduct.gstRate || 18;
    const tax = (taxable * gstRate) / 100;
    const total = taxable + tax;

    setLineItems((prev) => [
      ...prev,
      {
        productId: selectedProduct._id,
        productName: selectedProduct.name,
        packSize,
        quantity: qty,
        unitPrice: price,
        taxableAmount: taxable,
        gstRate,
        totalAmount: total
      }
    ]);
  };

  const removeItem = (idx) => {
    setLineItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const subTotal = lineItems.reduce((sum, item) => sum + (item.taxableAmount || 0), 0);
  const taxTotal = lineItems.reduce((sum, item) => sum + (item.totalAmount - item.taxableAmount || 0), 0);
  const grandTotal = Math.round(subTotal + taxTotal);

  const handleSubmitPurchase = async () => {
    if (!selectedSupplier) {
      Alert.alert('Required', 'Please select a supplier');
      return;
    }
    if (lineItems.length === 0) {
      Alert.alert('Required', 'Please add at least one line item');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        supplierId: selectedSupplier._id,
        supplierInvoiceNumber: supplierInvNo.trim() || `SUP-INV-${Date.now().toString().slice(-4)}`,
        items: lineItems,
        paidAmount: Number(paidAmount) || 0
      };

      const res = await apiClient.post('/purchases', payload);
      if (res.data?.success) {
        Alert.alert(
          'Stock Inward Successful',
          `Purchase #${res.data.data.purchaseNumber} recorded. Inventory batches updated!`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      }
    } catch (err) {
      Alert.alert('Error', err?.response?.data?.message || err?.message || 'Failed to record purchase');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  const filteredPurchases = purchases.filter((p) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const suppName = (p.supplierId?.name || p.supplierName || '').toLowerCase();
    const invNo = (p.supplierInvoiceNumber || p.purchaseNumber || '').toLowerCase();
    return suppName.includes(q) || invNo.includes(q);
  });

  const getPurchaseStatusStyle = (status) => {
    const st = String(status || 'PENDING').toUpperCase();
    if (st === 'PAID') return { bg: colors.emeraldSoft, text: colors.forestGreen };
    if (st === 'PARTIAL') return { bg: colors.amberSoft, text: colors.amber };
    return { bg: colors.redSoft, text: colors.red };
  };

  return (
    <View style={styles.container}>
      <AppHeader
        title="Purchase / Inward Stock"
        subtitle={`${purchases.length} purchase bills`}
        onBack={() => navigation.goBack()}
      />

      {/* Segmented Switcher */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'history' && styles.tabBtnActive]}
          onPress={() => setActiveTab('history')}>
          <Text style={[styles.tabText, activeTab === 'history' && styles.tabTextActive]}>
            Purchase List ({purchases.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'new' && styles.tabBtnActive]}
          onPress={() => setActiveTab('new')}>
          <Text style={[styles.tabText, activeTab === 'new' && styles.tabTextActive]}>
            + New Purchase
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'history' ? (
        <View style={{ flex: 1 }}>
          <View style={styles.searchWrap}>
            <Search size={16} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search supplier or invoice number..."
              placeholderTextColor={colors.muted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
          <FlatList
            data={filteredPurchases}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.content}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  loadData();
                }}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <ReceiptText size={36} color={colors.muted} />
                <Text style={styles.emptyText}>No purchase bills found</Text>
              </View>
            }
            renderItem={({ item }) => {
              const st = String(item.paymentStatus || item.status || 'PENDING').toUpperCase();
              const badgeStyle = getPurchaseStatusStyle(st);
              const suppName = item.supplierId?.name || item.supplierName || 'Supplier';
              const invNo = item.supplierInvoiceNumber || item.purchaseNumber || '-';
              return (
                <TouchableOpacity
                  activeOpacity={0.82}
                  style={styles.card}
                  onPress={() => setSelectedPurchaseDetail(item)}>
                  <View style={styles.purchaseCardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.purchaseInvNo}>{invNo}</Text>
                      <Text style={styles.purchaseSupp}>{suppName}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: badgeStyle.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: badgeStyle.text }]}>
                        {st}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.purchaseCardBottom}>
                    <Text style={styles.purchaseMeta}>
                      {item.purchaseDate
                        ? new Date(item.purchaseDate).toLocaleDateString('en-IN')
                        : '-'}{' '}
                      · {item.items?.length || 0} items
                    </Text>
                    <Text style={styles.purchaseGrand}>
                      ₹{Number(item.grandTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      ) : (
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {/* 1. Supplier Selector */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Truck size={16} color={colors.blue} />
            <Text style={styles.sectionTitle}>Select Supplier</Text>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {suppliers.map((s) => {
              const isSelected = selectedSupplier?._id === s._id;
              return (
                <TouchableOpacity
                  key={s._id}
                  style={[styles.suppChip, isSelected && styles.suppChipSelected]}
                  onPress={() => setSelectedSupplier(s)}>
                  <Text style={[styles.suppChipName, isSelected && styles.suppChipNameSelected]}>
                    {s.name}
                  </Text>
                  <Text style={styles.suppChipSub}>{s.partyType}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={{ marginTop: spacing.sm }}>
            <Text style={styles.fieldLabel}>Supplier Invoice / Bill No:</Text>
            <TextInput
              style={styles.input}
              value={supplierInvNo}
              onChangeText={setSupplierInvNo}
              placeholder="e.g. INV-2026-9482"
            />
          </View>
        </View>

        {/* 2. Add Stock Items */}
        <View style={styles.card}>
          <View style={styles.sectionHeader}>
            <Package size={16} color={colors.blue} />
            <Text style={styles.sectionTitle}>Add Inward Paint Products</Text>
          </View>

          <Text style={styles.fieldLabel}>Product:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {products.map((p) => {
              const isSelected = selectedProduct?._id === p._id;
              return (
                <TouchableOpacity
                  key={p._id}
                  style={[styles.prodChip, isSelected && styles.prodChipSelected]}
                  onPress={() => handleSelectProduct(p)}>
                  <Text style={[styles.prodChipText, isSelected && styles.prodChipTextSelected]}>
                    {p.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {selectedProduct?.packSizes?.length > 0 && (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={styles.fieldLabel}>Pack Size:</Text>
              <View style={styles.rowWrap}>
                {selectedProduct.packSizes.map((ps) => {
                  const isSelected = packSize === ps.size;
                  return (
                    <TouchableOpacity
                      key={ps.size}
                      style={[styles.sizeChip, isSelected && styles.sizeChipSelected]}
                      onPress={() => handleSelectPackSize(ps.size)}>
                      <Text style={[styles.sizeChipText, isSelected && styles.sizeChipTextSelected]}>
                        {ps.size}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          <View style={styles.inputRow}>
            <View style={{ flex: 1, marginRight: 6 }}>
              <Text style={styles.fieldLabel}>Inward Qty:</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={quantity}
                onChangeText={setQuantity}
                placeholder="10"
              />
            </View>

            <View style={{ flex: 1.5 }}>
              <Text style={styles.fieldLabel}>Purchase Cost (₹):</Text>
              <TextInput
                style={styles.input}
                keyboardType="numeric"
                value={unitPrice}
                onChangeText={setUnitPrice}
                placeholder="4000"
              />
            </View>
          </View>

          <TouchableOpacity style={styles.addItemBtn} onPress={addItem}>
            <Plus size={16} color={colors.white} />
            <Text style={styles.addItemBtnText}>Add to Inward Bill</Text>
          </TouchableOpacity>
        </View>

        {/* 3. Items List */}
        {lineItems.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Inward Items ({lineItems.length})</Text>
            {lineItems.map((item, idx) => (
              <View key={idx} style={styles.itemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{item.productName}</Text>
                  <Text style={styles.itemMeta}>
                    Pack: {item.packSize} · Qty: {item.quantity} × ₹{item.unitPrice}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', marginRight: 8 }}>
                  <Text style={styles.itemPrice}>₹{item.totalAmount.toFixed(2)}</Text>
                  <Text style={styles.itemTax}>Tax {item.gstRate}%</Text>
                </View>
                <TouchableOpacity onPress={() => removeItem(idx)}>
                  <Trash2 size={16} color={colors.red} />
                </TouchableOpacity>
              </View>
            ))}

            <View style={styles.divider} />

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalVal}>₹{subTotal.toFixed(2)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>GST Tax</Text>
              <Text style={styles.totalVal}>₹{taxTotal.toFixed(2)}</Text>
            </View>
            <View style={[styles.totalRow, { marginTop: 4 }]}>
              <Text style={styles.grandLabel}>Total Inward Value</Text>
              <Text style={styles.grandVal}>₹{grandTotal.toLocaleString('en-IN')}</Text>
            </View>
          </View>
        )}

        {/* 4. Payment to Supplier */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Amount Paid to Supplier Now (₹):</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={paidAmount}
            onChangeText={setPaidAmount}
            placeholder="0.00"
          />
        </View>

        {/* Submit */}
        <TouchableOpacity
          style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
          onPress={handleSubmitPurchase}
          disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <CheckCircle size={18} color={colors.white} />
              <Text style={styles.submitBtnText}>Record Purchase & Inward Stock</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
      )}

      {/* Purchase Details Modal */}
      <Modal
        visible={Boolean(selectedPurchaseDetail)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPurchaseDetail(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.purchaseInvNo}>
                  {selectedPurchaseDetail?.supplierInvoiceNumber ||
                    selectedPurchaseDetail?.purchaseNumber ||
                    'Purchase Bill'}
                </Text>
                <Text style={styles.purchaseSupp}>
                  {selectedPurchaseDetail?.supplierId?.name ||
                    selectedPurchaseDetail?.supplierName ||
                    'Supplier'}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelectedPurchaseDetail(null)}>
                <X size={22} color={colors.muted} />
              </TouchableOpacity>
            </View>

            {selectedPurchaseDetail ? (
              <ScrollView contentContainerStyle={{ paddingBottom: spacing.md }}>
                <View style={styles.detailSummaryRow}>
                  <Text style={styles.detailLabel}>Status</Text>
                  <Text style={styles.detailValue}>
                    {String(
                      selectedPurchaseDetail.paymentStatus ||
                        selectedPurchaseDetail.status ||
                        'PENDING',
                    ).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.detailSummaryRow}>
                  <Text style={styles.detailLabel}>Invoice Date</Text>
                  <Text style={styles.detailValue}>
                    {selectedPurchaseDetail.purchaseDate
                      ? new Date(selectedPurchaseDetail.purchaseDate).toLocaleDateString('en-IN')
                      : '-'}
                  </Text>
                </View>
                {selectedPurchaseDetail.supplierId?.gstin ? (
                  <View style={styles.detailSummaryRow}>
                    <Text style={styles.detailLabel}>Supplier GSTIN</Text>
                    <Text style={styles.detailValue}>
                      {selectedPurchaseDetail.supplierId.gstin}
                    </Text>
                  </View>
                ) : null}

                <Text style={[styles.sectionTitle, { marginTop: spacing.md, marginLeft: 0 }]}>
                  Purchased Items
                </Text>
                {(selectedPurchaseDetail.items || []).map((it, idx) => (
                  <View key={`${it.productId || idx}-${idx}`} style={styles.detailItemBox}>
                    <Text style={styles.detailItemName}>
                      {it.productName || it.productId?.name || 'Paint Item'} ({it.packSize || '-'})
                    </Text>
                    <Text style={styles.detailItemSub}>
                      Qty: {it.quantity} × ₹{Number(it.unitPrice || 0).toLocaleString('en-IN')} · GST {it.gstRate ?? 18}%
                    </Text>
                  </View>
                ))}

                <View style={styles.gstBox}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Taxable Amount</Text>
                    <Text style={styles.totalVal}>
                      ₹{Number(selectedPurchaseDetail.subtotal || selectedPurchaseDetail.taxableTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>CGST</Text>
                    <Text style={styles.totalVal}>
                      ₹{Number(selectedPurchaseDetail.cgstTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>SGST</Text>
                    <Text style={styles.totalVal}>
                      ₹{Number(selectedPurchaseDetail.sgstTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>IGST</Text>
                    <Text style={styles.totalVal}>
                      ₹{Number(selectedPurchaseDetail.igstTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={[styles.totalRow, { marginTop: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }]}>
                    <Text style={styles.grandLabel}>Grand Total</Text>
                    <Text style={styles.grandVal}>
                      ₹{Number(selectedPurchaseDetail.grandTotal || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Paid / Balance Due</Text>
                    <Text style={styles.totalVal}>
                      ₹{Number(selectedPurchaseDetail.paidAmount || 0).toLocaleString('en-IN')} / ₹{Number(selectedPurchaseDetail.dueAmount || 0).toLocaleString('en-IN')}
                    </Text>
                  </View>
                </View>
              </ScrollView>
            ) : null}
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
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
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
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: spacing.sm
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginLeft: 6
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 4
  },
  chipsScroll: {
    marginVertical: 4
  },
  suppChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8
  },
  suppChipSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.blue
  },
  suppChipName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink
  },
  suppChipNameSelected: {
    color: colors.blue
  },
  suppChipSub: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2
  },
  prodChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6
  },
  prodChipSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  prodChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink
  },
  prodChipTextSelected: {
    color: colors.white
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
  },
  sizeChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6
  },
  sizeChipSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.blue
  },
  sizeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink
  },
  sizeChipTextSelected: {
    color: colors.blue
  },
  inputRow: {
    flexDirection: 'row',
    marginTop: spacing.sm
  },
  input: {
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    color: colors.ink
  },
  addItemBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: spacing.md
  },
  addItemBtnText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: 13,
    marginLeft: 6
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  itemName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  itemMeta: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2
  },
  itemPrice: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  itemTax: {
    fontSize: 10,
    color: colors.muted
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2
  },
  totalLabel: {
    fontSize: 12,
    color: colors.muted
  },
  totalVal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink
  },
  grandLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink
  },
  grandVal: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.blue
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: spacing.xs
  },
  submitBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    padding: 6,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: colors.navy,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colors.muted,
  },
  tabTextActive: {
    color: colors.white,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: colors.ink,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    gap: 8,
  },
  emptyText: {
    color: colors.muted,
    fontSize: 13.5,
    fontWeight: '600',
  },
  purchaseCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  purchaseInvNo: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.navy,
  },
  purchaseSupp: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  purchaseCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  purchaseMeta: {
    fontSize: 11.5,
    color: colors.muted,
    fontWeight: '600',
  },
  purchaseGrand: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.blue,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: spacing.md,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  detailSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  detailLabel: {
    fontSize: 12.5,
    color: colors.muted,
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 12.5,
    color: colors.navy,
    fontWeight: '700',
  },
  detailItemBox: {
    backgroundColor: colors.canvas,
    borderRadius: 8,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detailItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.navy,
  },
  detailItemSub: {
    fontSize: 11.5,
    color: colors.muted,
    marginTop: 2,
  },
  gstBox: {
    marginTop: spacing.md,
    backgroundColor: colors.canvas,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
  }
});
