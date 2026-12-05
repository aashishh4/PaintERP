import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  RotateCcw,
  Plus,
  Search,
  CheckCircle,
  FileText,
  AlertCircle,
  RefreshCw,
  Loader2,
  Trash2
} from 'lucide-react';

export default function SalesReturnsPage() {
  const [returns, setReturns] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [reason, setReason] = useState('Excess / Color Mismatch Return');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchReturns();
    fetchInvoices();
  }, []);

  const fetchReturns = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/sales/returns', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setReturns(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load sales returns');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchInvoices = async () => {
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/invoices', {
        params: { status: 'ACTIVE' },
        headers: { Authorization: `Bearer ${token}` }
      });
      setInvoices(res.data.data?.invoices || res.data.data || []);
    } catch (err) {
      console.error('Failed to load invoices:', err);
    }
  };

  const handleInvoiceChange = (invoiceId) => {
    setSelectedInvoiceId(invoiceId);
    const inv = invoices.find((i) => i._id === invoiceId);
    setSelectedInvoice(inv);
    if (inv && inv.items) {
      setReturnItems(
        inv.items.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          packSize: it.packSize,
          batchId: it.batchId,
          batchNumber: it.batchNumber,
          soldQuantity: it.quantity,
          returnedQuantity: 1,
          unitPrice: it.unitPrice,
          gstRate: it.gstRate || 18,
          selected: true
        }))
      );
    } else {
      setReturnItems([]);
    }
  };

  const handleItemToggle = (index) => {
    const updated = [...returnItems];
    updated[index].selected = !updated[index].selected;
    setReturnItems(updated);
  };

  const handleQtyChange = (index, qty) => {
    const updated = [...returnItems];
    updated[index].returnedQuantity = Math.max(1, Math.min(updated[index].soldQuantity, parseFloat(qty) || 1));
    setReturnItems(updated);
  };

  const handleCreateReturn = async (e) => {
    e.preventDefault();
    const activeItems = returnItems.filter((i) => i.selected && i.returnedQuantity > 0);
    if (activeItems.length === 0) {
      setError('Please select at least one item to return');
      return;
    }

    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = localStorage.getItem('erp_token');
      const payload = {
        invoiceId: selectedInvoiceId,
        items: activeItems,
        reason
      };

      const res = await axios.post('/api/v1/sales/returns', payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setSuccess(res.data.message || 'Sales return recorded and stock credited successfully');
      setShowModal(false);
      fetchReturns();
      setSelectedInvoiceId('');
      setSelectedInvoice(null);
      setReturnItems([]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to record sales return');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredReturns = returns.filter((r) => {
    const s = searchQuery.toLowerCase();
    return (
      r.returnNumber?.toLowerCase().includes(s) ||
      r.partyName?.toLowerCase().includes(s) ||
      r.invoiceId?.invoiceNumber?.toLowerCase().includes(s)
    );
  });

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Sales Returns & Credit Notes</h1>
          <p className="erp-page-subtitle">
            Record customer goods returns, auto-restore physical paint batch inventory, and issue double-entry Credit Notes
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn erp-btn-secondary" onClick={fetchReturns}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="erp-btn erp-btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> New Sales Return (Credit Note)
          </button>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--red-50)', color: 'var(--red-700)', borderRadius: '8px', marginBottom: '16px' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--green-50)', color: 'var(--green-700)', borderRadius: '8px', marginBottom: '16px' }}>
          {success}
        </div>
      )}

      {/* Search */}
      <div className="erp-card" style={{ padding: '12px 16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Search size={18} style={{ color: 'var(--navy-400)' }} />
          <input
            type="text"
            className="erp-input"
            placeholder="Search by return number, customer, invoice number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ border: 'none', padding: '6px', width: '100%' }}
          />
        </div>
      </div>

      {/* Table */}
      <div className="erp-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
            Loading sales returns...
          </div>
        ) : filteredReturns.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <RotateCcw size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No sales returns recorded</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>Customer returns and Credit Notes will appear here</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Return Note No</th>
                <th>Original Invoice</th>
                <th>Customer Name</th>
                <th>Date</th>
                <th>Reason</th>
                <th>Items Returned</th>
                <th style={{ textAlign: 'right' }}>Credit Note Amount</th>
                <th>Stock Effect</th>
              </tr>
            </thead>
            <tbody>
              {filteredReturns.map((r) => (
                <tr key={r._id}>
                  <td>
                    <span style={{ fontWeight: 800, fontFamily: 'monospace', color: 'var(--navy-900)' }}>
                      {r.returnNumber}
                    </span>
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-blue">
                      {r.invoiceId?.invoiceNumber || 'Invoice'}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{r.partyName}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', color: 'var(--navy-800)' }}>{new Date(r.returnDate).toLocaleDateString()}</div>
                  </td>
                  <td>
                    <span style={{ fontSize: '12px', color: 'var(--navy-600)' }}>{r.reason}</span>
                  </td>
                  <td>
                    <span className="erp-badge" style={{ backgroundColor: 'var(--slate-100)', color: 'var(--slate-700)' }}>
                      {r.items?.length || 0} Batches
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: 'monospace', fontSize: '14px', color: 'var(--red-700)' }}>
                    ₹{r.grandTotal?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-green" style={{ fontSize: '11px' }}>
                      ✓ Stock Restored
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Return Modal */}
      {showModal && (
        <div className="erp-modal-overlay">
          <div className="erp-modal-card" style={{ maxWidth: '780px' }}>
            <div className="erp-modal-header">
              <h2 className="erp-modal-title">Record Sales Return (Issue Credit Note)</h2>
              <button className="erp-modal-close" onClick={() => setShowModal(false)}>
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateReturn} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="erp-form-label">Select Original Sales Invoice *</label>
                <select
                  required
                  className="erp-input"
                  value={selectedInvoiceId}
                  onChange={(e) => handleInvoiceChange(e.target.value)}
                >
                  <option value="">Select Tax Invoice...</option>
                  {invoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      {inv.invoiceNumber} — {inv.buyerDetails?.name || 'Customer'} (₹{inv.grandTotal?.toFixed(2)}) - {new Date(inv.invoiceDate).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </div>

              {selectedInvoice && (
                <div>
                  <label className="erp-form-label">Select Items to Return from Invoice</label>
                  <div style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden' }}>
                    <table className="erp-table" style={{ margin: 0 }}>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--navy-50)' }}>
                          <th style={{ width: '40px' }}></th>
                          <th>Product & Pack</th>
                          <th>Batch</th>
                          <th>Sold Qty</th>
                          <th style={{ width: '100px' }}>Return Qty</th>
                          <th style={{ textAlign: 'right' }}>Rate (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {returnItems.map((item, idx) => (
                          <tr key={idx} style={{ backgroundColor: item.selected ? 'transparent' : 'var(--slate-50)' }}>
                            <td>
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={() => handleItemToggle(idx)}
                              />
                            </td>
                            <td>
                              <div style={{ fontWeight: 600 }}>{item.productName}</div>
                              <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>Pack: {item.packSize}</div>
                            </td>
                            <td>
                              <span style={{ fontFamily: 'monospace', fontSize: '12px' }}>{item.batchNumber}</span>
                            </td>
                            <td>{item.soldQuantity}</td>
                            <td>
                              <input
                                type="number"
                                min="1"
                                max={item.soldQuantity}
                                disabled={!item.selected}
                                className="erp-input"
                                value={item.returnedQuantity}
                                onChange={(e) => handleQtyChange(idx, e.target.value)}
                              />
                            </td>
                            <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                              ₹{item.unitPrice?.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <label className="erp-form-label">Reason for Return *</label>
                <input
                  type="text"
                  required
                  className="erp-input"
                  placeholder="e.g. Excess paint cans, shade mismatch, contractor site cancellation"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <div className="erp-modal-footer">
                <button type="button" className="erp-btn erp-btn-secondary" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn-primary" disabled={isSubmitting || !selectedInvoiceId}>
                  {isSubmitting ? 'Processing Return...' : 'Post Sales Return & Credit Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
