import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Warehouse,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  MapPin,
  TrendingUp,
  Boxes
} from 'lucide-react';

export default function GodownsPage() {
  const [godowns, setGodowns] = useState([]);
  const [selectedGodown, setSelectedGodown] = useState(null);
  const [godownStock, setGodownStock] = useState([]);
  const [valuationData, setValuationData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isStockLoading, setIsStockLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    capacity: 10000,
    isDefault: false,
    address: {
      street: '',
      city: '',
      state: '',
      pincode: ''
    }
  });

  const fetchGodowns = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/godowns');
      if (res.success && Array.isArray(res.data)) {
        setGodowns(res.data);
        if (res.data.length > 0 && !selectedGodown) {
          setSelectedGodown(res.data[0]);
        }
      }
    } catch (err) {
      console.error('Failed to load godowns:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchValuation = async () => {
    try {
      const res = await api.get('/godowns/valuation');
      if (res.success) {
        setValuationData(res.data);
      }
    } catch (err) {
      console.error('Failed to load stock valuation:', err);
    }
  };

  const fetchGodownStock = async (godownId) => {
    if (!godownId) return;
    setIsStockLoading(true);
    try {
      const res = await api.get(`/godowns/${godownId}/stock`);
      if (res.success) {
        setGodownStock(res.data?.batches || []);
      }
    } catch (err) {
      console.error('Failed to load godown stock:', err);
    } finally {
      setIsStockLoading(false);
    }
  };

  useEffect(() => {
    fetchGodowns();
    fetchValuation();
  }, []);

  useEffect(() => {
    if (selectedGodown?._id) {
      fetchGodownStock(selectedGodown._id);
    }
  }, [selectedGodown]);

  const handleCreateGodown = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/godowns', formData);
      if (res.success) {
        setMessage('Godown/Warehouse created successfully!');
        setIsModalOpen(false);
        setFormData({
          name: '',
          code: '',
          capacity: 10000,
          isDefault: false,
          address: { street: '', city: '', state: '', pincode: '' }
        });
        fetchGodowns();
        fetchValuation();
      } else {
        setError(res.message || 'Failed to create godown');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredGodowns = godowns.filter(
    (g) =>
      g.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      g.code.toLowerCase().includes(searchTerm.toLowerCase())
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
            Godowns & Warehouses
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Multi-location stock management, depot-level inventory tracking and real-time valuation
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> Add New Godown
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

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: '16px',
          marginBottom: '24px'
        }}
      >
        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                color: '#2563eb'
              }}
            >
              <Warehouse size={22} />
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
                ACTIVE GODOWNS
              </div>
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--navy-900)' }}>
                {godowns.length} Locations
              </div>
            </div>
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                color: '#059669'
              }}
            >
              <Boxes size={22} />
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
                TOTAL UNITS ON HAND
              </div>
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--navy-900)' }}>
                {valuationData?.totalUnits?.toLocaleString('en-IN') || 0} Units
              </div>
            </div>
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                padding: '12px',
                borderRadius: '8px',
                backgroundColor: 'rgba(245, 158, 11, 0.1)',
                color: '#d97706'
              }}
            >
              <TrendingUp size={22} />
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
                ESTIMATED STOCK VALUATION
              </div>
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--navy-900)' }}>
                ₹{valuationData?.totalValuation?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Godowns List (Left) + Selected Godown Batches (Right) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '20px' }}>
        {/* Left: Godown List */}
        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ marginBottom: '16px', position: 'relative' }}>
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
              placeholder="Search godowns..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="erp-input"
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>

          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
              Loading godowns...
            </div>
          ) : filteredGodowns.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
              No godowns found
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredGodowns.map((g) => {
                const isSelected = selectedGodown?._id === g._id;
                return (
                  <div
                    key={g._id}
                    onClick={() => setSelectedGodown(g)}
                    style={{
                      padding: '14px',
                      borderRadius: '8px',
                      border: isSelected ? '2px solid var(--primary)' : '1px solid var(--navy-200)',
                      backgroundColor: isSelected ? 'rgba(59, 130, 246, 0.05)' : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{g.name}</span>
                      <span className="erp-badge erp-badge-blue">{g.code}</span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontSize: '12px',
                        color: 'var(--navy-500)',
                        marginTop: '6px'
                      }}
                    >
                      <MapPin size={13} />
                      {g.address?.city || 'HQ'}, {g.address?.state || 'Local'}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginTop: '8px',
                        fontSize: '11px',
                        color: 'var(--navy-600)'
                      }}
                    >
                      <span>Capacity: {g.capacity?.toLocaleString('en-IN')} units</span>
                      {g.isDefault && (
                        <span style={{ color: '#059669', fontWeight: 600 }}>Default Central Depot</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Godown Inventory Details */}
        <div className="erp-card" style={{ padding: '20px' }}>
          {selectedGodown ? (
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                  borderBottom: '1px solid var(--navy-100)',
                  paddingBottom: '12px'
                }}
              >
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--navy-900)' }}>
                    {selectedGodown.name} Stock Batches
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                    Location Code: {selectedGodown.code} | Max Capacity: {selectedGodown.capacity?.toLocaleString('en-IN')} units
                  </p>
                </div>
                <span className="erp-badge erp-badge-green">
                  {godownStock.length} Active Batches
                </span>
              </div>

              {isStockLoading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  Loading stock batches in {selectedGodown.name}...
                </div>
              ) : godownStock.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  <Package size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
                  <p>No inventory batches currently allocated in this godown.</p>
                </div>
              ) : (
                <div className="erp-table-container">
                  <table className="erp-table">
                    <thead>
                      <tr>
                        <th>Batch #</th>
                        <th>Product</th>
                        <th>Mfg Date</th>
                        <th>Exp Date</th>
                        <th style={{ textAlign: 'right' }}>Cost Price</th>
                        <th style={{ textAlign: 'right' }}>MRP</th>
                        <th style={{ textAlign: 'right' }}>Stock Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {godownStock.map((batch) => (
                        <tr key={batch._id}>
                          <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                            {batch.batchNumber}
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{batch.product?.name || 'General Product'}</div>
                            <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                              SKU: {batch.product?.sku || 'N/A'}
                            </div>
                          </td>
                          <td>{batch.manufacturingDate ? new Date(batch.manufacturingDate).toLocaleDateString('en-IN') : '-'}</td>
                          <td>{batch.expiryDate ? new Date(batch.expiryDate).toLocaleDateString('en-IN') : '-'}</td>
                          <td style={{ textAlign: 'right' }}>₹{(batch.costPrice || 0).toFixed(2)}</td>
                          <td style={{ textAlign: 'right' }}>₹{(batch.mrp || 0).toFixed(2)}</td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: batch.quantity <= 10 ? '#dc2626' : 'var(--navy-900)' }}>
                            {batch.quantity}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '60px', color: 'var(--navy-500)' }}>
              Select a godown from the left list to view stock details
            </div>
          )}
        </div>
      </div>

      {/* Modal: Add Godown */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '500px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Add New Godown / Depot</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateGodown} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Godown Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Pune Central Depot"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="GD-02"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Storage Capacity (Units)</label>
                <input
                  type="number"
                  value={formData.capacity}
                  onChange={(e) => setFormData({ ...formData, capacity: Number(e.target.value) })}
                  className="erp-input"
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Street Address</label>
                <input
                  type="text"
                  placeholder="Plot No, Industrial Area"
                  value={formData.address.street}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      address: { ...formData.address, street: e.target.value }
                    })
                  }
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">City</label>
                  <input
                    type="text"
                    value={formData.address.city}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, city: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">State</label>
                  <input
                    type="text"
                    value={formData.address.state}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, state: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Pincode</label>
                  <input
                    type="text"
                    value={formData.address.pincode}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, pincode: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
                <input
                  type="checkbox"
                  id="isDefaultGodown"
                  checked={formData.isDefault}
                  onChange={(e) => setFormData({ ...formData, isDefault: e.target.checked })}
                />
                <label htmlFor="isDefaultGodown" style={{ fontSize: '13px', color: 'var(--navy-700)', cursor: 'pointer' }}>
                  Set as Default Central Depot for incoming purchases
                </label>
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
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Saving...' : 'Create Godown'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}