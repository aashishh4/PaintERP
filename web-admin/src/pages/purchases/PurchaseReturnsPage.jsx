import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  RotateCcw,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  Building2,
  Receipt
} from 'lucide-react';

export default function PurchaseReturnsPage() {
  const [returns, setReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [reason, setReason] = useState('Quality issue / Viscosity defect / Packaging damage');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchReturns = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/purchases/lifecycle/returns');
      if (res.success && Array.isArray(res.data)) {
        setReturns(res.data);
      }
    } catch (err) {
      console.error('Failed to load purchase returns:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchPurchases = async () => {
    try {
      const res = await api.get('/purchases');
      if (res.success && Array.isArray(res.data)) {
        setPurchases(res.data);
      }
    } catch (err) {
      console.error('Failed to load purchases:', err);
    }
  };

  useEffect(() => {
    fetchReturns();
    fetchPurchases();
  }, []);

  const handlePurchaseSelect = (purchaseId) => {
    const p = purchases.find((item) => item._id === purchaseId);
    setSelectedPurchase(p || null);
    if (p && Array.isArray(p.items)) {
      setReturnItems(
        p.items.map((item) => ({
          productId: item.productId?._id || item.productId,
          productName: item.productName,
          batchNumber: item.batchNumber,
          packSize: item.packSize,
          maxQuantity: item.quantity,
          returnQuantity: 0,
          unitPrice: item.unitPrice,
          gstRate: item.gstRate || 18
        }))
      );
    } else {
      setReturnItems([]);
    }
  };

  const handleQtyChange = (index, qty) => {
    const updated = [...returnItems];
    const val = Number(qty) || 0;
    updated[index].returnQuantity = Math.min(updated[index].maxQuantity, Math.max(0, val));
    setReturnItems(updated);
  };

  const calculateDebitTotals = () => {
    let taxable = 0;
    let tax = 0;
    returnItems.forEach((item) => {
      if (item.returnQuantity > 0) {
        const lineTaxable = item.returnQuantity * item.unitPrice;
        const lineTax = (lineTaxable * item.gstRate) / 100;
        taxable += lineTaxable;
        tax += lineTax;
      }
    });
    return { taxable, tax, total: Math.round(taxable + tax) };
  };

  const handleCreateReturn = async (e) => {
    e.preventDefault();
    if (!selectedPurchase) return;

    const itemsToReturn = returnItems
      .filter((i) => i.returnQuantity > 0)
      .map((i) => ({
        productId: i.productId,
        batchNumber: i.batchNumber,
        quantity: i.returnQuantity
      }));

    if (itemsToReturn.length === 0) {
      setError('Please specify return quantity (> 0) for at least one item');
      return;
    }

    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/purchases/lifecycle/returns', {
        purchaseId: selectedPurchase._id,
        reason,
        items: itemsToReturn
      });

      if (res.success) {
        setMessage(
          `Purchase Return & Debit Note ${res.data?.returnNumber} generated for ₹${res.data?.totalAmount}! Stock and supplier ledger adjusted.`
        );
        setIsModalOpen(false);
        setSelectedPurchase(null);
        setReturnItems([]);
        fetchReturns();
      } else {
        setError(res.message || 'Failed to process purchase return');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredReturns = returns.filter(
    (r) =>
      r.returnNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      r.supplierName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const debitTotals = calculateDebitTotals();

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Purchase Returns & Debit Notes
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Material returns to suppliers, stock batch deduction and double-entry Debit Note vouchers
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> New Purchase Return (Debit Note)
        </button>
      </div>

      {message && (
        <div className="erp-alert erp-alert-success" style={{ marginBottom: '16px' }}>
          <CheckCircle2 size={16} /> {message}
        </div>
      )}
      {error && (
        <div className="erp-alert erp-alert-error" style={{ marginBottom: '16px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Main Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        <div style={{ marginBottom: '16px', position: 'relative', maxWidth: '350px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--navy-400)'
            }}
          />
          <input
            type="text"
            placeholder="Search return # or supplier..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="erp-input"
            style={{ paddingLeft: '36px', width: '100%' }}
          />
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading purchase returns...
          </div>
        ) : filteredReturns.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <RotateCcw size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No purchase returns recorded yet.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Debit Note #</th>
                  <th>Date</th>
                  <th>Supplier</th>
                  <th>Purchase Bill Ref</th>
                  <th>Returned Items</th>
                  <th style={{ textAlign: 'right' }}>Taxable Amt</th>
                  <th style={{ textAlign: 'right' }}>GST Reversal</th>
                  <th style={{ textAlign: 'right' }}>Total Debit Note</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredReturns.map((r) => (
                  <tr key={r._id}>
                    <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{r.returnNumber}</td>
                    <td>{new Date(r.returnDate).toLocaleDateString('en-IN')}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.supplierName}</div>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                        {r.supplierId?.gstin || 'Supplier Party'}
                      </div>
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-blue">
                        {r.purchaseId?.purchaseNumber || 'Inward GRN'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: '12px' }}>
                        {r.items?.map((item, idx) => (
                          <div key={idx}>
                            {item.productName} ({item.batchNumber}) &times; <strong>{item.quantity}</strong>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>₹{r.taxableAmount?.toFixed(2)}</td>
                    <td style={{ textAlign: 'right' }}>
                      ₹{((r.cgstAmount || 0) + (r.sgstAmount || 0) + (r.igstAmount || 0)).toFixed(2)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#dc2626' }}>
                      ₹{r.totalAmount?.toFixed(2)}
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-green">
                        DEBIT NOTE POSTED
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: New Purchase Return */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '800px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Record Purchase Return (Debit Note)</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateReturn} className="erp-modal-body">
              <div style={{ marginBottom: '16px' }}>
                <label className="erp-label">Select Inward Purchase Bill (GRN) *</label>
                <select
                  required
                  value={selectedPurchase?._id || ''}
                  onChange={(e) => handlePurchaseSelect(e.target.value)}
                  className="erp-input"
                >
                  <option value="">-- Choose Purchase Bill --</option>
                  {purchases.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.purchaseNumber} - {p.supplierId?.name || 'Supplier'} (₹{p.grandTotal?.toFixed(2)}) - {new Date(p.purchaseDate).toLocaleDateString('en-IN')}
                    </option>
                  ))}
                </select>
              </div>

              {selectedPurchase && (
                <>
                  <div style={{ marginBottom: '16px' }}>
                    <label className="erp-label">Specify Return Quantities</label>
                    <div className="erp-table-container">
                      <table className="erp-table">
                        <thead>
                          <tr>
                            <th>Product Name</th>
                            <th>Batch #</th>
                            <th style={{ textAlign: 'right' }}>Unit Cost</th>
                            <th style={{ textAlign: 'right' }}>Billed Qty</th>
                            <th style={{ textAlign: 'right', width: '120px' }}>Return Qty</th>
                          </tr>
                        </thead>
                        <tbody>
                          {returnItems.map((item, idx) => (
                            <tr key={idx}>
                              <td style={{ fontWeight: 500 }}>{item.productName}</td>
                              <td><span className="erp-badge erp-badge-blue">{item.batchNumber}</span></td>
                              <td style={{ textAlign: 'right' }}>₹{item.unitPrice?.toFixed(2)}</td>
                              <td style={{ textAlign: 'right' }}>{item.maxQuantity}</td>
                              <td style={{ textAlign: 'right' }}>
                                <input
                                  type="number"
                                  min="0"
                                  max={item.maxQuantity}
                                  value={item.returnQuantity}
                                  onChange={(e) => handleQtyChange(idx, e.target.value)}
                                  className="erp-input"
                                  style={{ textAlign: 'right', padding: '4px 8px' }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Return Summary */}
                  <div
                    style={{
                      padding: '12px',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      marginBottom: '16px',
                      display: 'flex',
                      justifyContent: 'flex-end',
                      gap: '24px',
                      fontSize: '13px'
                    }}
                  >
                    <div>
                      Taxable: <strong>₹{debitTotals.taxable.toFixed(2)}</strong>
                    </div>
                    <div>
                      GST Reversal: <strong>₹{debitTotals.tax.toFixed(2)}</strong>
                    </div>
                    <div style={{ color: '#dc2626', fontWeight: 700, fontSize: '15px' }}>
                      Total Debit Note: ₹{debitTotals.total.toFixed(2)}
                    </div>
                  </div>

                  <div style={{ marginBottom: '18px' }}>
                    <label className="erp-label">Reason for Return *</label>
                    <input
                      type="text"
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="erp-input"
                    />
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedPurchase || debitTotals.total === 0}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Processing...' : 'Generate Debit Note & Reverse Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}