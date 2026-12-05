import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Truck,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Boxes,
  Clock,
  CheckCheck
} from 'lucide-react';

export default function StockTransferPage() {
  const [transfers, setTransfers] = useState([]);
  const [godowns, setGodowns] = useState([]);
  const [availableBatches, setAvailableBatches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [receivingId, setReceivingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    sourceGodownId: '',
    destinationGodownId: '',
    items: [{ batchId: '', quantity: 1 }],
    transportDetails: {
      vehicleNumber: '',
      driverName: '',
      ewayBillNumber: ''
    },
    remarks: ''
  });

  const fetchTransfers = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/godowns/transfers/list');
      if (res.success && Array.isArray(res.data)) {
        setTransfers(res.data);
      }
    } catch (err) {
      console.error('Failed to load transfers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchGodowns = async () => {
    try {
      const res = await api.get('/godowns');
      if (res.success && Array.isArray(res.data)) {
        setGodowns(res.data);
      }
    } catch (err) {
      console.error('Failed to load godowns:', err);
    }
  };

  // Fetch batches when source godown changes
  const handleSourceGodownChange = async (sourceId) => {
    setFormData((prev) => ({
      ...prev,
      sourceGodownId: sourceId,
      items: [{ batchId: '', quantity: 1 }]
    }));
    if (!sourceId) {
      setAvailableBatches([]);
      return;
    }
    try {
      const res = await api.get(`/godowns/${sourceId}/stock`);
      if (res.success && Array.isArray(res.data?.batches)) {
        setAvailableBatches(res.data.batches);
      }
    } catch (err) {
      console.error('Failed to load source godown batches:', err);
    }
  };

  useEffect(() => {
    fetchTransfers();
    fetchGodowns();
  }, []);

  const handleAddItemRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [...prev.items, { batchId: '', quantity: 1 }]
    }));
  };

  const handleRemoveItemRow = (index) => {
    setFormData((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }));
  };

  const handleItemChange = (index, field, value) => {
    const updated = [...formData.items];
    updated[index][field] = value;
    setFormData((prev) => ({ ...prev, items: updated }));
  };

  const handleCreateTransfer = async (e) => {
    e.preventDefault();
    if (formData.sourceGodownId === formData.destinationGodownId) {
      setError('Source and Destination Godowns must be different');
      return;
    }
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/godowns/transfers', formData);
      if (res.success) {
        setMessage('Inter-Godown Stock Transfer dispatched successfully!');
        setIsModalOpen(false);
        setFormData({
          sourceGodownId: '',
          destinationGodownId: '',
          items: [{ batchId: '', quantity: 1 }],
          transportDetails: { vehicleNumber: '', driverName: '', ewayBillNumber: '' },
          remarks: ''
        });
        fetchTransfers();
      } else {
        setError(res.message || 'Failed to dispatch stock transfer');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReceiveTransfer = async (transferId) => {
    setReceivingId(transferId);
    setMessage('');
    setError('');

    try {
      const res = await api.post(`/godowns/transfers/${transferId}/receive`);
      if (res.success) {
        setMessage('Transfer received and inventory safely credited to destination godown!');
        fetchTransfers();
      } else {
        setError(res.message || 'Failed to receive transfer');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Error receiving transfer');
    } finally {
      setReceivingId(null);
    }
  };

  const filteredTransfers = transfers.filter(
    (t) =>
      t.transferNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.sourceGodown?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.destinationGodown?.name?.toLowerCase().includes(searchTerm.toLowerCase())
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
            Inter-Godown Stock Transfers
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Dispatch and receive stock across branch depots, warehouses and retail outlets
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> New Stock Transfer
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
              transform: 'translateY(-50)',
              color: 'var(--navy-400)'
            }}
          />
          <input
            type="text"
            placeholder="Search transfer # or godown..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="erp-input"
            style={{ paddingLeft: '36px', width: '100%' }}
          />
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading stock transfers...
          </div>
        ) : filteredTransfers.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Truck size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No inter-godown stock transfers recorded yet.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Transfer #</th>
                  <th>Date</th>
                  <th>Route (From &rarr; To)</th>
                  <th>Items / Batches</th>
                  <th>Transport / Vehicle</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransfers.map((t) => {
                  const isReceived = t.status === 'RECEIVED';
                  return (
                    <tr key={t._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                        {t.transferNumber}
                      </td>
                      <td>{new Date(t.transferDate || t.createdAt).toLocaleDateString('en-IN')}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: 500 }}>{t.sourceGodown?.name || 'Main Depot'}</span>
                          <ArrowRight size={14} style={{ color: 'var(--navy-400)' }} />
                          <span style={{ fontWeight: 600, color: 'var(--primary)' }}>
                            {t.destinationGodown?.name || 'Destination Depot'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '12px' }}>
                          {t.items?.map((item, idx) => (
                            <div key={idx}>
                              {item.product?.name || 'Product'} (Batch: {item.batchNumber}) &times;{' '}
                              <strong>{item.quantity}</strong>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '12px' }}>
                          {t.transportDetails?.vehicleNumber ? (
                            <div>Veh: {t.transportDetails.vehicleNumber}</div>
                          ) : (
                            <div style={{ color: 'var(--navy-400)' }}>Direct Transfer</div>
                          )}
                          {t.transportDetails?.ewayBillNumber && (
                            <div style={{ color: 'var(--navy-500)' }}>
                              E-Way: {t.transportDetails.ewayBillNumber}
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        {isReceived ? (
                          <span className="erp-badge erp-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCheck size={12} /> RECEIVED
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={12} /> IN TRANSIT
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {!isReceived && (
                          <button
                            onClick={() => handleReceiveTransfer(t._id)}
                            disabled={receivingId === t._id}
                            className="erp-btn-primary"
                            style={{
                              padding: '4px 10px',
                              fontSize: '12px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            <CheckCircle2 size={13} />
                            {receivingId === t._id ? 'Receiving...' : 'Mark Received'}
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

      {/* Modal: New Stock Transfer */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '650px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Dispatch Stock to Another Godown</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateTransfer} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">From Godown (Source) *</label>
                  <select
                    required
                    value={formData.sourceGodownId}
                    onChange={(e) => handleSourceGodownChange(e.target.value)}
                    className="erp-input"
                  >
                    <option value="">-- Select Source Godown --</option>
                    {godowns.map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name} ({g.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label">To Godown (Destination) *</label>
                  <select
                    required
                    value={formData.destinationGodownId}
                    onChange={(e) => setFormData({ ...formData, destinationGodownId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">-- Select Destination Godown --</option>
                    {godowns
                      .filter((g) => g._id !== formData.sourceGodownId)
                      .map((g) => (
                        <option key={g._id} value={g._id}>
                          {g.name} ({g.code})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Batches Table */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="erp-label" style={{ margin: 0 }}>Transfer Items & Batches *</label>
                  {formData.sourceGodownId && (
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--primary)',
                        fontSize: '12px',
                        cursor: 'pointer',
                        fontWeight: 600
                      }}
                    >
                      + Add Item
                    </button>
                  )}
                </div>

                {!formData.sourceGodownId ? (
                  <div style={{ padding: '16px', backgroundColor: '#f8fafc', borderRadius: '6px', fontSize: '13px', color: 'var(--navy-500)', textAlign: 'center' }}>
                    Select a Source Godown first to view available batches
                  </div>
                ) : availableBatches.length === 0 ? (
                  <div style={{ padding: '16px', backgroundColor: '#fef2f2', borderRadius: '6px', fontSize: '13px', color: '#dc2626', textAlign: 'center' }}>
                    No stock batches found in the selected source godown.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {formData.items.map((row, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '3fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                        <select
                          required
                          value={row.batchId}
                          onChange={(e) => handleItemChange(idx, 'batchId', e.target.value)}
                          className="erp-input"
                        >
                          <option value="">-- Select Batch to Dispatch --</option>
                          {availableBatches.map((b) => (
                            <option key={b._id} value={b._id}>
                              {b.product?.name || 'Item'} (Batch: {b.batchNumber} - Avail: {b.quantity})
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          required
                          placeholder="Qty"
                          value={row.quantity}
                          onChange={(e) => handleItemChange(idx, 'quantity', Number(e.target.value))}
                          className="erp-input"
                        />
                        {formData.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItemRow(idx)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#dc2626',
                              cursor: 'pointer',
                              fontWeight: 700,
                              fontSize: '16px',
                              padding: '0 6px'
                            }}
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Vehicle & Logistics Details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Vehicle #</label>
                  <input
                    type="text"
                    placeholder="MH-12-AB-1234"
                    value={formData.transportDetails.vehicleNumber}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        transportDetails: { ...formData.transportDetails, vehicleNumber: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Driver Name</label>
                  <input
                    type="text"
                    placeholder="Driver Name"
                    value={formData.transportDetails.driverName}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        transportDetails: { ...formData.transportDetails, driverName: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">E-Way Bill #</label>
                  <input
                    type="text"
                    placeholder="12-digit E-Way"
                    value={formData.transportDetails.ewayBillNumber}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        transportDetails: { ...formData.transportDetails, ewayBillNumber: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label className="erp-label">Transfer Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. Urgent stock requisition for dealer order"
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                  className="erp-input"
                />
              </div>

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
                  disabled={isSubmitting || availableBatches.length === 0}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Dispatching...' : 'Dispatch Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}