import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Truck,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  Clock,
  CheckCheck,
  Building2,
  Warehouse
} from 'lucide-react';

export default function PurchaseOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [godowns, setGodowns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isConvertOpen, setIsConvertOpen] = useState(false);
  const [selectedPo, setSelectedPo] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Convert form
  const [convertForm, setConvertForm] = useState({
    supplierInvoiceNumber: '',
    godownId: ''
  });

  // Create form
  const [formData, setFormData] = useState({
    supplierId: '',
    expectedDeliveryDate: '',
    termsAndConditions: 'Delivery within 7 business days. Payment 30 days after GRN verification.',
    remarks: '',
    items: [{ productId: '', productName: '', packSize: '1 Ltr', quantity: 10, unitPrice: 0, gstRate: 18 }]
  });

  const fetchOrders = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/purchases/lifecycle/orders');
      if (res.success && Array.isArray(res.data)) {
        setOrders(res.data);
      }
    } catch (err) {
      console.error('Failed to load purchase orders:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDependencies = async () => {
    try {
      const [partiesRes, prodRes, godownRes] = await Promise.all([
        api.get('/parties'),
        api.get('/products'),
        api.get('/godowns')
      ]);

      if (partiesRes.success && Array.isArray(partiesRes.data)) {
        setSuppliers(partiesRes.data.filter((p) => p.partyType === 'SUPPLIER' || p.partyType === 'MANUFACTURER'));
      }
      if (prodRes.success && Array.isArray(prodRes.data)) {
        setProducts(prodRes.data);
      }
      if (godownRes.success && Array.isArray(godownRes.data)) {
        setGodowns(godownRes.data);
        if (godownRes.data.length > 0) {
          setConvertForm((prev) => ({ ...prev, godownId: godownRes.data[0]._id }));
        }
      }
    } catch (err) {
      console.error('Failed to load dependencies:', err);
    }
  };

  useEffect(() => {
    fetchOrders();
    fetchDependencies();
  }, []);

  const handleAddItem = () => {
    setFormData((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { productId: '', productName: '', packSize: '1 Ltr', quantity: 10, unitPrice: 0, gstRate: 18 }
      ]
    }));
  };

  const handleRemoveItem = (index) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }));
  };

  const handleItemProductChange = (index, productId) => {
    const prod = products.find((p) => p._id === productId);
    const updated = [...formData.items];
    if (prod) {
      updated[index].productId = prod._id;
      updated[index].productName = prod.name;
      updated[index].unitPrice = prod.costPrice || 0;
      updated[index].gstRate = prod.gstRate || 18;
    } else {
      updated[index].productId = '';
      updated[index].productName = '';
    }
    setFormData((prev) => ({ ...prev, items: updated }));
  };

  const handleItemFieldChange = (index, field, value) => {
    const updated = [...formData.items];
    updated[index][field] = value;
    setFormData((prev) => ({ ...prev, items: updated }));
  };

  const calculateTotals = () => {
    let sub = 0;
    let tax = 0;
    formData.items.forEach((item) => {
      const line = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);
      const lineTax = (line * (Number(item.gstRate) || 18)) / 100;
      sub += line;
      tax += lineTax;
    });
    return { subtotal: sub, totalTax: tax, grandTotal: sub + tax };
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/purchases/lifecycle/orders', formData);
      if (res.success) {
        setMessage(`Purchase Order ${res.data?.poNumber} generated successfully!`);
        setIsCreateOpen(false);
        setFormData({
          supplierId: '',
          expectedDeliveryDate: '',
          termsAndConditions: 'Delivery within 7 business days. Payment 30 days after GRN verification.',
          remarks: '',
          items: [{ productId: '', productName: '', packSize: '1 Ltr', quantity: 10, unitPrice: 0, gstRate: 18 }]
        });
        fetchOrders();
      } else {
        setError(res.message || 'Failed to generate purchase order');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConvertPo = async (e) => {
    e.preventDefault();
    if (!selectedPo) return;
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/purchases/lifecycle/orders/${selectedPo._id}/convert`, convertForm);
      if (res.success) {
        setMessage(`PO converted to Inward Purchase Bill ${res.data?.purchase?.purchaseNumber}. Stock & Accounts auto-updated!`);
        setIsConvertOpen(false);
        setSelectedPo(null);
        fetchOrders();
      } else {
        setError(res.message || 'Failed to convert PO');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Conversion error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = orders.filter(
    (o) =>
      o.poNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.supplierName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totals = calculateTotals();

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
            Purchase Orders (PO)
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Procurement management, supplier orders and 1-click Goods Receipt Note (GRN) inwarding
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> New Purchase Order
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
            placeholder="Search PO # or supplier..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="erp-input"
            style={{ paddingLeft: '36px', width: '100%' }}
          />
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading purchase orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <FileText size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No purchase orders recorded yet.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Order Date</th>
                  <th>Supplier</th>
                  <th>Items Ordered</th>
                  <th style={{ textAlign: 'right' }}>Subtotal</th>
                  <th style={{ textAlign: 'right' }}>Tax</th>
                  <th style={{ textAlign: 'right' }}>Grand Total</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((po) => {
                  const isCompleted = po.status === 'COMPLETED';
                  return (
                    <tr key={po._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{po.poNumber}</td>
                      <td>{new Date(po.orderDate).toLocaleDateString('en-IN')}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{po.supplierName}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          GSTIN: {po.supplierId?.gstin || 'Unregistered'}
                        </div>
                      </td>
                      <td>
                        <span className="erp-badge erp-badge-blue">
                          {po.items?.length || 0} line items
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>₹{po.subtotal?.toFixed(2)}</td>
                      <td style={{ textAlign: 'right' }}>₹{po.totalTax?.toFixed(2)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--navy-900)' }}>
                        ₹{po.grandTotal?.toFixed(2)}
                      </td>
                      <td>
                        {isCompleted ? (
                          <span className="erp-badge erp-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCheck size={12} /> INWARDED (GRN)
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-purple" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} /> CONFIRMED
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {!isCompleted && (
                          <button
                            onClick={() => {
                              setSelectedPo(po);
                              setIsConvertOpen(true);
                            }}
                            className="erp-btn-primary"
                            style={{
                              padding: '4px 10px',
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            <Truck size={13} /> Inward GRN
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Create PO */}
      {isCreateOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '850px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Generate New Purchase Order</h3>
              <button onClick={() => setIsCreateOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Select Supplier *</label>
                  <select
                    required
                    value={formData.supplierId}
                    onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">-- Choose Supplier --</option>
                    {suppliers.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name} ({s.phone || s.stateName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label">Expected Delivery Date</label>
                  <input
                    type="date"
                    value={formData.expectedDeliveryDate}
                    onChange={(e) => setFormData({ ...formData, expectedDeliveryDate: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              {/* Order Items */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="erp-label" style={{ margin: 0 }}>Materials / Products *</label>
                  <button
                    type="button"
                    onClick={handleAddItem}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--primary)',
                      fontSize: '12px',
                      cursor: 'pointer',
                      fontWeight: 600
                    }}
                  >
                    + Add Product Line
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {formData.items.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '3fr 1.5fr 1fr 1.5fr 1fr auto',
                        gap: '8px',
                        alignItems: 'center'
                      }}
                    >
                      <select
                        required
                        value={item.productId}
                        onChange={(e) => handleItemProductChange(idx, e.target.value)}
                        className="erp-input"
                      >
                        <option value="">-- Select Product --</option>
                        {products.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        placeholder="Pack Size (e.g. 20 Ltr)"
                        value={item.packSize}
                        onChange={(e) => handleItemFieldChange(idx, 'packSize', e.target.value)}
                        className="erp-input"
                      />

                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Qty"
                        value={item.quantity}
                        onChange={(e) => handleItemFieldChange(idx, 'quantity', Number(e.target.value))}
                        className="erp-input"
                      />

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        placeholder="Unit Cost (₹)"
                        value={item.unitPrice}
                        onChange={(e) => handleItemFieldChange(idx, 'unitPrice', Number(e.target.value))}
                        className="erp-input"
                      />

                      <select
                        value={item.gstRate}
                        onChange={(e) => handleItemFieldChange(idx, 'gstRate', Number(e.target.value))}
                        className="erp-input"
                      >
                        <option value="18">18% GST</option>
                        <option value="28">28% GST</option>
                        <option value="12">12% GST</option>
                        <option value="5">5% GST</option>
                        <option value="0">0% Excl</option>
                      </select>

                      {formData.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#dc2626',
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: '16px'
                          }}
                        >
                          &times;
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Summary */}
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
                  Subtotal: <strong>₹{totals.subtotal.toFixed(2)}</strong>
                </div>
                <div>
                  Estimated GST: <strong>₹{totals.totalTax.toFixed(2)}</strong>
                </div>
                <div style={{ color: 'var(--primary)', fontWeight: 700, fontSize: '15px' }}>
                  Grand Total: ₹{totals.grandTotal.toFixed(2)}
                </div>
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label className="erp-label">Payment & Delivery Terms</label>
                <input
                  type="text"
                  value={formData.termsAndConditions}
                  onChange={(e) => setFormData({ ...formData, termsAndConditions: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Creating...' : 'Create Purchase Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Inward PO to GRN */}
      {isConvertOpen && selectedPo && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '500px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Inward Purchase Bill & GRN from {selectedPo.poNumber}
              </h3>
              <button onClick={() => setIsConvertOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleConvertPo} className="erp-modal-body">
              <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginBottom: '16px' }}>
                Converting this PO will automatically create inward inventory batches, update supplier ledger balance (₹{selectedPo.grandTotal?.toFixed(2)}), and post a balanced double-entry Purchase voucher.
              </p>

              <div style={{ marginBottom: '14px' }}>
                <label className="erp-label">Supplier's Physical Invoice / Bill #</label>
                <input
                  type="text"
                  placeholder="e.g. INV-98765"
                  value={convertForm.supplierInvoiceNumber}
                  onChange={(e) => setConvertForm({ ...convertForm, supplierInvoiceNumber: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ marginBottom: '20px' }}>
                <label className="erp-label">Receiving Godown / Depot *</label>
                <select
                  required
                  value={convertForm.godownId}
                  onChange={(e) => setConvertForm({ ...convertForm, godownId: e.target.value })}
                  className="erp-input"
                >
                  {godowns.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name} ({g.code})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsConvertOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Inwarding...' : 'Confirm Inward & Post Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}