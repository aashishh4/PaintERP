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
  User,
  Package,
  Layers,
  IndianRupee,
  CheckCircle,
  Percent
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { colors, spacing } from '../../theme';

export default function CreateInvoiceScreen({ navigation }) {
  const [parties, setParties] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [selectedParty, setSelectedParty] = useState(null);
  const [lineItems, setLineItems] = useState([]);

  // Active Item Builder State
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedPackSize, setSelectedPackSize] = useState(null);
  const [selectedShade, setSelectedShade] = useState(null);
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [discountPercent, setDiscountPercent] = useState('0');

  // Payment State
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');

  // Fetch Parties and Products
  useEffect(() => {
    async function loadData() {
      try {
        const [partiesRes, productsRes] = await Promise.all([
          apiClient.get('/parties'),
          apiClient.get('/products')
        ]);

        if (partiesRes.data?.success && Array.isArray(partiesRes.data.data)) {
          setParties(partiesRes.data.data);
          if (partiesRes.data.data.length > 0) {
            setSelectedParty(partiesRes.data.data[0]);
          }
        }

        if (productsRes.data?.success && Array.isArray(productsRes.data.data)) {
          setProducts(productsRes.data.data);
          if (productsRes.data.data.length > 0) {
            handleSelectProduct(productsRes.data.data[0]);
          }
        }
      } catch (err) {
        Alert.alert('Loading Error', err?.message || 'Failed to load parties or products');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleSelectProduct = (prod) => {
    setSelectedProduct(prod);
    if (prod.packSizes && prod.packSizes.length > 0) {
      const defaultPack = prod.packSizes[0];
      setSelectedPackSize(defaultPack.size);
      setUnitPrice(String(defaultPack.retailPrice || defaultPack.mrp || 0));
    } else {
      setSelectedPackSize('1L');
      setUnitPrice('500');
    }

    if (prod.shades && prod.shades.length > 0) {
      setSelectedShade(prod.shades[0]);
    } else {
      setSelectedShade(null);
    }
  };

  const handleSelectPackSize = (sizeStr) => {
    setSelectedPackSize(sizeStr);
    const found = selectedProduct?.packSizes?.find((ps) => ps.size === sizeStr);
    if (found) {
      setUnitPrice(String(found.retailPrice || found.mrp || 0));
    }
  };

  const addItemToInvoice = () => {
    if (!selectedProduct) {
      Alert.alert('Required', 'Please select a product');
      return;
    }
    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      Alert.alert('Invalid Quantity', 'Please enter a valid quantity greater than 0');
      return;
    }
    const price = Number(unitPrice);
    if (price <= 0) {
      Alert.alert('Invalid Price', 'Please enter a valid unit price');
      return;
    }

    const disc = Number(discountPercent) || 0;
    const gross = qty * price;
    const discAmount = (gross * disc) / 100;
    const taxable = gross - discAmount;
    const gstRate = selectedProduct.gstRate || 18;
    const taxAmount = (taxable * gstRate) / 100;
    const total = taxable + taxAmount;

    const newItem = {
      productId: selectedProduct._id,
      productName: selectedProduct.name,
      packSize: selectedPackSize || '20L',
      shadeCode: selectedShade?.code || '',
      shadeName: selectedShade?.name || '',
      quantity: qty,
      unitPrice: price,
      discountPercent: disc,
      taxableAmount: Number(taxable.toFixed(2)),
      gstRate,
      totalAmount: Number(total.toFixed(2))
    };

    setLineItems((prev) => [...prev, newItem]);
    // Reset quantity
    setQuantity('1');
    setDiscountPercent('0');
  };

  const removeItem = (index) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Totals Calculation
  const totalTaxable = lineItems.reduce((sum, item) => sum + (item.taxableAmount || 0), 0);
  const totalTax = lineItems.reduce((sum, item) => sum + (item.totalAmount - item.taxableAmount || 0), 0);
  const rawGrandTotal = totalTaxable + totalTax;
  const grandTotal = Math.round(rawGrandTotal);
  const roundOff = Number((grandTotal - rawGrandTotal).toFixed(2));

  // Sync paid amount when grand total changes if mode is cash/upi
  useEffect(() => {
    if (paymentMode === 'CASH' || paymentMode === 'UPI') {
      setPaidAmount(String(grandTotal));
    } else if (paymentMode === 'CREDIT') {
      setPaidAmount('0');
    }
  }, [grandTotal, paymentMode]);

  const dueAmount = Math.max(0, grandTotal - (Number(paidAmount) || 0));

  const handleCreateInvoice = async () => {
    if (!selectedParty) {
      Alert.alert('Required', 'Please select a customer');
      return;
    }
    if (lineItems.length === 0) {
      Alert.alert('Empty Invoice', 'Please add at least one line item to the invoice');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        partyId: selectedParty._id,
        items: lineItems,
        paidAmount: Number(paidAmount) || 0,
        paymentMode,
        notes
      };

      const res = await apiClient.post('/invoices', payload);
      if (res.data?.success) {
        Alert.alert(
          'Invoice Created',
          `Tax Invoice #${res.data.data.invoiceNumber} generated successfully!`,
          [
            {
              text: 'View Details',
              onPress: () =>
                navigation.replace('InvoiceDetail', { invoiceId: res.data.data._id })
            }
          ]
        );
      }
    } catch (err) {
      Alert.alert('Creation Failed', err?.response?.data?.message || err?.message || 'Invoice could not be created');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
        <Text style={styles.loadingText}>Loading Billing Catalog...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader
        title="New Sales Invoice"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        {/* 1. Customer Selection */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <User size={16} color={colors.blue} />
            <Text style={styles.sectionTitle}>Select Customer / Party</Text>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {parties.map((p) => {
              const isSelected = selectedParty?._id === p._id;
              return (
                <TouchableOpacity
                  key={p._id}
                  style={[styles.partyChip, isSelected && styles.partyChipSelected]}
                  onPress={() => setSelectedParty(p)}>
                  <Text style={[styles.partyChipName, isSelected && styles.partyChipNameSelected]}>
                    {p.name}
                  </Text>
                  <Text style={[styles.partyChipType, isSelected && styles.partyChipTypeSelected]}>
                    {p.partyType}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {selectedParty && (
            <View style={styles.selectedPartyBox}>
              <View style={styles.partyDetailsRow}>
                <Text style={styles.partyDetailLabel}>Phone:</Text>
                <Text style={styles.partyDetailValue}>{selectedParty.phone || 'N/A'}</Text>
              </View>
              <View style={styles.partyDetailsRow}>
                <Text style={styles.partyDetailLabel}>GSTIN:</Text>
                <Text style={styles.partyDetailValue}>{selectedParty.gstin || 'Unregistered'}</Text>
              </View>
              <View style={styles.partyDetailsRow}>
                <Text style={styles.partyDetailLabel}>State:</Text>
                <Text style={styles.partyDetailValue}>{selectedParty.stateName} ({selectedParty.stateCode})</Text>
              </View>
              {selectedParty.outstandingBalance > 0 && (
                <View style={styles.partyDetailsRow}>
                  <Text style={[styles.partyDetailLabel, { color: colors.red }]}>Previous Due:</Text>
                  <Text style={[styles.partyDetailValue, { color: colors.red, fontWeight: '700' }]}>
                    ₹{Number(selectedParty.outstandingBalance).toLocaleString('en-IN')}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* 2. Add Line Item */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Package size={16} color={colors.blue} />
            <Text style={styles.sectionTitle}>Add Paint Products</Text>
          </View>

          {/* Product Chips */}
          <Text style={styles.fieldLabel}>Select Paint Product:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}>
            {products.map((prod) => {
              const isSelected = selectedProduct?._id === prod._id;
              return (
                <TouchableOpacity
                  key={prod._id}
                  style={[styles.prodChip, isSelected && styles.prodChipSelected]}
                  onPress={() => handleSelectProduct(prod)}>
                  <Text style={[styles.prodChipText, isSelected && styles.prodChipTextSelected]} numberOfLines={1}>
                    {prod.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Pack Size Chips */}
          {selectedProduct?.packSizes?.length > 0 && (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={styles.fieldLabel}>Packaging Size:</Text>
              <View style={styles.rowWrap}>
                {selectedProduct.packSizes.map((ps) => {
                  const isSelected = selectedPackSize === ps.size;
                  return (
                    <TouchableOpacity
                      key={ps.size}
                      style={[styles.sizeChip, isSelected && styles.sizeChipSelected]}
                      onPress={() => handleSelectPackSize(ps.size)}>
                      <Text style={[styles.sizeChipText, isSelected && styles.sizeChipTextSelected]}>
                        {ps.size} (₹{ps.retailPrice || ps.mrp})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Shades Chips */}
          {selectedProduct?.shades?.length > 0 && (
            <View style={{ marginTop: spacing.sm }}>
              <Text style={styles.fieldLabel}>Colour Shade:</Text>
              <View style={styles.rowWrap}>
                {selectedProduct.shades.map((sh) => {
                  const isSelected = selectedShade?.code === sh.code;
                  return (
                    <TouchableOpacity
                      key={sh.code}
                      style={[styles.shadeChip, isSelected && styles.shadeChipSelected]}
                      onPress={() => setSelectedShade(sh)}>
                      <View style={[styles.colorDot, { backgroundColor: sh.hex || '#fff' }]} />
                      <Text style={[styles.shadeChipText, isSelected && styles.shadeChipTextSelected]}>
                        {sh.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Quantity, Rate & Discount Input */}
          <View style={styles.inputRow}>
            <View style={{ flex: 1, marginRight: spacing.xs }}>
              <Text style={styles.fieldLabel}>Qty:</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                value={quantity}
                onChangeText={setQuantity}
                placeholder="1"
              />
            </View>

            <View style={{ flex: 1.5, marginRight: spacing.xs }}>
              <Text style={styles.fieldLabel}>Rate (₹):</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                value={unitPrice}
                onChangeText={setUnitPrice}
                placeholder="0.00"
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.fieldLabel}>Disc %:</Text>
              <TextInput
                style={styles.textInput}
                keyboardType="numeric"
                value={discountPercent}
                onChangeText={setDiscountPercent}
                placeholder="0"
              />
            </View>
          </View>

          <TouchableOpacity style={styles.addItemBtn} onPress={addItemToInvoice}>
            <Plus size={16} color={colors.white} />
            <Text style={styles.addItemBtnText}>Add Item to Bill</Text>
          </TouchableOpacity>
        </View>

        {/* 3. Added Line Items Table */}
        {lineItems.length > 0 && (
          <View style={styles.sectionCard}>
            <Text style={[styles.sectionTitle, { marginBottom: spacing.xs }]}>
              Items in Invoice ({lineItems.length})
            </Text>

            {lineItems.map((item, index) => (
              <View key={index} style={styles.lineItemRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lineItemName}>{item.productName}</Text>
                  <Text style={styles.lineItemSub}>
                    {item.packSize}
                    {item.shadeName ? ` · Shade: ${item.shadeName}` : ''} · Qty: {item.quantity} × ₹{item.unitPrice}
                    {item.discountPercent > 0 ? ` (-${item.discountPercent}%)` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', marginRight: spacing.sm }}>
                  <Text style={styles.lineItemTotal}>₹{item.totalAmount}</Text>
                  <Text style={styles.lineItemTax}>Incl. {item.gstRate}% GST</Text>
                </View>
                <TouchableOpacity onPress={() => removeItem(index)} style={styles.trashBtn}>
                  <Trash2 size={16} color={colors.red} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {/* 4. Payment & Totals */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <IndianRupee size={16} color={colors.blue} />
            <Text style={styles.sectionTitle}>Payment & Final Settlement</Text>
          </View>

          <View style={styles.totalsTable}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Taxable Amount</Text>
              <Text style={styles.totalVal}>₹{totalTaxable.toFixed(2)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total GST (CGST+SGST/IGST)</Text>
              <Text style={styles.totalVal}>₹{totalTax.toFixed(2)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Round Off</Text>
              <Text style={styles.totalVal}>₹{roundOff.toFixed(2)}</Text>
            </View>
            <View style={[styles.totalRow, styles.grandTotalRow]}>
              <Text style={styles.grandTotalLabel}>Grand Total</Text>
              <Text style={styles.grandTotalVal}>₹{grandTotal.toLocaleString('en-IN')}</Text>
            </View>
          </View>

          {/* Payment Mode Selector */}
          <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Payment Mode:</Text>
          <View style={styles.rowWrap}>
            {['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'].map((mode) => {
              const isSelected = paymentMode === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  style={[styles.modeChip, isSelected && styles.modeChipSelected]}
                  onPress={() => setPaymentMode(mode)}>
                  <Text style={[styles.modeChipText, isSelected && styles.modeChipTextSelected]}>
                    {mode.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Amount Paid Input */}
          <View style={{ marginTop: spacing.sm }}>
            <Text style={styles.fieldLabel}>Amount Received Now (₹):</Text>
            <TextInput
              style={styles.textInput}
              keyboardType="numeric"
              value={paidAmount}
              onChangeText={setPaidAmount}
              placeholder="0.00"
            />
          </View>

          {dueAmount > 0 && (
            <View style={styles.dueAlertBox}>
              <Text style={styles.dueAlertText}>
                Remaining Balance Due: ₹{dueAmount.toLocaleString('en-IN')} (Will be added to customer ledger)
              </Text>
            </View>
          )}

          <View style={{ marginTop: spacing.sm }}>
            <Text style={styles.fieldLabel}>Notes / Delivery Details:</Text>
            <TextInput
              style={[styles.textInput, { height: 60, textAlignVertical: 'top' }]}
              multiline
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional invoice notes or transport remarks"
            />
          </View>
        </View>

        {/* 5. Submit Button */}
        <TouchableOpacity
          style={[styles.submitButton, submitting && { opacity: 0.7 }]}
          onPress={handleCreateInvoice}
          disabled={submitting}>
          {submitting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <>
              <CheckCircle size={18} color={colors.white} />
              <Text style={styles.submitButtonText}>Generate Tax Invoice</Text>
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
  loadingText: {
    marginTop: spacing.sm,
    fontSize: 13,
    color: colors.muted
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
  backButton: {
    padding: 6
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink
  },
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  sectionTitle: {
    fontSize: 15,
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
  partyChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8
  },
  partyChipSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.blue
  },
  partyChipName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink
  },
  partyChipNameSelected: {
    color: colors.blue
  },
  partyChipType: {
    fontSize: 10,
    color: colors.muted,
    marginTop: 2
  },
  partyChipTypeSelected: {
    color: colors.blue
  },
  selectedPartyBox: {
    backgroundColor: colors.canvas,
    borderRadius: 8,
    padding: spacing.sm,
    marginTop: spacing.sm
  },
  partyDetailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 3
  },
  partyDetailLabel: {
    fontSize: 12,
    color: colors.muted
  },
  partyDetailValue: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap'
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
  shadeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.canvas,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6
  },
  shadeChipSelected: {
    backgroundColor: colors.blueSoft,
    borderColor: colors.blue
  },
  shadeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink,
    marginLeft: 4
  },
  shadeChipTextSelected: {
    color: colors.blue
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#cbd5e1'
  },
  inputRow: {
    flexDirection: 'row',
    marginTop: spacing.sm
  },
  textInput: {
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
  lineItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  lineItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  lineItemSub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2
  },
  lineItemTotal: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  lineItemTax: {
    fontSize: 10,
    color: colors.muted
  },
  trashBtn: {
    padding: 6
  },
  totalsTable: {
    backgroundColor: colors.canvas,
    borderRadius: 8,
    padding: spacing.sm
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4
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
  grandTotalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 4
  },
  grandTotalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink
  },
  grandTotalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.blue
  },
  modeChip: {
    backgroundColor: colors.canvas,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6
  },
  modeChipSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue
  },
  modeChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.ink
  },
  modeChipTextSelected: {
    color: colors.white
  },
  dueAlertBox: {
    backgroundColor: colors.redSoft,
    padding: spacing.sm,
    borderRadius: 6,
    marginTop: spacing.sm
  },
  dueAlertText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.red
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: spacing.sm
  },
  submitButtonText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
    marginLeft: 8
  }
});
