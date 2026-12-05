import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Truck,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Package,
  Calendar,
  Layers
} from 'lucide-react';

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New purchase state
  const [formData, setFormData] = useState({
    supplierId: '',
    supplierInvoiceNumber: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    productId: '',
    packSize: '20L',
    batchNumber: '',
    quantity: 20,
    unitPrice: 4500,
    gstRate: 18,
    paidAmount: 0,
    notes: ''
  });

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [purRes, supRes, prodRes] = await Promise.all([
        api.get('/purchases'),
        api.get('/parties', { params: { partyType: 'SUPPLIER' } }),
        api.get('/products')
      ]);

      if (purRes.success) setPurchases(purRes.data);
      if (supRes.success) setSuppliers(supRes.data);
      if (prodRes.success) setProducts(prodRes.data);
    } catch (err) {
      console.error('Failed to load purchases data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreatePurchase = async (e) => {
    e.preventDefault();
    if (!formData.supplierId || !formData.productId) {
      setError('Please select both a supplier and a product');
      return;
    }

    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const payload = {
        supplierId: formData.supplierId,
        supplierInvoiceNumber: formData.supplierInvoiceNumber,
        purchaseDate: formData.purchaseDate,
        paidAmount: Number(formData.paidAmount) || 0,
        notes: formData.notes,
        items: [
          {
            productId: formData.productId,
            packSize: formData.packSize,
            batchNumber: formData.batchNumber || `BAT-${Date.now().toString().slice(-4)}`,
            quantity: Number(formData.quantity),
            unitPrice: Number(formData.unitPrice),
            gstRate: Number(formData.gstRate)
          }
        ]
      };

      const res = await api.post('/purchases', payload);
      if (res.success) {
        setMessage(`Inward purchase ${res.data.purchaseNumber} recorded & stock batches updated!`);
        setIsModalOpen(false);
        fetchData();
      }
    } catch (err) {
      setError(err.message || 'Failed to record purchase');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

  const calcTaxable = Number(formData.quantity || 0) * Number(formData.unitPrice || 0);
  const calcTax = Number((calcTaxable * (formData.gstRate / 100)).toFixed(2));
  const calcTotal = Math.round(calcTaxable + calcTax);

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
            Inward Material (GRN) & Purchases
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Record supplier invoices, inward consignments, and automatically increment inventory batches
          </p>
        </div>

        <button
          onClick={() => {
            if (suppliers.length > 0 && !formData.supplierId) {
              setFormData((prev) => ({ ...prev, supplierId: suppliers[0]._id }));
            }
            if (products.length > 0 && !formData.productId) {
              setFormData((prev) => ({ ...prev, productId: products[0]._id }));
            }
            setIsModalOpen(true);
          }}
          className="erp-btn erp-btn-primary"
        >
          <Plus size={16} /> Record Inward Material (GRN)
        </button>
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

      {/* Purchases Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Purchase Order</th>
              <th>Supplier Name</th>
              <th>Supplier Inv #</th>
              <th>Date</th>
              <th>Items Inwarded</th>
              <th>Grand Total</th>
              <th>Payment Status</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading purchases...
                </td>
              </tr>
            ) : purchases.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No purchase records found. Record an Inward Material (GRN) to register purchase bills.
                </td>
              </tr>
            ) : (
              purchases.map((pur) => (
                <tr key={pur._id}>
                  <td>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                      {pur.purchaseNumber}
                    </strong>
                  </td>
                  <td>
                    <strong>{pur.supplierName}</strong>
                  </td>
                  <td>{pur.supplierInvoiceNumber || 'Direct GRN'}</td>
                  <td>{new Date(pur.purchaseDate).toLocaleDateString()}</td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      {pur.items?.map((it, idx) => (
                        <span key={idx} style={{ fontSize: '12px' }}>
                          • {it.productName} ({it.packSize}): <strong>{it.quantity} cans</strong> [Batch {it.batchNumber}]
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <strong style={{ fontSize: '14px' }}>{formatINR(pur.grandTotal)}</strong>
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        pur.paymentStatus === 'PAID'
                          ? 'erp-badge-green'
                          : pur.paymentStatus === 'PARTIAL'
                          ? 'erp-badge-amber'
                          : 'erp-badge-red'
                      }`}
                    >
                      {pur.paymentStatus}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Record Purchase Modal */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '20px'
          }}
        >
          <div className="erp-card" style={{ width: '100%', maxWidth: '640px', backgroundColor: '#ffffff' }}>
            <div className="erp-card-header">
              <div className="erp-card-title">Record Material Inward (GRN)</div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreatePurchase} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Select Supplier *</label>
                  <select
                    className="erp-select"
                    value={formData.supplierId}
                    onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                    required
                  >
                    {suppliers.length === 0 ? (
                      <option value="">No suppliers found (Register in Parties)</option>
                    ) : (
                      suppliers.map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name} ({s.stateName})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="erp-label">Supplier Bill / Invoice #</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. NCR/26/9021"
                    value={formData.supplierInvoiceNumber}
                    onChange={(e) => setFormData({ ...formData, supplierInvoiceNumber: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Select Paint Product *</label>
                  <select
                    className="erp-select"
                    value={formData.productId}
                    onChange={(e) => setFormData({ ...formData, productId: e.target.value })}
                    required
                  >
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.category?.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="erp-label">Pack Size</label>
                  <select
                    className="erp-select"
                    value={formData.packSize}
                    onChange={(e) => setFormData({ ...formData, packSize: e.target.value })}
                  >
                    <option value="20L">20L Drum</option>
                    <option value="10L">10L Bucket</option>
                    <option value="4L">4L Can</option>
                    <option value="1L">1L Pack</option>
                    <option value="40kg">40kg Bag</option>
                    <option value="20kg">20kg Bag</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Batch Number *</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. BATCH-26-X1"
                    value={formData.batchNumber}
                    onChange={(e) => setFormData({ ...formData, batchNumber: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <label className="erp-label">Quantity (Cans/Units) *</label>
                  <input
                    type="number"
                    className="erp-input"
                    value={formData.quantity}
                    onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                    required
                    min={1}
                  />
                </div>

                <div>
                  <label className="erp-label">Unit Cost (₹) *</label>
                  <input
                    type="number"
                    className="erp-input"
                    value={formData.unitPrice}
                    onChange={(e) => setFormData({ ...formData, unitPrice: e.target.value })}
                    required
                    min={0}
                  />
                </div>
              </div>

              {/* Live Tax Summary Card */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  padding: '12px 16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '13px'
                }}
              >
                <div>
                  <span style={{ color: 'var(--navy-500)' }}>Taxable: </span>
                  <strong>{formatINR(calcTaxable)}</strong>
                  <span style={{ color: 'var(--navy-500)', marginLeft: '12px' }}>GST (18%): </span>
                  <strong>{formatINR(calcTax)}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--navy-600)' }}>Grand Total: </span>
                  <strong style={{ fontSize: '16px', color: 'var(--primary)' }}>{formatINR(calcTotal)}</strong>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Immediate Paid Amount (₹)</label>
                  <input
                    type="number"
                    className="erp-input"
                    placeholder="0 if on credit"
                    value={formData.paidAmount}
                    onChange={(e) => setFormData({ ...formData, paidAmount: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-label">Inward Date</label>
                  <input
                    type="date"
                    className="erp-input"
                    value={formData.purchaseDate}
                    onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isSubmitting || suppliers.length === 0}
                >
                  {isSubmitting ? 'Recording...' : 'Confirm Inward & Increase Stock'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="erp-btn erp-btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
