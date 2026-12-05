import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert
} from 'react-native';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Building2,
  Package,
  Boxes,
  CheckCircle,
  Truck
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function PurchaseEntryScreen({ navigation }) {
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [recentPurchases, setRecentPurchases] = useState([]);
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
        setRecentPurchases(purchasesRes.data.data.slice(0, 5));
      }
    } catch (err) {
      console.warn('Failed to load purchase prerequisites:', err);
    } finally {
      setLoading(false);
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

  return (
    <View style={styles.container}>
      <AppHeader
        title="Purchase / Inward Stock"
        onBack={() => navigation.goBack()}
      />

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
  }
});
