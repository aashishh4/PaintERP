import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Layers,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Package,
  Cpu,
  TrendingUp,
  Boxes
} from 'lucide-react';

export default function BomPage() {
  const [boms, setBoms] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    bomCode: '',
    finishedProductId: '',
    outputQuantity: 1000,
    outputUnit: 'LTR',
    rawMaterials: [
      { productId: '', productName: '', quantity: 250, unit: 'KGS', unitCost: 220, wastagePercentage: 2 }
    ],
    additionalExpenses: [
      { name: 'Machine Electricity & Power', cost: 1200 },
      { name: 'Labor & Filling Overheads', cost: 1800 }
    ],
    remarks: ''
  });

  const fetchBoms = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/manufacturing/bom');
      if (res.success && Array.isArray(res.data)) {
        setBoms(res.data);
      }
    } catch (err) {
      console.error('Failed to load BOMs:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      const res = await api.get('/products');
      if (res.success && Array.isArray(res.data)) {
        setProducts(res.data);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
    }
  };

  useEffect(() => {
    fetchBoms();
    fetchProducts();
  }, []);

  const handleAddMaterialRow = () => {
    setFormData((prev) => ({
      ...prev,
      rawMaterials: [
        ...prev.rawMaterials,
        { productId: '', productName: '', quantity: 50, unit: 'KGS', unitCost: 100, wastagePercentage: 0 }
      ]
    }));
  };

  const handleRemoveMaterialRow = (index) => {
    setFormData((prev) => ({
      ...prev,
      rawMaterials: prev.rawMaterials.filter((_, i) => i !== index)
    }));
  };

  const handleMaterialProductSelect = (index, productId) => {
    const prod = products.find((p) => p._id === productId);
    const updated = [...formData.rawMaterials];
    if (prod) {
      updated[index].productId = prod._id;
      updated[index].productName = prod.name;
      updated[index].unitCost = prod.costPrice || 0;
      updated[index].unit = prod.unit || 'KGS';
    } else {
      updated[index].productId = '';
      updated[index].productName = '';
    }
    setFormData((prev) => ({ ...prev, rawMaterials: updated }));
  };

  const handleMaterialFieldChange = (index, field, value) => {
    const updated = [...formData.rawMaterials];
    updated[index][field] = value;
    setFormData((prev) => ({ ...prev, rawMaterials: updated }));
  };

  const calculateBomSummary = () => {
    let rawCost = 0;
    formData.rawMaterials.forEach((rm) => {
      const qty = Number(rm.quantity) || 0;
      const cost = Number(rm.unitCost) || 0;
      const waste = Number(rm.wastagePercentage) || 0;
      rawCost += qty * (1 + waste / 100) * cost;
    });

    let addCost = 0;
    formData.additionalExpenses.forEach((exp) => {
      addCost += Number(exp.cost) || 0;
    });

    const total = rawCost + addCost;
    const perUnit = formData.outputQuantity > 0 ? total / formData.outputQuantity : 0;

    return { rawCost, addCost, total, perUnit };
  };

  const handleCreateBom = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/manufacturing/bom', formData);
      if (res.success) {
        setMessage(`BOM Formulation ${res.data?.bomCode} created successfully!`);
        setIsModalOpen(false);
        setFormData({
          name: '',
          bomCode: '',
          finishedProductId: '',
          outputQuantity: 1000,
          outputUnit: 'LTR',
          rawMaterials: [
            { productId: '', productName: '', quantity: 250, unit: 'KGS', unitCost: 220, wastagePercentage: 2 }
          ],
          additionalExpenses: [
            { name: 'Machine Electricity & Power', cost: 1200 },
            { name: 'Labor & Filling Overheads', cost: 1800 }
          ],
          remarks: ''
        });
        fetchBoms();
      } else {
        setError(res.message || 'Failed to create BOM');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredBoms = boms.filter(
    (b) =>
      b.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.bomCode?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const summary = calculateBomSummary();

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
            Bill of Materials (BOM) & Formulations
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Paint shade recipes, raw material consumption standards, wastage margins and batch costing
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> New Paint Formulation (BOM)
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
            placeholder="Search BOM code or formula name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="erp-input"
            style={{ paddingLeft: '36px', width: '100%' }}
          />
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading BOM formulations...
          </div>
        ) : filteredBoms.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Cpu size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No Paint BOM formulations created yet. Click "New Paint Formulation" to add one.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>BOM Code</th>
                  <th>Formulation Name</th>
                  <th>Finished Product</th>
                  <th>Batch Output</th>
                  <th>Raw Materials</th>
                  <th style={{ textAlign: 'right' }}>Total Batch Cost</th>
                  <th style={{ textAlign: 'right' }}>Cost / Unit</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredBoms.map((bom) => (
                  <tr key={bom._id}>
                    <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{bom.bomCode}</td>
                    <td style={{ fontWeight: 600 }}>{bom.name}</td>
                    <td>{bom.finishedProductId?.name || 'Finished Paint'}</td>
                    <td>
                      <span className="erp-badge erp-badge-blue">
                        {bom.outputQuantity} {bom.outputUnit}
                      </span>
                    </td>
                    <td>
                      <span style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
                        {bom.rawMaterials?.length || 0} Ingredients
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>
                      ₹{bom.totalBomCost?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--primary)' }}>
                      ₹{bom.costPerUnit?.toFixed(2)} / {bom.outputUnit}
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-green">ACTIVE</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Create BOM */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '850px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Create New Paint Formulation (BOM)</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateBom} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">BOM Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="BOM-APEX-01"
                    value={formData.bomCode}
                    onChange={(e) => setFormData({ ...formData, bomCode: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Formulation Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex WeatherShield White Standard 1000L Formulation"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Finished Paint Product *</label>
                  <select
                    required
                    value={formData.finishedProductId}
                    onChange={(e) => setFormData({ ...formData, finishedProductId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">-- Select Output Product --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.sku})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label">Batch Output Qty *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={formData.outputQuantity}
                    onChange={(e) => setFormData({ ...formData, outputQuantity: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Unit *</label>
                  <select
                    value={formData.outputUnit}
                    onChange={(e) => setFormData({ ...formData, outputUnit: e.target.value })}
                    className="erp-input"
                  >
                    <option value="LTR">Liters (LTR)</option>
                    <option value="KGS">Kilograms (KGS)</option>
                  </select>
                </div>
              </div>

              {/* Raw Material Rows */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="erp-label" style={{ margin: 0 }}>
                    Raw Materials & Ingredients *
                  </label>
                  <button
                    type="button"
                    onClick={handleAddMaterialRow}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--primary)',
                      fontSize: '12px',
                      cursor: 'pointer',
                      fontWeight: 600
                    }}
                  >
                    + Add Ingredient
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {formData.rawMaterials.map((rm, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '3fr 1fr 1fr 1.2fr 1fr auto',
                        gap: '8px',
                        alignItems: 'center'
                      }}
                    >
                      <select
                        required
                        value={rm.productId}
                        onChange={(e) => handleMaterialProductSelect(idx, e.target.value)}
                        className="erp-input"
                      >
                        <option value="">-- Select Raw Material --</option>
                        {products.map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.name} ({p.sku})
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        placeholder="Qty"
                        value={rm.quantity}
                        onChange={(e) => handleMaterialFieldChange(idx, 'quantity', Number(e.target.value))}
                        className="erp-input"
                      />

                      <input
                        type="text"
                        placeholder="Unit (KGS/LTR)"
                        value={rm.unit}
                        onChange={(e) => handleMaterialFieldChange(idx, 'unit', e.target.value)}
                        className="erp-input"
                      />

                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        placeholder="Cost (₹)"
                        value={rm.unitCost}
                        onChange={(e) => handleMaterialFieldChange(idx, 'unitCost', Number(e.target.value))}
                        className="erp-input"
                      />

                      <input
                        type="number"
                        min="0"
                        step="0.1"
                        placeholder="Wastage %"
                        value={rm.wastagePercentage}
                        onChange={(e) => handleMaterialFieldChange(idx, 'wastagePercentage', Number(e.target.value))}
                        className="erp-input"
                      />

                      {formData.rawMaterials.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMaterialRow(idx)}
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

              {/* Summary Box */}
              <div
                style={{
                  padding: '14px',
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
                  Materials Cost: <strong>₹{summary.rawCost.toFixed(2)}</strong>
                </div>
                <div>
                  Overhead Overages: <strong>₹{summary.addCost.toFixed(2)}</strong>
                </div>
                <div style={{ color: 'var(--primary)', fontWeight: 800, fontSize: '15px' }}>
                  Total Batch: ₹{summary.total.toFixed(2)} (₹{summary.perUnit.toFixed(2)} / {formData.outputUnit})
                </div>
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
                  {isSubmitting ? 'Saving...' : 'Save BOM Formulation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}