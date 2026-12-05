import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Boxes,
  AlertTriangle,
  ArrowUpDown,
  Search,
  CheckCircle2,
  AlertCircle,
  Warehouse,
  History
} from 'lucide-react';

export default function InventoryPage() {
  const [batches, setBatches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [lowStockFilter, setLowStockFilter] = useState(false);

  // Stock adjustment modal
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [adjustQty, setAdjustQty] = useState(0);
  const [adjustReason, setAdjustReason] = useState('Physical Stock Audit Count');

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchInventory = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (lowStockFilter) params.lowStock = 'true';
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/inventory', { params });
      if (res.success && Array.isArray(res.data)) {
        setBatches(res.data);
      }
    } catch (err) {
      console.error('Failed to load inventory batches:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInventory();
  }, [lowStockFilter]);

  const handleOpenAdjust = (batch) => {
    setSelectedBatch(batch);
    setAdjustQty(0);
    setAdjustReason('Stock Audit Reconciliation');
    setIsAdjustModalOpen(true);
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!selectedBatch || adjustQty === 0) return;

    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const res = await api.post('/inventory/adjust', {
        batchId: selectedBatch._id,
        adjustmentQuantity: Number(adjustQty),
        reason: adjustReason
      });

      if (res.success) {
        setMessage(res.message || 'Stock successfully adjusted');
        setIsAdjustModalOpen(false);
        fetchInventory();
      }
    } catch (err) {
      setError(err.message || 'Stock adjustment failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const lowStockCount = batches.filter((b) => b.availableQuantity <= 5).length;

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
            Inventory Batches & Warehouse Stock
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Real-time container tracking, batch-level shelf life, and tinting base availability
          </p>
        </div>

        <button
          onClick={() => setLowStockFilter(!lowStockFilter)}
          className={`erp-btn ${lowStockFilter ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
        >
          <AlertTriangle size={16} />
          {lowStockFilter ? 'Showing Low Stock Only' : `Filter Low Stock (${lowStockCount})`}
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

      {/* Low Stock Alert Box */}
      {lowStockCount > 0 && !lowStockFilter && (
        <div
          style={{
            padding: '14px 18px',
            backgroundColor: 'var(--warning-bg)',
            border: '1px solid #fde68a',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AlertTriangle size={20} color="var(--warning)" />
            <div>
              <strong style={{ color: '#92400e', fontSize: '14px' }}>
                Low Stock Threshold Reached on {lowStockCount} Batch{lowStockCount > 1 ? 'es' : ''}
              </strong>
              <div style={{ fontSize: '12px', color: '#b45309' }}>
                Stock levels are below 5 containers. Consider creating a Purchase Inward (GRN) to avoid stockouts.
              </div>
            </div>
          </div>
          <button
            onClick={() => setLowStockFilter(true)}
            className="erp-btn erp-btn-secondary"
            style={{ fontSize: '12px', padding: '6px 12px' }}
          >
            Review Items
          </button>
        </div>
      )}

      {/* Search Input */}
      <div className="erp-card" style={{ padding: '12px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            className="erp-input"
            placeholder="Search by batch number (e.g. BATCH-26-R01)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button onClick={fetchInventory} className="erp-btn erp-btn-secondary">
            <Search size={16} /> Filter
          </button>
        </div>
      </div>

      {/* Batches Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Batch Number</th>
              <th>Product & Pack Size</th>
              <th>Available Units</th>
              <th>Location</th>
              <th>Unit Cost</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading stock batches...
                </td>
              </tr>
            ) : batches.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No inventory batches found. Record an Inward Purchase (GRN) to register batch stock.
                </td>
              </tr>
            ) : (
              batches.map((b) => (
                <tr key={b._id}>
                  <td>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                      {b.batchNumber}
                    </strong>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                      MFG: {new Date(b.mfgDate).toLocaleDateString()}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{b.productId?.name}</div>
                    <span className="erp-badge erp-badge-blue">{b.packSize}</span>
                  </td>
                  <td>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 700,
                        color: b.availableQuantity <= 5 ? 'var(--danger)' : 'var(--navy-900)'
                      }}
                    >
                      {b.availableQuantity} Cans/Units
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>Total Initial: {b.quantity}</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px' }}>
                      <Warehouse size={14} color="var(--navy-500)" />
                      <span>{b.location || 'Main Storage'}</span>
                    </div>
                  </td>
                  <td>
                    <strong>₹{b.unitCost}</strong>
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        b.status === 'ACTIVE' && b.availableQuantity > 5
                          ? 'erp-badge-green'
                          : b.availableQuantity <= 5 && b.availableQuantity > 0
                          ? 'erp-badge-amber'
                          : 'erp-badge-red'
                      }`}
                    >
                      {b.availableQuantity <= 5 && b.availableQuantity > 0 ? 'LOW STOCK' : b.status}
                    </span>
                  </td>
                  <td>
                    <button
                      onClick={() => handleOpenAdjust(b)}
                      className="erp-btn erp-btn-secondary"
                      style={{ fontSize: '12px', padding: '5px 10px' }}
                    >
                      <ArrowUpDown size={13} /> Adjust Stock
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Adjust Stock Modal */}
      {isAdjustModalOpen && selectedBatch && (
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
          <div className="erp-card" style={{ width: '100%', maxWidth: '480px', backgroundColor: '#ffffff' }}>
            <div className="erp-card-header">
              <div className="erp-card-title">Adjust Inventory Stock</div>
              <button
                type="button"
                onClick={() => setIsAdjustModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAdjustSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="erp-label">Batch</label>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-900)' }}>
                  {selectedBatch.productId?.name} ({selectedBatch.packSize})
                </div>
                <div style={{ fontSize: '12px', fontFamily: 'var(--font-mono)', color: 'var(--navy-500)' }}>
                  Batch #{selectedBatch.batchNumber} • Current Available: <strong>{selectedBatch.availableQuantity}</strong>
                </div>
              </div>

              <div>
                <label className="erp-label">Quantity Adjustment (+ to add, - to deduct) *</label>
                <input
                  type="number"
                  className="erp-input"
                  placeholder="e.g. +5 or -2"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  required
                />
                <span style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px', display: 'block' }}>
                  Resulting available stock will be:{' '}
                  <strong>{selectedBatch.availableQuantity + Number(adjustQty || 0)} units</strong>
                </span>
              </div>

              <div>
                <label className="erp-label">Reason / Reference Note</label>
                <select
                  className="erp-select"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                >
                  <option value="Physical Stock Audit Reconciliation">Physical Stock Audit Reconciliation</option>
                  <option value="Damaged Can / Leakage Write-off">Damaged Can / Leakage Write-off</option>
                  <option value="Dispenser Machine Tinting Usage">Dispenser Machine Tinting Usage</option>
                  <option value="Sample / Marketing Display Consumption">Sample / Marketing Display Consumption</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isSubmitting || adjustQty === 0}
                >
                  {isSubmitting ? 'Updating...' : 'Confirm Stock Adjustment'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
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
