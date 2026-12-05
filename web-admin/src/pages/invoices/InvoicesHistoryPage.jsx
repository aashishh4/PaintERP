import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  FileText,
  Search,
  Printer,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Eye,
  Building2,
  Calendar
} from 'lucide-react';

export default function InvoicesHistoryPage() {
  const { seller } = useAuth();
  const [invoices, setInvoices] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const fetchInvoices = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/invoices', { params });
      if (res.success && Array.isArray(res.data)) {
        setInvoices(res.data);
      }
    } catch (err) {
      console.error('Failed to load invoices:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  const handleCancelInvoice = async (invoiceId) => {
    if (!window.confirm('Are you sure you want to cancel this invoice? Stock will be restored to inventory and the customer ledger will be credited.')) {
      return;
    }

    setMessage('');
    setError('');
    setIsCancelling(true);

    try {
      const res = await api.post(`/invoices/${invoiceId}/cancel`);
      if (res.success) {
        setMessage(`Invoice #${res.data.invoiceNumber} successfully cancelled & stock batches restored!`);
        setSelectedInvoice(null);
        fetchInvoices();
      }
    } catch (err) {
      setError(err.message || 'Failed to cancel invoice');
    } finally {
      setIsCancelling(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val || 0);

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            GST Invoices Register
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            View, print, and audit generated tax invoices with complete place-of-supply breakdown
          </p>
        </div>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <CheckCircle2 size={16} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Search Input */}
      <div className="erp-card" style={{ padding: '12px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            className="erp-input"
            placeholder="Search by invoice number (e.g. APL-PUNE-26-27-0001) or customer name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button onClick={fetchInvoices} className="erp-btn erp-btn-secondary">
            <Search size={16} /> Search
          </button>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Invoice Number</th>
              <th>Customer / Buyer</th>
              <th>Date</th>
              <th>Taxable Amount</th>
              <th>GST Tax</th>
              <th>Grand Total</th>
              <th>Payment</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading sales invoices...
                </td>
              </tr>
            ) : invoices.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No invoices generated yet. Use the Billing / POS screen to issue your first invoice.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv._id}>
                  <td>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                      {inv.invoiceNumber}
                    </strong>
                    {inv.eWayBillRequired && (
                      <span className="erp-badge erp-badge-purple" style={{ fontSize: '10px', marginLeft: '6px' }}>
                        E-Way Bill &gt;50k
                      </span>
                    )}
                  </td>
                  <td>
                    <strong>{inv.buyerDetails?.tradeName || inv.buyerDetails?.name}</strong>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                      {inv.buyerDetails?.gstin || 'Unregistered B2C'} • {inv.buyerDetails?.stateName}
                    </div>
                  </td>
                  <td>{new Date(inv.invoiceDate).toLocaleDateString()}</td>
                  <td>{formatINR(inv.totalTaxableAmount)}</td>
                  <td>
                    <div>{formatINR(inv.totalTax)}</div>
                    <div style={{ fontSize: '10px', color: 'var(--navy-500)' }}>
                      {inv.isInterState ? 'IGST 18%' : 'CGST+SGST 18%'}
                    </div>
                  </td>
                  <td>
                    <strong style={{ fontSize: '14px' }}>{formatINR(inv.grandTotal)}</strong>
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        inv.paymentStatus === 'PAID'
                          ? 'erp-badge-green'
                          : inv.paymentStatus === 'PARTIAL'
                          ? 'erp-badge-amber'
                          : 'erp-badge-red'
                      }`}
                    >
                      {inv.paymentStatus}
                    </span>
                    {inv.dueAmount > 0 && (
                      <div style={{ fontSize: '10px', color: 'var(--danger)', marginTop: '2px' }}>
                        Due: {formatINR(inv.dueAmount)}
                      </div>
                    )}
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        inv.status === 'ACTIVE' ? 'erp-badge-green' : 'erp-badge-red'
                      }`}
                    >
                      {inv.status}
                    </span>
                  </td>
                  <td>
                    <button
                      onClick={() => setSelectedInvoice(inv)}
                      className="erp-btn erp-btn-secondary"
                      style={{ fontSize: '12px', padding: '5px 10px' }}
                    >
                      <Eye size={13} /> View / Print
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Printable GST Tax Invoice Modal */}
      {selectedInvoice && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: '20px'
          }}
        >
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '840px',
              maxHeight: '92vh',
              overflowY: 'auto',
              backgroundColor: '#ffffff',
              padding: '32px'
            }}
          >
            {/* Modal Actions Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '20px',
                paddingBottom: '12px',
                borderBottom: '1px solid var(--border-color)'
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={handlePrint} className="erp-btn erp-btn-primary">
                  <Printer size={16} /> Print Tax Invoice
                </button>
                {selectedInvoice.status === 'ACTIVE' && (
                  <button
                    onClick={() => handleCancelInvoice(selectedInvoice._id)}
                    disabled={isCancelling}
                    className="erp-btn erp-btn-danger"
                  >
                    <XCircle size={16} /> Cancel Invoice
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '20px' }}
              >
                ✕
              </button>
            </div>

            {/* Official Indian GST Tax Invoice Document Layout */}
            <div
              id="printable-tax-invoice"
              style={{
                border: '2px solid #0f172a',
                padding: '24px',
                backgroundColor: '#ffffff',
                fontFamily: 'var(--font-sans)',
                fontSize: '13px'
              }}
            >
              {/* Document Title */}
              <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '10px' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {selectedInvoice.invoiceType === 'TAX_INVOICE' ? 'TAX INVOICE' : 'BILL OF SUPPLY'}
                </div>
                <div style={{ fontSize: '11px', color: '#64748b' }}>
                  (Issued under Section 31 of Central Goods and Services Tax Act, 2017)
                </div>
              </div>

              {/* Seller & Invoice Meta Row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', borderBottom: '1px solid #0f172a', padding: '14px 0' }}>
                <div>
                  <div style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                    {seller?.sellerType === 'MANUFACTURER' || !seller?.businessName || seller.businessName.includes('Alpha Paints')
                      ? 'NATURE TREE PAINTS PVT. LTD.'
                      : seller.businessName}
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#b45309' }}>
                    {seller?.sellerType === 'MANUFACTURER' || !seller?.tradeName || seller.tradeName.includes('Alpha Paints')
                      ? 'Nature Tree Paints — For a Beautiful Tomorrow'
                      : seller.tradeName}
                  </div>
                  <div>{seller?.address?.street} {seller?.address?.city} {seller?.stateName} {seller?.address?.pincode}</div>
                  <div>Phone: {seller?.contact?.phone || 'N/A'}</div>
                  <div style={{ marginTop: '6px', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    GSTIN: {seller?.gstin || 'NOT REGISTERED'}
                  </div>
                  <div>State: <strong>{seller?.stateName} (Code: {seller?.stateCode})</strong></div>
                </div>

                <div style={{ borderLeft: '1px solid #cbd5e1', paddingLeft: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span>Invoice Number:</span>
                    <strong style={{ fontFamily: 'var(--font-mono)' }}>{selectedInvoice.invoiceNumber}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span>Invoice Date:</span>
                    <strong>{new Date(selectedInvoice.invoiceDate).toLocaleDateString()}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span>Place of Supply:</span>
                    <strong>{selectedInvoice.placeOfSupply} - {selectedInvoice.buyerDetails?.stateName}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span>Supply Type:</span>
                    <strong>{selectedInvoice.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Reverse Charge:</span>
                    <strong>No</strong>
                  </div>
                </div>
              </div>

              {/* Buyer / Billed To Row */}
              <div style={{ borderBottom: '1px solid #0f172a', padding: '12px 0' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                  Details of Receiver (Billed To)
                </div>
                <div style={{ fontSize: '15px', fontWeight: 700 }}>
                  {selectedInvoice.buyerDetails?.name}
                  {selectedInvoice.buyerDetails?.tradeName && ` (${selectedInvoice.buyerDetails.tradeName})`}
                </div>
                <div>{selectedInvoice.buyerDetails?.address?.street} {selectedInvoice.buyerDetails?.address?.city} {selectedInvoice.buyerDetails?.stateName}</div>
                <div>Phone: {selectedInvoice.buyerDetails?.phone || 'N/A'}</div>
                <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                  GSTIN: {selectedInvoice.buyerDetails?.gstin || 'Unregistered Retail Customer'}
                </div>
              </div>

              {/* Line Items Table */}
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '12px', fontSize: '12px' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #0f172a' }}>
                    <th style={{ padding: '8px', textAlign: 'left' }}>#</th>
                    <th style={{ padding: '8px', textAlign: 'left' }}>Description of Paint Goods</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>HSN</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Pack Size</th>
                    <th style={{ padding: '8px', textAlign: 'center' }}>Qty</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Rate (₹)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Taxable (₹)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Tax (₹)</th>
                    <th style={{ padding: '8px', textAlign: 'right' }}>Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedInvoice.items?.map((it, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '8px' }}>{idx + 1}</td>
                      <td style={{ padding: '8px' }}>
                        <strong>{it.productName}</strong>
                        {it.shadeCode && (
                          <div style={{ fontSize: '11px', color: '#64748b' }}>
                            Shade: {it.shadeCode} - {it.shadeName} [Batch: {it.batchNumber || 'N/A'}]
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'center', fontFamily: 'var(--font-mono)' }}>{it.hsnCode}</td>
                      <td style={{ padding: '8px', textAlign: 'center' }}>{it.packSize}</td>
                      <td style={{ padding: '8px', textAlign: 'center', fontWeight: 600 }}>{it.quantity}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{it.unitPrice}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>{formatINR(it.taxableAmount)}</td>
                      <td style={{ padding: '8px', textAlign: 'right' }}>
                        {formatINR(it.cgstAmount + it.sgstAmount + it.igstAmount)}
                      </td>
                      <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700 }}>{formatINR(it.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Tax Summary & Bank Details Section */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', marginTop: '16px', paddingTop: '12px', borderTop: '2px solid #0f172a' }}>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                    Bank Settlement Details:
                  </div>
                  <div style={{ fontSize: '12px', color: '#334155' }}>
                    <div>Bank: <strong>{seller?.bankDetails?.bankName || 'HDFC Bank'}</strong></div>
                    <div>A/C Name: <strong>{seller?.bankDetails?.accountName || seller?.businessName}</strong></div>
                    <div>A/C No: <strong>{seller?.bankDetails?.accountNumber || '123456789012'}</strong></div>
                    <div>IFSC: <strong>{seller?.bankDetails?.ifsc || 'HDFC0001234'}</strong></div>
                    {seller?.bankDetails?.upiId && <div>UPI: <strong>{seller.bankDetails.upiId}</strong></div>}
                  </div>

                  <div style={{ marginTop: '12px', fontSize: '11px', color: '#64748b' }}>
                    <strong>Terms & Conditions:</strong>
                    <div style={{ whiteSpace: 'pre-line' }}>{seller?.invoiceSettings?.termsAndConditions || '1. Goods once sold will not be taken back.\n2. Subject to local jurisdiction.'}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Total Taxable Value:</span>
                    <strong>{formatINR(selectedInvoice.totalTaxableAmount)}</strong>
                  </div>

                  {selectedInvoice.isInterState ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9333ea' }}>
                      <span>Integrated Tax (IGST 18%):</span>
                      <strong>{formatINR(selectedInvoice.totalIgst)}</strong>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Central Tax (CGST 9%):</span>
                        <strong>{formatINR(selectedInvoice.totalCgst)}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>State Tax (SGST 9%):</span>
                        <strong>{formatINR(selectedInvoice.totalSgst)}</strong>
                      </div>
                    </>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Round Off:</span>
                    <span>{selectedInvoice.roundOff}</span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '16px',
                      fontWeight: 800,
                      paddingTop: '6px',
                      borderTop: '2px solid #0f172a',
                      marginTop: '4px'
                    }}
                  >
                    <span>Grand Total:</span>
                    <span>{formatINR(selectedInvoice.grandTotal)}</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)' }}>
                    <span>Paid Amount:</span>
                    <strong>{formatINR(selectedInvoice.paidAmount)}</strong>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--danger)' }}>
                    <span>Balance Due:</span>
                    <strong>{formatINR(selectedInvoice.dueAmount)}</strong>
                  </div>

                  {/* Authorized Signatory */}
                  <div style={{ textAlign: 'right', marginTop: '30px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 700 }}>
                      For {seller?.sellerType === 'MANUFACTURER' || !seller?.businessName || seller.businessName.includes('Alpha Paints')
                        ? 'NATURE TREE PAINTS PVT. LTD.'
                        : seller.businessName}
                    </div>
                    <div style={{ height: '36px' }}></div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>Authorized Signatory</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
