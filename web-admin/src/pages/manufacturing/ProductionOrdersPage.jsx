import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Cpu,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  Clock,
  CheckCheck,
  Warehouse
} from 'lucide-react';

export default function ProductionOrdersPage() {
  const [orders, setOrders] = useState([]);
  const [boms, setBoms] = useState([]);
  const [godowns, setGodowns] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCompleteOpen, setIsCompleteOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [actualQty, setActualQty] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    bomId: '',
    plannedQuantity: 1000,
    sourceGodownId: '',
    targetGodownId: '',
    scheduledDate: new Date().toISOString().slice(0, 10),
    remarks: ''
  });

  const fetchOrders = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/manufacturing/orders');
      if (res.success && Array.isArray(res.data)) {
        setOrders(res.data);
      }
    } catch (err) {
      console.error('Failed to load production orders:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDependencies = async () => {
    try {
      const [bomRes, godownRes] = await Promise.all([
        api.get('/manufacturing/bom'),
        api.get('/godowns')
      ]);

      if (bomRes.success && Array.isArray(bomRes.data)) {
        setBoms(bomRes.data);
        if (bomRes.data.length > 0 && !formData.bomId) {
          setFormData((prev) => ({
            ...prev,
            bomId: bomRes.data[0]._id,
            plannedQuantity: bomRes.data[0].outputQuantity || 1000
          }));
        }
      }
      if (godownRes.success && Array.isArray(godownRes.data)) {
        setGodowns(godownRes.data);
        if (godownRes.data.length > 0) {
          setFormData((prev) => ({
            ...prev,
            sourceGodownId: godownRes.data[0]._id,
            targetGodownId: godownRes.data[0]._id
          }));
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

  const handleCreateOrder = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/manufacturing/orders', formData);
      if (res.success) {
        setMessage(`Production Order ${res.data?.orderNumber} scheduled successfully!`);
        setIsCreateOpen(false);
        fetchOrders();
      } else {
        setError(res.message || 'Failed to schedule production order');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCompleteOrder = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/manufacturing/orders/${selectedOrder._id}/complete`, {
        producedQuantity: Number(actualQty)
      });
      if (res.success) {
        setMessage(
          `Production completed! Finished paint batch ${res.data?.producedBatchNumber} created and Stock Journal auto-posted.`
        );
        setIsCompleteOpen(false);
        setSelectedOrder(null);
        fetchOrders();
      } else {
        setError(res.message || 'Failed to complete production order');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Completion error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredOrders = orders.filter(
    (o) =>
      o.orderNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      o.finishedProductName?.toLowerCase().includes(searchTerm.toLowerCase())
  );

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
            Paint Manufacturing & Production Orders
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Batch production runs, automatic raw material batch deduction and Stock Journal voucher auto-posting
          </p>
        </div>
        <button
          onClick={() => setIsCreateOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> Schedule Production Run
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
            placeholder="Search order # or paint formulation..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="erp-input"
            style={{ paddingLeft: '36px', width: '100%' }}
          />
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading production orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Cpu size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No production orders scheduled yet.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Date</th>
                  <th>Formulation / BOM</th>
                  <th>Planned Qty</th>
                  <th>Produced Qty</th>
                  <th>Batch Number</th>
                  <th style={{ textAlign: 'right' }}>Total Cost</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((o) => {
                  const isCompleted = o.status === 'COMPLETED';
                  return (
                    <tr key={o._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{o.orderNumber}</td>
                      <td>{new Date(o.scheduledDate).toLocaleDateString('en-IN')}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{o.finishedProductName}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          BOM: {o.bomId?.bomCode || 'Formula'}
                        </div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{o.plannedQuantity}</td>
                      <td>
                        {isCompleted ? (
                          <span style={{ fontWeight: 700, color: '#059669' }}>
                            {o.producedQuantity}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--navy-400)' }}>Pending</span>
                        )}
                      </td>
                      <td>
                        {o.producedBatchNumber ? (
                          <span className="erp-badge erp-badge-purple">
                            {o.producedBatchNumber}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>
                        {o.totalCost > 0 ? `₹${o.totalCost.toFixed(2)}` : '-'}
                      </td>
                      <td>
                        {isCompleted ? (
                          <span className="erp-badge erp-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCheck size={12} /> COMPLETED
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} /> PLANNED
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {!isCompleted && (
                          <button
                            onClick={() => {
                              setSelectedOrder(o);
                              setActualQty(o.plannedQuantity);
                              setIsCompleteOpen(true);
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
                            <Cpu size={13} /> Complete Batch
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

      {/* Modal: Schedule Order */}
      {isCreateOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '600px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Schedule Production Run</h3>
              <button onClick={() => setIsCreateOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateOrder} className="erp-modal-body">
              <div style={{ marginBottom: '14px' }}>
                <label className="erp-label">Select Paint Formulation (BOM) *</label>
                <select
                  required
                  value={formData.bomId}
                  onChange={(e) => {
                    const b = boms.find((x) => x._id === e.target.value);
                    setFormData({
                      ...formData,
                      bomId: e.target.value,
                      plannedQuantity: b ? b.outputQuantity : formData.plannedQuantity
                    });
                  }}
                  className="erp-input"
                >
                  <option value="">-- Choose BOM --</option>
                  {boms.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.bomCode} - {b.name} ({b.outputQuantity} {b.outputUnit})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Planned Production Qty *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.plannedQuantity}
                    onChange={(e) => setFormData({ ...formData, plannedQuantity: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Scheduled Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.scheduledDate}
                    onChange={(e) => setFormData({ ...formData, scheduledDate: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Raw Material Source Godown</label>
                  <select
                    value={formData.sourceGodownId}
                    onChange={(e) => setFormData({ ...formData, sourceGodownId: e.target.value })}
                    className="erp-input"
                  >
                    {godowns.map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label">Finished Paint Target Godown</label>
                  <select
                    value={formData.targetGodownId}
                    onChange={(e) => setFormData({ ...formData, targetGodownId: e.target.value })}
                    className="erp-input"
                  >
                    {godowns.map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label className="erp-label">Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. High priority dealer batch"
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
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
                  disabled={isSubmitting || !formData.bomId}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Scheduling...' : 'Schedule Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Complete Batch */}
      {isCompleteOpen && selectedOrder && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '500px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Complete Production for {selectedOrder.orderNumber}
              </h3>
              <button onClick={() => setIsCompleteOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCompleteOrder} className="erp-modal-body">
              <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginBottom: '16px' }}>
                Completing this run will automatically consume raw material batches in accordance with the formulation recipe, create an active finished goods batch, and post a balanced double-entry Stock Journal voucher.
              </p>

              <div style={{ marginBottom: '20px' }}>
                <label className="erp-label">Actual Finished Paint Produced (Ltrs / Units) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={actualQty}
                  onChange={(e) => setActualQty(Number(e.target.value))}
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsCompleteOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Processing...' : 'Confirm Production & Post Stock Journal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}