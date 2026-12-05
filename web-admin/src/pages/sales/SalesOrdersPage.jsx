import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  ShoppingBag,
  Plus,
  Search,
  CheckCircle,
  Truck,
  RefreshCw,
  Loader2,
  Trash2,
  Calendar
} from 'lucide-react';

export default function SalesOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [parties, setParties] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [expectedDate, setExpectedDate] = useState(
    new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0]
  );
  const [advancePaid, setAdvancePaid] = useState('0');
  const [items, setItems] = useState([
    { productId: '', productName: '', packSize: '20L', quantity: 1, unitPrice: 0, gstRate: 18 }
  ]);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchOrders();
    fetchDropdowns();
  }, []);

  const fetchOrders = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/sales/orders', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setOrders(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load sales orders');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDropdowns = async () => {
    try {
      const token = localStorage.getItem('erp_token');
      const [partiesRes, productsRes] = await Promise.all([
        axios.get('/api/v1/parties', { headers: { Authorization: `Bearer ${token}` } }),
        axios.get('/api/v1/products', { headers: { Authorization: `Bearer ${token}` } })
      ]);
      setParties(partiesRes.data.data || []);
      setProducts(productsRes.data.data || []);
    } catch (err) {
      console.error('Failed to load dropdowns:', err);
    }
  };

  const handleAddItemRow = () => {
    setItems([
      ...items,
      { productId: '', productName: '', packSize: '20L', quantity: 1, unitPrice: 0, gstRate: 18 }
    ]);
  };

  const handleRemoveItemRow = (idx) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== idx));
  };

  const handleItemChange = (idx, field, value) => {
    const updated = [...items];
    updated[idx][field] = value;
    if (field === 'productId') {
      const prod = products.find((p) => p._id === value);
      if (prod) {
        updated[idx].productName = prod.name;
        const pack = prod.packSizes?.[0];
        if (pack) {
          updated[idx].packSize = pack.size;
          updated[idx].unitPrice = pack.dealerPrice || pack.retailPrice || 0;
        }
      }
    }
    setItems(updated);
  };

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = localStorage.getItem('erp_token');
      const payload = {
        partyId: selectedPartyId,
        expectedDeliveryDate: expectedDate,
        advancePaid: parseFloat(advancePaid) || 0,
        items,
        notes
      };

      await axios.post('/api/v1/sales/orders', payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setSuccess('Sales order created successfully');
      setShowModal(false);
      fetchOrders();
      setItems([{ productId: '', productName: '', packSize: '20L', quantity: 1, unitPrice: 0, gstRate: 18 }]);
      setSelectedPartyId('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create sales order');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = orders.filter((o) => {
    const s = searchQuery.toLowerCase();
    return (
      o.orderNumber?.toLowerCase().includes(s) ||
      o.customerDetails?.name?.toLowerCase().includes(s)
    );
  });

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Customer Sales Orders</h1>
          <p className="erp-page-subtitle">
            Book delivery orders, schedule dispatches, and track advance payments
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn erp-btn-secondary" onClick={fetchOrders}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="erp-btn erp-btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> New Sales Order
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
            placeholder="Search orders by number, customer..."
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
            Loading sales orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <ShoppingBag size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No sales orders found</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>Click "New Sales Order" to book incoming customer orders</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Order Number</th>
                <th>Customer / Firm</th>
                <th>Order Date</th>
                <th>Expected Delivery</th>
                <th>Items</th>
                <th style={{ textAlign: 'right' }}>Grand Total</th>
                <th style={{ textAlign: 'right' }}>Advance Paid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => (
                <tr key={o._id}>
                  <td>
                    <span style={{ fontWeight: 800, fontFamily: 'monospace', color: 'var(--navy-900)' }}>
                      {o.orderNumber}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{o.customerDetails?.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{o.customerDetails?.phone || 'No phone'}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', color: 'var(--navy-800)' }}>{new Date(o.orderDate).toLocaleDateString()}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: '12px', color: 'var(--navy-600)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Calendar size={12} /> {o.expectedDeliveryDate ? new Date(o.expectedDeliveryDate).toLocaleDateString() : '—'}
                    </div>
                  </td>
                  <td>
                    <span className="erp-badge" style={{ backgroundColor: 'var(--slate-100)', color: 'var(--slate-700)' }}>
                      {o.items?.length || 0} Products
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: 'monospace', fontSize: '14px', color: 'var(--navy-900)' }}>
                    ₹{o.grandTotal?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600, fontFamily: 'monospace', fontSize: '13px', color: 'var(--green-700)' }}>
                    ₹{(o.advancePaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td>
                    <span className={`erp-badge ${o.status === 'CONFIRMED' ? 'erp-badge-blue' : o.status === 'DISPATCHED' ? 'erp-badge-green' : 'erp-badge-amber'}`}>
                      {o.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Order Modal */}
      {showModal && (
        <div className="erp-modal-overlay">
          <div className="erp-modal-card" style={{ maxWidth: '820px' }}>
            <div className="erp-modal-header">
              <h2 className="erp-modal-title">Book Customer Sales Order</h2>
              <button className="erp-modal-close" onClick={() => setShowModal(false)}>
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateOrder} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px 140px', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">Customer / Party *</label>
                  <select
                    required
                    className="erp-input"
                    value={selectedPartyId}
                    onChange={(e) => setSelectedPartyId(e.target.value)}
                  >
                    <option value="">Select Customer...</option>
                    {parties.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.partyType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-form-label">Expected Delivery Date</label>
                  <input
                    type="date"
                    className="erp-input"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="erp-form-label">Advance Paid (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    className="erp-input"
                    value={advancePaid}
                    onChange={(e) => setAdvancePaid(e.target.value)}
                  />
                </div>
              </div>

              {/* Items */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-900)' }}>
                    Ordered Products
                  </span>
                  <button type="button" className="erp-btn erp-btn-secondary" style={{ fontSize: '11px', padding: '4px 8px' }} onClick={handleAddItemRow}>
                    <Plus size={12} /> Add Item
                  </button>
                </div>

                <div style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden' }}>
                  <table className="erp-table" style={{ margin: 0 }}>
                    <thead>
                      <tr style={{ backgroundColor: 'var(--navy-50)' }}>
                        <th>Product</th>
                        <th style={{ width: '90px' }}>Pack</th>
                        <th style={{ width: '90px' }}>Qty</th>
                        <th style={{ width: '120px' }}>Unit Rate (₹)</th>
                        <th style={{ width: '80px' }}>GST %</th>
                        <th style={{ width: '30px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it, idx) => (
                        <tr key={idx}>
                          <td>
                            <select
                              required
                              className="erp-input"
                              value={it.productId}
                              onChange={(e) => handleItemChange(idx, 'productId', e.target.value)}
                            >
                              <option value="">Select Product...</option>
                              {products.map((p) => (
                                <option key={p._id} value={p._id}>
                                  {p.name} ({p.category})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="text"
                              className="erp-input"
                              value={it.packSize}
                              onChange={(e) => handleItemChange(idx, 'packSize', e.target.value)}
                              placeholder="20L"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="1"
                              className="erp-input"
                              value={it.quantity}
                              onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.01"
                              className="erp-input"
                              value={it.unitPrice}
                              onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                            />
                          </td>
                          <td>
                            <select
                              className="erp-input"
                              value={it.gstRate}
                              onChange={(e) => handleItemChange(idx, 'gstRate', e.target.value)}
                            >
                              <option value="18">18%</option>
                              <option value="28">28%</option>
                              <option value="12">12%</option>
                              <option value="5">5%</option>
                            </select>
                          </td>
                          <td>
                            {items.length > 1 && (
                              <button
                                type="button"
                                style={{ background: 'none', border: 'none', color: 'var(--red-500)', cursor: 'pointer' }}
                                onClick={() => handleRemoveItemRow(idx)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <label className="erp-form-label">Order Notes / Delivery Instructions</label>
                <textarea
                  className="erp-input"
                  rows={2}
                  placeholder="Transport instructions, site delivery..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="erp-modal-footer">
                <button type="button" className="erp-btn erp-btn-secondary" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Booking...' : 'Book Sales Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
