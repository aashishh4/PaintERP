import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { Tags, Search, Sparkles, Percent, Gift, Award } from 'lucide-react';

export default function PricingSchemesPage() {
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const fetchPricing = async () => {
      setIsLoading(true);
      try {
        const res = await api.get('/products');
        if (res.success && Array.isArray(res.data)) {
          setProducts(res.data);
        }
      } catch (err) {
        console.error('Failed to load products for pricing:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchPricing();
  }, []);

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    p.brand.toLowerCase().includes(searchTerm.toLowerCase())
  );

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
            Price Lists, Tiers & Schemes
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Multi-tier price schedule across Distributor, Dealer, Retail, and Contractor volume schemes
          </p>
        </div>
      </div>

      {/* Promotional Schemes Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="erp-card" style={{ borderLeft: '4px solid var(--primary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <Award size={18} color="var(--primary)" />
            <strong style={{ fontSize: '14px', color: 'var(--navy-900)' }}>Contractor Bulk Scheme</strong>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
            Buy 10+ drums of 20L Emulsion (Royale/Apex) and get an automatic <strong>5% extra volume rebate</strong> at counter billing.
          </div>
        </div>

        <div className="erp-card" style={{ borderLeft: '4px solid #16a34a' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <Gift size={18} color="#16a34a" />
            <strong style={{ fontSize: '14px', color: 'var(--navy-900)' }}>Painter Loyalty Stainer Combo</strong>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
            Free 1L universal stainer kit on purchase of every 5 bags of Acrylic Wall Putty (40kg).
          </div>
        </div>

        <div className="erp-card" style={{ borderLeft: '4px solid #9333ea' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <Percent size={18} color="#9333ea" />
            <strong style={{ fontSize: '14px', color: 'var(--navy-900)' }}>Prompt Payment Cash Discount</strong>
          </div>
          <div style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
            2% instant cash discount on invoices settled within 7 days of delivery.
          </div>
        </div>
      </div>

      {/* Search Input */}
      <div className="erp-card" style={{ padding: '12px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            className="erp-input"
            placeholder="Search price lists by product name or brand..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Tier Price List Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Product Name</th>
              <th>Pack Size</th>
              <th style={{ textAlign: 'right' }}>Distributor Landing (₹)</th>
              <th style={{ textAlign: 'right' }}>Dealer Landing (₹)</th>
              <th style={{ textAlign: 'right' }}>Retail Price (₹)</th>
              <th style={{ textAlign: 'right' }}>MRP (₹)</th>
              <th style={{ textAlign: 'right' }}>Retailer Margin</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading price lists...
                </td>
              </tr>
            ) : filteredProducts.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No products found.
                </td>
              </tr>
            ) : (
              filteredProducts.flatMap((p) =>
                p.packSizes.map((ps, idx) => {
                  const margin = ps.retailPrice && ps.dealerPrice
                    ? Math.round(((ps.retailPrice - ps.dealerPrice) / ps.dealerPrice) * 100)
                    : 0;

                  return (
                    <tr key={`${p._id}-${ps.size}-${idx}`}>
                      <td>
                        <strong>{p.name}</strong>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          {p.category?.replace(/_/g, ' ')} • HSN: {p.hsnCode} (GST {p.gstRate}%)
                        </div>
                      </td>
                      <td>
                        <span className="erp-badge erp-badge-blue">{ps.size}</span>
                      </td>
                      <td style={{ textAlign: 'right' }}>{formatINR(ps.distributorPrice)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatINR(ps.dealerPrice)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--primary)' }}>
                        {formatINR(ps.retailPrice)}
                      </td>
                      <td style={{ textAlign: 'right', color: 'var(--navy-600)' }}>{formatINR(ps.mrp)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <span className="erp-badge erp-badge-green" style={{ fontSize: '11px' }}>
                          +{margin}%
                        </span>
                      </td>
                    </tr>
                  );
                })
              )
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
