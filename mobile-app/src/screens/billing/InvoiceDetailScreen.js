import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Share,
  Linking,
  Alert
} from 'react-native';
import {
  ArrowLeft,
  Download,
  Share2,
  ReceiptText,
  Calendar,
  User,
  Building,
  CheckCircle,
  Clock,
  AlertCircle
} from 'lucide-react-native';
import AppHeader from '../../components/AppHeader';
import { apiClient } from '../../services/apiClient';
import { readToken } from '../../services/sessionStore';
import { colors, spacing } from '../../theme';

export default function InvoiceDetailScreen({ route, navigation }) {
  const { invoiceId } = route.params || {};
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ewayLoading, setEwayLoading] = useState(false);

  const fetchInvoice = useCallback(async () => {
    try {
      const res = await apiClient.get(`/invoices/${invoiceId}`);
      if (res.data?.success && res.data.data) {
        setInvoice(res.data.data);
      }
    } catch (err) {
      Alert.alert('Error', err?.message || 'Failed to load invoice details');
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    if (invoiceId) {
      fetchInvoice();
    }
  }, [invoiceId, fetchInvoice]);

  const handleShare = async () => {
    if (!invoice) return;
    const buyerName = invoice.buyerDetails?.name || 'Customer';
    const sellerName = invoice.sellerId?.businessName || 'NATURE TREE PAINTS';
    const message =
      `*${sellerName} TAX INVOICE*\n` +
      `Invoice #: *${invoice.invoiceNumber}*\n` +
      `Date: ${new Date(invoice.invoiceDate).toLocaleDateString('en-IN')}\n` +
      `Billed To: ${buyerName}\n` +
      `Items: ${invoice.items?.length || 0}\n` +
      `Grand Total: *₹${Number(invoice.grandTotal || 0).toLocaleString('en-IN')}*\n` +
      `Paid: ₹${Number(invoice.paidAmount || 0).toLocaleString('en-IN')}\n` +
      `Balance Due: ₹${Number(invoice.dueAmount || 0).toLocaleString('en-IN')}\n` +
      `Status: ${invoice.paymentStatus}\n\n` +
      `Thank you for your business!`;

    try {
      await Share.share({ message });
    } catch (err) {
      console.warn('Share error:', err);
    }
  };

  const handleDownloadPdf = async () => {
    if (!invoice) return;
    try {
      const token = await readToken();
      const basePdfUrl = `${apiClient.defaults.baseURL}/invoices/${invoice._id}/pdf`;
      const pdfUrl = token
        ? `${basePdfUrl}?token=${encodeURIComponent(token)}`
        : basePdfUrl;
      await Linking.openURL(pdfUrl);
    } catch (err) {
      Alert.alert(
        'PDF Error',
        err?.message || 'Unable to open Invoice PDF in browser.',
      );
    }
  };

  const handleGenerateEwayBill = async () => {
    if (!invoice) return;
    setEwayLoading(true);
    try {
      const res = await apiClient.post('/gst/eway-bill/json', {
        invoiceId: invoice._id,
      });
      const payload = res.data?.data ?? res.data;
      await Share.share({
        title: `E-Way Bill JSON - ${invoice.invoiceNumber}`,
        message: JSON.stringify(payload, null, 2),
      });
    } catch (err) {
      Alert.alert(
        'E-Way Bill Error',
        err?.response?.data?.message ||
          err?.message ||
          'Unable to generate E-Way Bill JSON.',
      );
    } finally {
      setEwayLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.blue} />
      </View>
    );
  }

  if (!invoice) {
    return (
      <View style={styles.container}>
        <AppHeader title="Invoice Details" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={styles.errorText}>Invoice not found</Text>
        </View>
      </View>
    );
  }

  const seller = invoice.sellerId || {};
  const buyer = invoice.buyerDetails || {};

  return (
    <View style={styles.container}>
      <AppHeader
        title={invoice.invoiceNumber}
        subtitle="Tax Invoice"
        onBack={() => navigation.goBack()}
        rightElement={
          <TouchableOpacity onPress={handleShare} style={styles.actionIconBtn}>
            <Share2 size={18} color={colors.blue} />
          </TouchableOpacity>
        }
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Status Banner */}
        <View style={[
          styles.statusBanner,
          invoice.paymentStatus === 'PAID'
            ? { backgroundColor: colors.greenSoft }
            : invoice.paymentStatus === 'PARTIAL'
            ? { backgroundColor: colors.amberSoft }
            : { backgroundColor: colors.redSoft }
        ]}>
          <View style={styles.statusBannerRow}>
            {invoice.paymentStatus === 'PAID' ? (
              <CheckCircle size={18} color={colors.green} />
            ) : invoice.paymentStatus === 'PARTIAL' ? (
              <Clock size={18} color={colors.amber} />
            ) : (
              <AlertCircle size={18} color={colors.red} />
            )}
            <Text style={[
              styles.statusBannerText,
              {
                color:
                  invoice.paymentStatus === 'PAID'
                    ? colors.green
                    : invoice.paymentStatus === 'PARTIAL'
                    ? colors.amber
                    : colors.red
              }
            ]}>
              Payment Status: {invoice.paymentStatus} · Mode: {invoice.paymentMode || 'CASH'}
            </Text>
          </View>
        </View>

        {/* Invoice Info Card */}
        <View style={styles.card}>
          <View style={styles.infoGrid}>
            <View style={styles.infoCol}>
              <Text style={styles.colLabel}>Invoice No:</Text>
              <Text style={styles.colValue}>{invoice.invoiceNumber}</Text>
            </View>
            <View style={styles.infoCol}>
              <Text style={styles.colLabel}>Date:</Text>
              <Text style={styles.colValue}>
                {new Date(invoice.invoiceDate || invoice.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric'
                })}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          {/* Seller & Buyer details */}
          <View style={styles.twoCol}>
            <View style={{ flex: 1, paddingRight: 6 }}>
              <Text style={styles.partyHeader}>Billed By (Seller):</Text>
              <Text style={styles.partyName}>{seller.businessName || 'PaintERP Business'}</Text>
              <Text style={styles.partySub}>GSTIN: {seller.gstin || 'UNREGISTERED'}</Text>
              <Text style={styles.partySub}>State: {seller.stateName} ({seller.stateCode})</Text>
            </View>
            <View style={{ flex: 1, paddingLeft: 6 }}>
              <Text style={styles.partyHeader}>Billed To (Buyer):</Text>
              <Text style={styles.partyName}>{buyer.name || 'Walk-in Customer'}</Text>
              <Text style={styles.partySub}>Phone: {buyer.phone || 'N/A'}</Text>
              <Text style={styles.partySub}>GSTIN: {buyer.gstin || 'Unregistered'}</Text>
              <Text style={styles.partySub}>State: {buyer.stateName} ({buyer.stateCode})</Text>
            </View>
          </View>
        </View>

        {/* Line Items Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Line Items ({invoice.items?.length || 0})</Text>
          {invoice.items?.map((item, idx) => (
            <View key={idx} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{item.productName}</Text>
                <Text style={styles.itemMeta}>
                  {item.packSize}
                  {item.shadeName ? ` · Shade: ${item.shadeName}` : ''} · Qty: {item.quantity} × ₹{item.unitPrice}
                  {item.discountPercent > 0 ? ` (-${item.discountPercent}%)` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.itemPrice}>₹{Number(item.totalAmount).toFixed(2)}</Text>
                <Text style={styles.itemTax}>GST {item.gstRate}%</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Tax Summary & Totals */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Tax & Payment Summary</Text>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Taxable Amount</Text>
            <Text style={styles.summaryVal}>₹{Number(invoice.totalTaxableAmount || 0).toFixed(2)}</Text>
          </View>
          {invoice.totalIgst > 0 ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Total IGST</Text>
              <Text style={styles.summaryVal}>₹{Number(invoice.totalIgst || 0).toFixed(2)}</Text>
            </View>
          ) : (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total CGST</Text>
                <Text style={styles.summaryVal}>₹{Number(invoice.totalCgst || 0).toFixed(2)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total SGST</Text>
                <Text style={styles.summaryVal}>₹{Number(invoice.totalSgst || 0).toFixed(2)}</Text>
              </View>
            </>
          )}
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Round Off</Text>
            <Text style={styles.summaryVal}>₹{Number(invoice.roundOff || 0).toFixed(2)}</Text>
          </View>

          <View style={[styles.summaryRow, styles.grandRow]}>
            <Text style={styles.grandLabel}>Grand Total</Text>
            <Text style={styles.grandVal}>₹{Number(invoice.grandTotal || 0).toLocaleString('en-IN')}</Text>
          </View>

          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Amount Paid</Text>
            <Text style={[styles.summaryVal, { color: colors.green }]}>
              ₹{Number(invoice.paidAmount || 0).toLocaleString('en-IN')}
            </Text>
          </View>

          {invoice.dueAmount > 0 && (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.red, fontWeight: '700' }]}>
                Balance Due
              </Text>
              <Text style={[styles.summaryVal, { color: colors.red, fontWeight: '700' }]}>
                ₹{Number(invoice.dueAmount || 0).toLocaleString('en-IN')}
              </Text>
            </View>
          )}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <TouchableOpacity style={styles.pdfBtn} onPress={handleDownloadPdf}>
            <Download size={18} color={colors.white} />
            <Text style={styles.pdfBtnText}>Download PDF</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.shareBtn} onPress={handleShare}>
            <Share2 size={18} color={colors.blue} />
            <Text style={styles.shareBtnText}>Share Invoice</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.ewayBtn, ewayLoading && { opacity: 0.7 }]}
          disabled={ewayLoading}
          onPress={handleGenerateEwayBill}>
          {ewayLoading ? (
            <ActivityIndicator size="small" color={colors.white} />
          ) : (
            <Text style={styles.ewayBtnText}>Generate / Share E-Way Bill JSON</Text>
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
  headerActions: {
    flexDirection: 'row'
  },
  actionIconBtn: {
    padding: 6
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xl * 2
  },
  statusBanner: {
    padding: spacing.sm,
    borderRadius: 8,
    marginBottom: spacing.md
  },
  statusBannerRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  statusBannerText: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 6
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
  infoGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  infoCol: {
    flex: 1
  },
  colLabel: {
    fontSize: 11,
    color: colors.muted
  },
  colValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm
  },
  twoCol: {
    flexDirection: 'row'
  },
  partyHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    marginBottom: 2
  },
  partyName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.ink
  },
  partySub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  itemName: {
    fontSize: 13,
    fontWeight: '600',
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
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  summaryLabel: {
    fontSize: 12,
    color: colors.muted
  },
  summaryVal: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.ink
  },
  grandRow: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    marginTop: 4
  },
  grandLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.ink
  },
  grandVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.blue
  },
  actionRow: {
    flexDirection: 'row',
    marginTop: spacing.xs
  },
  pdfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    marginRight: spacing.xs
  },
  pdfBtnText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6
  },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: colors.blue,
    paddingVertical: 12,
    borderRadius: 8,
    marginLeft: spacing.xs
  },
  shareBtnText: {
    color: colors.blue,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6
  },
  errorText: {
    color: colors.red,
    fontSize: 14
  },
  ewayBtn: {
    marginTop: spacing.sm,
    backgroundColor: colors.navy,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ewayBtnText: {
    color: colors.white,
    fontSize: 13.5,
    fontWeight: '700'
  }
});
