import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import {
  Receipt,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Building,
  User,
  CreditCard,
  Printer,
  Sparkles
} from 'lucide-react';

export default function BillingPosPage() {
  const { seller } = useAuth();
  const navigate = useNavigate();

  const [parties, setParties] = useState([]);
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [items, setItems] = useState([
    {
      productId: '',
      productName: '',
      packSize: '20L',
      shadeCode: '',
      shadeName: '',
      quantity: 1,
      unitPrice: 0,
      discountPercent: 0,
      gstRate: 18
    }
  ]);

  const [paidAmount, setPaidAmount] = useState(0);
  const [notes, setNotes] = useState('');

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedInvoice, setGeneratedInvoice] = useState(null);

  useEffect(() => {
    const loadBillingData = async () => {
      setIsLoading(true);
      try {
        const [partyRes, prodRes] = await Promise.all([
          api.get('/parties'),
          api.get('/products')
        ]);

        if (partyRes.success && partyRes.data.length > 0) {
          setParties(partyRes.data);
          setSelectedPartyId(partyRes.data[0]._id);
        }

        if (prodRes.success && prodRes.data.length > 0) {
          setProducts(prodRes.data);
          const firstP = prodRes.data[0];
          const firstSize = firstP.packSizes?.[0];
          setItems([
            {
              productId: firstP._id,
              productName: firstP.name,
              packSize: firstSize?.size || '20L',
              shadeCode: firstP.shades?.[0]?.code || '',
              shadeName: firstP.shades?.[0]?.name || '',
              quantity: 1,
              unitPrice: firstSize?.retailPrice || firstSize?.dealerPrice || 0,
              discountPercent: 0,
              gstRate: firstP.gstRate || 18
            }
          ]);
        }
      } catch (err) {
        console.error('Failed to load POS billing masters:', err);
      } finally {
        setIsLoading(false);
      }
    };

    loadBillingData();
  }, []);

  const selectedParty = parties.find((p) => p._id === selectedPartyId);
  const isInterState =
    seller?.stateCode &&
    selectedParty?.stateCode &&
    String(seller.stateCode).padStart(2, '0') !== String(selectedParty.stateCode).padStart(2, '0');

  // Handle Product Change in line item
  const handleProductSelect = (index, productId) => {
    const product = products.find((p) => p._id === productId);
    if (!product) return;

    const defaultSize = product.packSizes?.[0];
    const defaultShade = product.shades?.[0];

    setItems((prev) => {
      const updated = [...prev];
      updated[index] = {
        ...updated[index],
        productId: product._id,
        productName: product.name,
        packSize: defaultSize?.size || '20L',
        shadeCode: defaultShade?.code || '',
        shadeName: defaultShade?.name || '',
        unitPrice: defaultSize?.retailPrice || defaultSize?.dealerPrice || 0,
        gstRate: product.gstRate || 18
      };
      return updated;
    });
  };

  // Handle Pack Size change
  const handlePackSizeSelect = (index, size) => {
    const item = items[index];
    const product = products.find((p) => p._id === item.productId);
    if (!product) return;

    const matchedSize = product.packSizes?.find((ps) => ps.size === size);
    setItems((prev) => {
      const updated = [...prev];
      updated[index].packSize = size;
      if (matchedSize) {
        updated[index].unitPrice = matchedSize.retailPrice || matchedSize.dealerPrice || 0;
      }
      return updated;
    });
  };

  const handleItemFieldChange = (index, field, value) => {
    setItems((prev) => {
      const updated = [...prev];
      updated[index][field] = field === 'shadeCode' || field === 'shadeName' ? value : Number(value);
      return updated;
    });
  };

  const handleAddItem = () => {
    if (products.length === 0) return;
    const defaultProd = products[0];
    const defaultSize = defaultProd.packSizes?.[0];
    setItems((prev) => [
      ...prev,
      {
        productId: defaultProd._id,
        productName: defaultProd.name,
        packSize: defaultSize?.size || '20L',
        shadeCode: defaultProd.shades?.[0]?.code || '',
        shadeName: defaultProd.shades?.[0]?.name || '',
        quantity: 1,
        unitPrice: defaultSize?.retailPrice || defaultSize?.dealerPrice || 0,
        discountPercent: 0,
        gstRate: defaultProd.gstRate || 18
      }
    ]);
  };

  const handleRemoveItem = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Live Tax Calculations
  let subtotal = 0;
  let taxTotal = 0;
  items.forEach((it) => {
    const gross = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
    const disc = (gross * (Number(it.discountPercent) || 0)) / 100;
    const taxable = gross - disc;
    const tax = (taxable * (Number(it.gstRate) || 18)) / 100;
    subtotal += taxable;
    taxTotal += tax;
  });

  const grandTotal = Math.round(subtotal + taxTotal);
  const roundOff = Number((grandTotal - (subtotal + taxTotal)).toFixed(2));
  const dueAmount = Math.max(0, grandTotal - Number(paidAmount || 0));

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val || 0);

  const handleSubmitInvoice = async (e) => {
    e.preventDefault();
    if (!selectedPartyId || items.length === 0) {
      setError('Please select a customer and add at least one line item');
      return;
    }

    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const payload = {
        partyId: selectedPartyId,
        items,
        paidAmount: Number(paidAmount) || 0,
        notes
      };

      const res = await api.post('/invoices', payload);
      if (res.success) {
        setGeneratedInvoice(res.data);
        setMessage(`Invoice ${res.data.invoiceNumber} generated & stock decremented!`);
      }
    } catch (err) {
      setError(err.message || 'Failed to generate invoice');
    } finally {
      setIsSubmitting(false);
    }
  };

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
            Point of Sale (POS) GST Billing Counter
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Issue GST Tax Invoices with automated batch deduction and state-based tax split
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            className={`erp-badge ${isInterState ? 'erp-badge-purple' : 'erp-badge-blue'}`}
            style={{ padding: '6px 12px' }}
          >
            {isInterState ? 'Inter-State Supply (IGST 18%)' : 'Intra-State Supply (CGST 9% + SGST 9%)'}
          </span>
        </div>
      </div>

      {message && (
        <div
          style={{
            padding: '14px 18px',
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '13px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} />
            <span>{message}</span>
          </div>
          {generatedInvoice && (
            <button
              onClick={() => navigate('/invoices')}
              className="erp-btn erp-btn-secondary"
              style={{ fontSize: '12px', padding: '4px 10px' }}
            >
              <Printer size={13} /> View Invoice History
            </button>
          )}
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

      <form onSubmit={handleSubmitInvoice} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {/* Customer / Party Selection Card */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <User size={18} color="var(--primary)" />
              <span>Customer / Buyer Selection</span>
            </div>
            {selectedParty?.gstin && (
              <span className="erp-badge erp-badge-green">
                GSTIN: {selectedParty.gstin}
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px' }}>
            <div>
              <label className="erp-label">Select Customer / Dealer / Contractor *</label>
              <select
                className="erp-select"
                value={selectedPartyId}
                onChange={(e) => setSelectedPartyId(e.target.value)}
                required
              >
                {parties.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.partyType}) - {p.stateName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="erp-label">Place of Supply (POS)</label>
              <input
                type="text"
                className="erp-input"
                value={`${selectedParty?.stateCode || '27'} - ${selectedParty?.stateName || 'Maharashtra'}`}
                disabled
                style={{ backgroundColor: '#f8fafc' }}
              />
            </div>

            <div>
              <label className="erp-label">Seller Issuer (Your Business)</label>
              <input
                type="text"
                className="erp-input"
                value={`${seller?.businessName} (${seller?.stateCode} - ${seller?.stateName})`}
                disabled
                style={{ backgroundColor: '#f8fafc' }}
              />
            </div>
          </div>
        </div>

        {/* Line Items Entry Card */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title">Paint Products & Shade Selection</div>
            <button
              type="button"
              onClick={handleAddItem}
              className="erp-btn erp-btn-secondary"
              style={{ fontSize: '12px', padding: '5px 10px' }}
            >
              <Plus size={14} /> Add Another Product
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {items.map((item, index) => {
              const currentProduct = products.find((p) => p._id === item.productId);
              return (
                <div
                  key={index}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '3fr 1.5fr 1.5fr 1fr 1.5fr 1fr auto',
                    gap: '10px',
                    alignItems: 'center',
                    padding: '12px',
                    backgroundColor: '#f8fafc',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Product
                    </label>
                    <select
                      className="erp-select"
                      value={item.productId}
                      onChange={(e) => handleProductSelect(index, e.target.value)}
                    >
                      {products.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Pack Size
                    </label>
                    <select
                      className="erp-select"
                      value={item.packSize}
                      onChange={(e) => handlePackSizeSelect(index, e.target.value)}
                    >
                      {currentProduct?.packSizes?.map((ps) => (
                        <option key={ps.size} value={ps.size}>
                          {ps.size}
                        </option>
                      )) || (
                        <option value="20L">20L</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Shade Code
                    </label>
                    <select
                      className="erp-select"
                      value={item.shadeCode}
                      onChange={(e) => {
                        const sh = currentProduct?.shades?.find((s) => s.code === e.target.value);
                        setItems((prev) => {
                          const updated = [...prev];
                          updated[index].shadeCode = e.target.value;
                          updated[index].shadeName = sh?.name || '';
                          return updated;
                        });
                      }}
                    >
                      {currentProduct?.shades?.map((sh) => (
                        <option key={sh.code} value={sh.code}>
                          {sh.code} - {sh.name}
                        </option>
                      )) || (
                        <option value="">Standard White</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Qty
                    </label>
                    <input
                      type="number"
                      className="erp-input"
                      value={item.quantity}
                      onChange={(e) => handleItemFieldChange(index, 'quantity', e.target.value)}
                      min={1}
                      required
                    />
                  </div>

                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Rate (₹)
                    </label>
                    <input
                      type="number"
                      className="erp-input"
                      value={item.unitPrice}
                      onChange={(e) => handleItemFieldChange(index, 'unitPrice', e.target.value)}
                      min={0}
                      required
                    />
                  </div>

                  <div>
                    <label className="erp-label" style={{ fontSize: '11px', marginBottom: '2px' }}>
                      Disc %
                    </label>
                    <input
                      type="number"
                      className="erp-input"
                      value={item.discountPercent}
                      onChange={(e) => handleItemFieldChange(index, 'discountPercent', e.target.value)}
                      min={0}
                      max={100}
                    />
                  </div>

                  <div style={{ paddingTop: '16px' }}>
                    {items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(index)}
                        style={{ border: 'none', background: 'none', color: 'var(--danger)', cursor: 'pointer' }}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Totals & Payment Summary Card */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px' }}>
          <div className="erp-card">
            <div className="erp-card-header">
              <div className="erp-card-title">Payment Settlement</div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="erp-label">Immediate Payment Collected (₹)</label>
                <input
                  type="number"
                  className="erp-input"
                  placeholder="0 if full credit"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  min={0}
                />
                <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setPaidAmount(grandTotal)}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '11px', padding: '3px 8px' }}
                  >
                    Full Paid ({formatINR(grandTotal)})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaidAmount(0)}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '11px', padding: '3px 8px' }}
                  >
                    Full Credit (₹0)
                  </button>
                </div>
              </div>

              <div>
                <label className="erp-label">Invoice Remarks / Painter Reference</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. For Villa Project Pune"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Real-time GST Breakdown Summary */}
          <div className="erp-card" style={{ backgroundColor: '#f8fafc' }}>
            <div className="erp-card-header">
              <div className="erp-card-title">Tax Computation Summary</div>
              <span className="erp-badge erp-badge-green">FY {seller?.invoiceSettings?.financialYear || '26-27'}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--navy-600)' }}>Total Taxable Value</span>
                <strong>{formatINR(subtotal)}</strong>
              </div>

              {isInterState ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#9333ea' }}>
                  <span>Integrated GST (IGST 18%)</span>
                  <strong>{formatINR(taxTotal)}</strong>
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--primary)' }}>
                    <span>Central GST (CGST 9%)</span>
                    <strong>{formatINR(taxTotal / 2)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--primary)' }}>
                    <span>State GST (SGST 9%)</span>
                    <strong>{formatINR(taxTotal / 2)}</strong>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--navy-500)' }}>
                <span>Round Off</span>
                <span>{roundOff >= 0 ? `+${roundOff}` : roundOff}</span>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: '8px',
                  borderTop: '2px solid var(--border-color)',
                  fontSize: '18px'
                }}
              >
                <strong>Grand Total</strong>
                <strong style={{ color: 'var(--primary)' }}>{formatINR(grandTotal)}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--danger)', fontSize: '14px' }}>
                <span>Remaining Due Balance</span>
                <strong>{formatINR(dueAmount)}</strong>
              </div>
            </div>

            <button
              type="submit"
              className="erp-btn erp-btn-primary"
              disabled={isSubmitting || products.length === 0}
              style={{ width: '100%', marginTop: '16px', padding: '12px' }}
            >
              {isSubmitting ? 'Generating Invoice...' : 'Generate & Issue Tax Invoice'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
