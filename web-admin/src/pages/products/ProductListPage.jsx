import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Package,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Layers,
  Palette,
  Tag,
  Boxes
} from 'lucide-react';

export default function ProductListPage() {
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New product form state
  const [formData, setFormData] = useState({
    name: '',
    brand: 'Nature Tree Paints',
    category: 'INTERIOR_EMULSION',
    baseType: 'BASE_1',
    finish: 'SATIN',
    hsnCode: '3209',
    gstRate: 18,
    description: '',
    packSizes: [
      { size: '20L', unit: 'L', mrp: 7500, distributorPrice: 5200, dealerPrice: 5600, retailPrice: 6800 },
      { size: '4L', unit: 'L', mrp: 1650, distributorPrice: 1150, dealerPrice: 1250, retailPrice: 1500 },
      { size: '1L', unit: 'L', mrp: 480, distributorPrice: 330, dealerPrice: 360, retailPrice: 430 }
    ],
    shades: [
      { code: '0412', name: 'Morning Frost', hex: '#EAE6DF' }
    ]
  });

  const categories = [
    { key: '', label: 'All Categories' },
    { key: 'INTERIOR_EMULSION', label: 'Interior Emulsion' },
    { key: 'EXTERIOR_EMULSION', label: 'Exterior Emulsion' },
    { key: 'WALL_PUTTY', label: 'Wall Putty' },
    { key: 'ENAMEL', label: 'Gloss Enamel' },
    { key: 'PRIMER', label: 'Primer' },
    { key: 'THINNER', label: 'Thinners' }
  ];

  const fetchProducts = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (selectedCategory) params.category = selectedCategory;
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/products', { params });
      if (res.success && Array.isArray(res.data)) {
        setProducts(res.data);
      }
    } catch (err) {
      console.error('Failed to load products:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [selectedCategory]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchProducts();
  };

  const handleAddPackSize = () => {
    setFormData((prev) => ({
      ...prev,
      packSizes: [
        ...prev.packSizes,
        { size: '10L', unit: 'L', mrp: 3800, distributorPrice: 2600, dealerPrice: 2800, retailPrice: 3400 }
      ]
    }));
  };

  const handleRemovePackSize = (index) => {
    setFormData((prev) => ({
      ...prev,
      packSizes: prev.packSizes.filter((_, i) => i !== index)
    }));
  };

  const handlePackSizeChange = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...prev.packSizes];
      updated[index][field] = field === 'size' || field === 'unit' ? value : Number(value);
      return { ...prev, packSizes: updated };
    });
  };

  const handleAddShade = () => {
    setFormData((prev) => ({
      ...prev,
      shades: [...prev.shades, { code: '0000', name: 'New Shade', hex: '#ffffff' }]
    }));
  };

  const handleShadeChange = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...prev.shades];
      updated[index][field] = value;
      return { ...prev, shades: updated };
    });
  };

  const handleRemoveShade = (index) => {
    setFormData((prev) => ({
      ...prev,
      shades: prev.shades.filter((_, i) => i !== index)
    }));
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const res = await api.post('/products', formData);
      if (res.success) {
        setMessage(`Product "${formData.name}" added to catalog successfully!`);
        setIsModalOpen(false);
        fetchProducts();
      }
    } catch (err) {
      setError(err.message || 'Failed to create product');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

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
            Paint Catalog & Shade Master
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Manage base paints, ready-mix formulations, pack sizes (20L to 200ml), and shade cards
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn erp-btn-primary"
        >
          <Plus size={16} /> Add New Paint Product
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

      {/* Filter and Search Bar */}
      <div
        className="erp-card"
        style={{
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          gap: '14px',
          alignItems: 'center',
          flexWrap: 'wrap'
        }}
      >
        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px', flex: 1, minWidth: '260px' }}>
          <input
            type="text"
            className="erp-input"
            placeholder="Search by product name, brand, or shade code..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button type="submit" className="erp-btn erp-btn-secondary">
            <Search size={16} /> Search
          </button>
        </form>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <Filter size={16} color="var(--navy-500)" />
          <select
            className="erp-select"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            style={{ width: 'auto' }}
          >
            {categories.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Product Details</th>
              <th>Category & Base</th>
              <th>HSN & GST</th>
              <th>Available Pack Sizes</th>
              <th>Shades</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading catalog products...
                </td>
              </tr>
            ) : products.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No products found. Click &quot;Add New Paint Product&quot; to populate your catalog.
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr key={p._id}>
                  <td>
                    <strong style={{ fontSize: '14px', color: 'var(--navy-900)' }}>{p.name}</strong>
                    <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Brand: {p.brand}</div>
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-blue">{p.category?.replace(/_/g, ' ')}</span>
                    <div style={{ fontSize: '11px', color: 'var(--navy-600)', marginTop: '4px' }}>
                      {p.baseType} • {p.finish}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>HSN: {p.hsnCode}</div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>GST: {p.gstRate}%</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {p.packSizes?.map((ps, idx) => (
                        <div
                          key={idx}
                          style={{
                            padding: '3px 8px',
                            backgroundColor: '#f1f5f9',
                            borderRadius: '4px',
                            fontSize: '11px'
                          }}
                        >
                          <strong>{ps.size}</strong>: {formatINR(ps.dealerPrice || ps.retailPrice)}
                        </div>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {p.shades?.slice(0, 3).map((sh, idx) => (
                        <div
                          key={idx}
                          title={`${sh.code} - ${sh.name}`}
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '50%',
                            backgroundColor: sh.hex || '#ccc',
                            border: '1px solid #cbd5e1'
                          }}
                        />
                      ))}
                      <span style={{ fontSize: '11px', color: 'var(--navy-500)', marginLeft: '4px' }}>
                        {p.shades?.length || 0} shades
                      </span>
                    </div>
                  </td>
                  <td>
                    <span className={`erp-badge ${p.status === 'ACTIVE' ? 'erp-badge-green' : 'erp-badge-red'}`}>
                      {p.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Product Modal */}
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
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '720px',
              maxHeight: '90vh',
              overflowY: 'auto',
              backgroundColor: '#ffffff'
            }}
          >
            <div className="erp-card-header">
              <div className="erp-card-title">Add New Paint Product to Catalog</div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateProduct} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-label">Product Name *</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. Royale Luxury Silk Emulsion"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>

                <div>
                  <label className="erp-label">Brand</label>
                  <input
                    type="text"
                    className="erp-input"
                    value={formData.brand}
                    onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-label">Category *</label>
                  <select
                    className="erp-select"
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  >
                    <option value="INTERIOR_EMULSION">Interior Emulsion</option>
                    <option value="EXTERIOR_EMULSION">Exterior Emulsion</option>
                    <option value="WALL_PUTTY">Wall Putty</option>
                    <option value="ENAMEL">Gloss Enamel</option>
                    <option value="PRIMER">Primer</option>
                    <option value="THINNER">Thinner</option>
                  </select>
                </div>

                <div>
                  <label className="erp-label">Base Paint Type</label>
                  <select
                    className="erp-select"
                    value={formData.baseType}
                    onChange={(e) => setFormData({ ...formData, baseType: e.target.value })}
                  >
                    <option value="READY_MIX">Ready-Mix (Direct)</option>
                    <option value="BASE_1">Base 1 (White)</option>
                    <option value="BASE_2">Base 2 (Pastel)</option>
                    <option value="BASE_3">Base 3 (Deep)</option>
                    <option value="BASE_4">Base 4 (Accent)</option>
                    <option value="DEEP_BASE">Deep Base</option>
                    <option value="CLEAR_BASE">Clear Base</option>
                  </select>
                </div>

                <div>
                  <label className="erp-label">Finish</label>
                  <select
                    className="erp-select"
                    value={formData.finish}
                    onChange={(e) => setFormData({ ...formData, finish: e.target.value })}
                  >
                    <option value="MATT">Matt</option>
                    <option value="SATIN">Satin</option>
                    <option value="SHEEN">Sheen</option>
                    <option value="GLOSS">Gloss</option>
                    <option value="HIGH_GLOSS">High Gloss</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-label">HSN Code</label>
                  <input
                    type="text"
                    className="erp-input"
                    value={formData.hsnCode}
                    onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-label">GST Tax Rate (%)</label>
                  <select
                    className="erp-select"
                    value={formData.gstRate}
                    onChange={(e) => setFormData({ ...formData, gstRate: Number(e.target.value) })}
                  >
                    <option value={18}>18% (Standard Paint & Chemicals)</option>
                    <option value={28}>28% (Special Solvents)</option>
                    <option value={12}>12% (Specified Varnishes)</option>
                    <option value={5}>5%</option>
                  </select>
                </div>
              </div>

              {/* Packaging & Tier Pricing Grid */}
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="erp-label" style={{ margin: 0 }}>
                    Packaging Sizes & Pricing Tiers
                  </label>
                  <button
                    type="button"
                    onClick={handleAddPackSize}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                  >
                    + Add Size
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {formData.packSizes.map((ps, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr 1fr 1fr 1fr auto',
                        gap: '8px',
                        alignItems: 'center'
                      }}
                    >
                      <input
                        type="text"
                        className="erp-input"
                        placeholder="Size (e.g. 20L)"
                        value={ps.size}
                        onChange={(e) => handlePackSizeChange(idx, 'size', e.target.value)}
                      />
                      <input
                        type="number"
                        className="erp-input"
                        placeholder="Distributor ₹"
                        value={ps.distributorPrice}
                        onChange={(e) => handlePackSizeChange(idx, 'distributorPrice', e.target.value)}
                      />
                      <input
                        type="number"
                        className="erp-input"
                        placeholder="Dealer ₹"
                        value={ps.dealerPrice}
                        onChange={(e) => handlePackSizeChange(idx, 'dealerPrice', e.target.value)}
                      />
                      <input
                        type="number"
                        className="erp-input"
                        placeholder="Retail ₹"
                        value={ps.retailPrice}
                        onChange={(e) => handlePackSizeChange(idx, 'retailPrice', e.target.value)}
                      />
                      <input
                        type="number"
                        className="erp-input"
                        placeholder="MRP ₹"
                        value={ps.mrp}
                        onChange={(e) => handlePackSizeChange(idx, 'mrp', e.target.value)}
                      />
                      {formData.packSizes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePackSize(idx)}
                          style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Shade Cards Section */}
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <label className="erp-label" style={{ margin: 0 }}>
                    Shades & Tinting Formulas
                  </label>
                  <button
                    type="button"
                    onClick={handleAddShade}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                  >
                    + Add Shade
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {formData.shades.map((sh, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 2fr 1fr auto',
                        gap: '8px',
                        alignItems: 'center'
                      }}
                    >
                      <input
                        type="text"
                        className="erp-input"
                        placeholder="Code (e.g. 7820)"
                        value={sh.code}
                        onChange={(e) => handleShadeChange(idx, 'code', e.target.value)}
                      />
                      <input
                        type="text"
                        className="erp-input"
                        placeholder="Shade Name (e.g. Morning Frost)"
                        value={sh.name}
                        onChange={(e) => handleShadeChange(idx, 'name', e.target.value)}
                      />
                      <input
                        type="color"
                        style={{ width: '100%', height: '38px', borderRadius: '4px', cursor: 'pointer', border: '1px solid var(--border-color)' }}
                        value={sh.hex}
                        onChange={(e) => handleShadeChange(idx, 'hex', e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveShade(idx)}
                        style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '12px' }}>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Saving Product...' : 'Save Product to Catalog'}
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
