import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Palette,
  Calculator,
  Search,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  Sparkles,
  ArrowRight
} from 'lucide-react';

export default function TintingCalculatorPage() {
  const [products, setProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [containerSize, setContainerSize] = useState(4); // 1, 4, 10, 20 Ltr
  const [shadeName, setShadeName] = useState('Morning Mist Blue (Apex 9421)');

  // Colorant Shots state (1 shot = 0.1 ml)
  const [colorants, setColorants] = useState([
    { code: 'YELLOW_OXIDE', name: 'Yellow Oxide (Raw Sienna)', shots: 12 },
    { code: 'PHTHALO_BLUE', name: 'Phthalo Blue (Cyanine)', shots: 8 },
    { code: 'LAMP_BLACK', name: 'Lamp Black (Carbon)', shots: 4 },
    { code: 'RED_OXIDE', name: 'Red Oxide (Burnt Sienna)', shots: 0 },
    { code: 'PHTHALO_GREEN', name: 'Phthalo Green', shots: 0 },
    { code: 'MAGENTA', name: 'Quinacridone Magenta', shots: 0 }
  ]);

  const [calcResult, setCalcResult] = useState(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [error, setError] = useState('');

  const fetchProducts = async () => {
    try {
      const res = await api.get('/products');
      if (res.success && Array.isArray(res.data)) {
        setProducts(res.data);
        if (res.data.length > 0) {
          setSelectedProductId(res.data[0]._id);
        }
      }
    } catch (err) {
      console.error('Failed to load products:', err);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleShotChange = (index, value) => {
    const updated = [...colorants];
    updated[index].shots = Math.max(0, Number(value) || 0);
    setColorants(updated);
  };

  const calculateRecipe = async () => {
    if (!selectedProductId) return;
    setIsCalculating(true);
    setError('');

    try {
      const activeShots = colorants
        .filter((c) => c.shots > 0)
        .map((c) => ({
          colorantCode: c.code,
          colorantName: c.name,
          shots: c.shots
        }));

      const res = await api.post('/manufacturing/tinting/calculate', {
        baseProductId: selectedProductId,
        containerSizeLtr: containerSize,
        colorantDispenserShots: activeShots
      });

      if (res.success) {
        setCalcResult(res.data);
      } else {
        setError(res.message || 'Failed to calculate tinting recipe');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Calculation error');
    } finally {
      setIsCalculating(false);
    }
  };

  useEffect(() => {
    if (selectedProductId) {
      calculateRecipe();
    }
  }, [selectedProductId, containerSize, colorants]);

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
            Computerized Paint Tinting & Shade Formulator
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Automated colorant dispenser shots recipe, tinting raw material costs and custom shade pricing
          </p>
        </div>
      </div>

      {error && (
        <div className="erp-alert erp-alert-error" style={{ marginBottom: '16px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Main Grid: Input Form (Left) + Tinting Calculation Card (Right) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '24px' }}>
        {/* Left: Dispenser Parameters */}
        <div className="erp-card" style={{ padding: '20px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '16px' }}>
            1. Select Paint Base & Container
          </h3>

          <div style={{ marginBottom: '16px' }}>
            <label className="erp-label">Target Shade Name / Shade Code</label>
            <input
              type="text"
              value={shadeName}
              onChange={(e) => setShadeName(e.target.value)}
              placeholder="e.g. Morning Mist Blue 9421"
              className="erp-input"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '14px', marginBottom: '20px' }}>
            <div>
              <label className="erp-label">Base Paint Product *</label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="erp-input"
              >
                {products.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} (Base Cost: ₹{p.costPrice || 250}/L)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="erp-label">Can / Pack Size</label>
              <select
                value={containerSize}
                onChange={(e) => setContainerSize(Number(e.target.value))}
                className="erp-input"
              >
                <option value="1">1 Liter (Can)</option>
                <option value="4">4 Liters (Bucket)</option>
                <option value="10">10 Liters (Drum)</option>
                <option value="20">20 Liters (Barrel)</option>
              </select>
            </div>
          </div>

          <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '14px' }}>
            2. Colorant Dispenser Shots (1 Shot = 0.1 mL)
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {colorants.map((c, idx) => (
              <div
                key={c.code}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '3fr 1fr 1fr',
                  gap: '12px',
                  alignItems: 'center',
                  padding: '8px 12px',
                  backgroundColor: '#f8fafc',
                  borderRadius: '6px'
                }}
              >
                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--navy-800)' }}>
                  {c.name}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="number"
                    min="0"
                    value={c.shots}
                    onChange={(e) => handleShotChange(idx, e.target.value)}
                    className="erp-input"
                    style={{ textAlign: 'right', padding: '4px 8px' }}
                  />
                  <span style={{ fontSize: '11px', color: 'var(--navy-500)' }}>shots</span>
                </div>
                <div style={{ fontSize: '12px', textAlign: 'right', color: 'var(--navy-600)', fontWeight: 600 }}>
                  {(c.shots * 0.1).toFixed(1)} mL
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Formulation Card & Costing Summary */}
        <div
          className="erp-card"
          style={{
            padding: '24px',
            backgroundColor: '#ffffff',
            border: '2px solid var(--primary)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span className="erp-badge erp-badge-purple" style={{ marginBottom: '6px', display: 'inline-block' }}>
                  CUSTOM TINTED FORMULA
                </span>
                <h2 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy-900)' }}>
                  {shadeName}
                </h2>
                <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                  Pack Size: {containerSize} Liters | Computerized Formulation
                </div>
              </div>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                  boxShadow: '0 4px 10px rgba(59, 130, 246, 0.3)'
                }}
              />
            </div>

            {/* Dispenser Recipe Table */}
            <div style={{ margin: '20px 0', borderTop: '1px solid var(--navy-100)', paddingTop: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy-500)', marginBottom: '8px' }}>
                DISPENSER MACHINE SHOTS BREAKDOWN
              </div>
              {calcResult?.dispenserShots?.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--navy-400)', fontStyle: 'italic' }}>
                  No colorant shots specified (Untinted Base White)
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {calcResult?.dispenserShots?.map((s, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '12px',
                        color: 'var(--navy-700)'
                      }}
                    >
                      <span>
                        {s.colorantName} ({s.shots} shots)
                      </span>
                      <span>
                        <strong>{s.volumeMl} mL</strong> &rarr; ₹{s.cost?.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Cost Breakdown */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                padding: '16px',
                borderRadius: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontSize: '13px'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--navy-600)' }}>Base Paint Cost ({containerSize}L):</span>
                <span>₹{calcResult?.baseProduct?.baseCost?.toFixed(2) || '0.00'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--navy-600)' }}>Colorants Consumed ({calcResult?.totalColorantVolumeMl} mL):</span>
                <span>₹{calcResult?.totalColorantCost?.toFixed(2) || '0.00'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--navy-600)' }}>Computerized Dispenser & Shaker Fee:</span>
                <span>₹{calcResult?.machineDispensingFee?.toFixed(2) || '25.00'}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid var(--navy-200)',
                  paddingTop: '8px',
                  fontWeight: 700,
                  color: 'var(--navy-900)'
                }}
              >
                <span>Net Manufacturing Cost:</span>
                <span>₹{calcResult?.netTintedCost?.toFixed(2) || '0.00'}</span>
              </div>
            </div>
          </div>

          {/* Pricing Highlight */}
          <div
            style={{
              marginTop: '24px',
              padding: '16px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08), rgba(99, 102, 241, 0.08))',
              border: '1px solid rgba(59, 130, 246, 0.2)'
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>
              SUGGESTED RETAIL BILLING PRICE (MRP)
            </div>
            <div style={{ fontSize: '28px', fontWeight: 900, color: 'var(--navy-900)', marginTop: '2px' }}>
              ₹{calcResult?.suggestedRetailPrice?.toFixed(2) || '0.00'}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Includes base retail margin + colorant markup + 18% standard GST
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}