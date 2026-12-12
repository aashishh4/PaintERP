import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  FileText,
  Download,
  Search,
  CheckCircle2,
  AlertCircle,
  Truck,
  Calculator,
  ShieldCheck,
  Layers,
  ArrowRight
} from 'lucide-react';

export default function GstCompliancePage() {
  const [activeTab, setActiveTab] = useState('GSTR1'); // GSTR1, GSTR3B, EWAY, MONITORING
  const [gstr1Data, setGstr1Data] = useState(null);
  const [gstr3bData, setGstr3bData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [monitoringData, setMonitoringData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  // Date filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // E-way state
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [vehicleNo, setVehicleNo] = useState('MH-12-PQ-9988');
  const [transDistance, setTransDistance] = useState(150);
  const [ewayResult, setEwayResult] = useState(null);
  const [isGeneratingEway, setIsGeneratingEway] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchGstr1 = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const res = await api.get('/gst/gstr-1', { params });
      if (res.success) {
        setGstr1Data(res.data);
      } else {
        setError(res.message || 'Failed to load GSTR-1 data.');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load GSTR-1 data.');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchGstr3b = async () => {
    try {
      const params = {};
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const res = await api.get('/gst/gstr-3b', { params });
      if (res.success) {
        setGstr3bData(res.data);
      } else {
        setError(res.message || 'Failed to load GSTR-3B data.');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load GSTR-3B data.');
    }
  };

  const fetchInvoices = async () => {
    try {
      const res = await api.get('/invoices');
      if (res.success && Array.isArray(res.data)) {
        setInvoices(res.data);
        if (res.data.length > 0 && !selectedInvoiceId) {
          setSelectedInvoiceId(res.data[0]._id);
        }
      }
    } catch (err) {
      console.error('Failed to load invoices:', err);
    }
  };

  const fetchMonitoringOverview = async () => {
    try {
      const res = await api.get('/gst/admin/overview');
      if (res.success) {
        setMonitoringData(res.data);
      }
    } catch {
      // Fallback for non-admin tenants: fetch strictly tenant-scoped GST data
      try {
        const [retRes, filRes, chRes, audRes, healthRes] = await Promise.all([
          api.get('/gst/returns'),
          api.get('/gst/filings'),
          api.get('/gst/challans'),
          api.get('/gst/audit-logs'),
          api.get('/gst/gsp/health')
        ]);
        setMonitoringData({
          mode: 'MOCK',
          readOnly: true,
          partners: [],
          returns: retRes?.data || [],
          filings: filRes?.data || [],
          challans: chRes?.data?.challans || [],
          payments: chRes?.data?.payments || [],
          auditLogs: audRes?.data || [],
          gspHealth: healthRes?.data || null
        });
      } catch (fallbackErr) {
        console.error('Failed to load GST monitoring:', fallbackErr);
      }
    }
  };

  useEffect(() => {
    fetchGstr1();
    fetchGstr3b();
    fetchInvoices();
    fetchMonitoringOverview();
  }, [fromDate, toDate]);

  const handleDownloadGstr1Json = async () => {
    setError('');
    try {
      const params = {};
      if (fromDate) params.from = fromDate;
      if (toDate) params.to = toDate;
      const data = await api.get('/gst/gstr-1/export-json', { params });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `GSTR1_${data?.gstin || 'export'}_${data?.fp || 'period'}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || 'Failed to download GSTR-1 JSON');
    }
  };

  const handleGenerateEway = async (e) => {
    e.preventDefault();
    if (!selectedInvoiceId) return;
    setIsGeneratingEway(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/gst/eway-bill/json', {
        invoiceId: selectedInvoiceId,
        vehicleNumber: vehicleNo,
        approxDistanceKm: transDistance
      });
      if (res.success) {
        setEwayResult(res.data);
        setMessage('NIC E-Way Bill JSON created successfully!');
      } else {
        setError(res.message || 'Failed to generate E-Way bill');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Generation error');
    } finally {
      setIsGeneratingEway(false);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)' }}>
            GST Compliance & Statutory Returns
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Govt-ready GSTR-1 JSON export, GSTR-3B auto-computation and NIC E-Way Bill generator
          </p>
        </div>

        {/* Date Filter Bar */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="erp-input"
            style={{ width: '140px' }}
          />
          <span style={{ color: 'var(--navy-500)', fontSize: '12px' }}>to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="erp-input"
            style={{ width: '140px' }}
          />
        </div>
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

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '1px solid var(--navy-200)',
          marginBottom: '20px'
        }}
      >
        <button
          onClick={() => setActiveTab('GSTR1')}
          style={{
            padding: '10px 18px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer',
            border: 'none',
            borderBottom: activeTab === 'GSTR1' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'GSTR1' ? 'var(--primary)' : 'var(--navy-600)',
            background: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <FileText size={16} /> GSTR-1 Outward Supplies
        </button>

        <button
          onClick={() => setActiveTab('GSTR3B')}
          style={{
            padding: '10px 18px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer',
            border: 'none',
            borderBottom: activeTab === 'GSTR3B' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'GSTR3B' ? 'var(--primary)' : 'var(--navy-600)',
            background: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Calculator size={16} /> GSTR-3B Computation & Tax Liability
        </button>

        <button
          onClick={() => setActiveTab('EWAY')}
          style={{
            padding: '10px 18px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer',
            border: 'none',
            borderBottom: activeTab === 'EWAY' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'EWAY' ? 'var(--primary)' : 'var(--navy-600)',
            background: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Truck size={16} /> E-Way Bill JSON
        </button>

        <button
          onClick={() => setActiveTab('MONITORING')}
          style={{
            padding: '10px 18px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: 'pointer',
            border: 'none',
            borderBottom: activeTab === 'MONITORING' ? '2px solid var(--primary)' : '2px solid transparent',
            color: activeTab === 'MONITORING' ? 'var(--primary)' : 'var(--navy-600)',
            background: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <ShieldCheck size={16} /> Partner & Filing Monitoring (MOCK)
        </button>
      </div>

      {/* Tab 1: GSTR-1 */}
      {activeTab === 'GSTR1' && (
        <div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '16px'
            }}
          >
            <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--navy-800)' }}>
              Outward Supplies Breakdown (B2B, B2C, Credit Notes & HSN)
            </div>
            <button
              onClick={handleDownloadGstr1Json}
              className="erp-btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Download size={15} /> Download GSTR-1 JSON (GSTN Portal Format)
            </button>
          </div>

          {/* Table 4: B2B Invoices */}
          <div className="erp-card" style={{ padding: '16px', marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--navy-900)' }}>
                Table 4: B2B Invoices (Registered Dealers with GSTIN)
              </h3>
              <span className="erp-badge erp-badge-blue">
                {gstr1Data?.b2b?.length || 0} Invoices
              </span>
            </div>

            {gstr1Data?.b2b?.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--navy-500)' }}>
                No B2B invoices in this period
              </div>
            ) : (
              <div className="erp-table-container">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Buyer GSTIN</th>
                      <th>Buyer Name</th>
                      <th>Invoice #</th>
                      <th>Date</th>
                      <th style={{ textAlign: 'right' }}>Taxable Value</th>
                      <th style={{ textAlign: 'right' }}>CGST</th>
                      <th style={{ textAlign: 'right' }}>SGST</th>
                      <th style={{ textAlign: 'right' }}>IGST</th>
                      <th style={{ textAlign: 'right' }}>Invoice Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstr1Data?.b2b?.map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600, color: 'var(--primary)' }}>{row.gstin}</td>
                        <td>{row.partyName}</td>
                        <td style={{ fontWeight: 600 }}>{row.invoiceNumber}</td>
                        <td>{new Date(row.invoiceDate).toLocaleDateString('en-IN')}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.taxableValue?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.cgst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.sgst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.igst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{row.invoiceValue?.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Table 12: HSN Summary */}
          <div className="erp-card" style={{ padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--navy-900)' }}>
                Table 12: HSN-wise Outward Summary
              </h3>
              <span className="erp-badge erp-badge-purple">
                {gstr1Data?.hsnSummary?.length || 0} HSN Codes
              </span>
            </div>

            {gstr1Data?.hsnSummary?.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--navy-500)' }}>
                No HSN outward records in this period
              </div>
            ) : (
              <div className="erp-table-container">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>HSN Code</th>
                      <th>Description</th>
                      <th>UQC</th>
                      <th style={{ textAlign: 'right' }}>Total Qty</th>
                      <th style={{ textAlign: 'right' }}>Taxable Value</th>
                      <th style={{ textAlign: 'right' }}>CGST</th>
                      <th style={{ textAlign: 'right' }}>SGST</th>
                      <th style={{ textAlign: 'right' }}>IGST</th>
                      <th style={{ textAlign: 'right' }}>Total Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstr1Data?.hsnSummary?.map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{row.hsnCode}</td>
                        <td>{row.description}</td>
                        <td>{row.uqc}</td>
                        <td style={{ textAlign: 'right' }}>{row.totalQuantity}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.taxableValue?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.cgst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.sgst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right' }}>₹{row.igst?.toFixed(2)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>₹{row.totalValue?.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: GSTR-3B Computation */}
      {activeTab === 'GSTR3B' && (
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: '16px',
              marginBottom: '24px'
            }}
          >
            {/* Table 3.1 Card */}
            <div className="erp-card" style={{ padding: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-500)', marginBottom: '8px' }}>
                TABLE 3.1: OUTWARD SUPPLIES LIABILITY
              </div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '12px' }}>
                ₹{gstr3bData?.table31_outwardSupplies?.totalOutputTax?.toFixed(2) || '0.00'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--navy-600)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div>Taxable Value: ₹{gstr3bData?.table31_outwardSupplies?.taxableValue?.toFixed(2) || '0.00'}</div>
                <div>CGST: ₹{gstr3bData?.table31_outwardSupplies?.cgst?.toFixed(2) || '0.00'}</div>
                <div>SGST: ₹{gstr3bData?.table31_outwardSupplies?.sgst?.toFixed(2) || '0.00'}</div>
                <div>IGST: ₹{gstr3bData?.table31_outwardSupplies?.igst?.toFixed(2) || '0.00'}</div>
              </div>
            </div>

            {/* Table 4 Card */}
            <div className="erp-card" style={{ padding: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-500)', marginBottom: '8px' }}>
                TABLE 4: ELIGIBLE INPUT TAX CREDIT (ITC)
              </div>
              <div style={{ fontSize: '24px', fontWeight: 700, color: '#059669', marginBottom: '12px' }}>
                ₹{gstr3bData?.table4_eligibleItc?.totalItc?.toFixed(2) || '0.00'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--navy-600)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div>Inward Taxable: ₹{gstr3bData?.table4_eligibleItc?.taxableValue?.toFixed(2) || '0.00'}</div>
                <div>Input CGST: ₹{gstr3bData?.table4_eligibleItc?.cgst?.toFixed(2) || '0.00'}</div>
                <div>Input SGST: ₹{gstr3bData?.table4_eligibleItc?.sgst?.toFixed(2) || '0.00'}</div>
                <div>Input IGST: ₹{gstr3bData?.table4_eligibleItc?.igst?.toFixed(2) || '0.00'}</div>
              </div>
            </div>

            {/* Table 6.1 Card: Net Tax Payable */}
            <div className="erp-card" style={{ padding: '20px', border: '2px solid var(--primary)' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--primary)', marginBottom: '8px' }}>
                TABLE 6.1: NET TAX PAYABLE IN CASH
              </div>
              <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--navy-900)', marginBottom: '12px' }}>
                ₹{gstr3bData?.table61_taxPayable?.totalNetPayable?.toFixed(2) || '0.00'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--navy-600)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div>Net CGST: ₹{gstr3bData?.table61_taxPayable?.cgst?.toFixed(2) || '0.00'}</div>
                <div>Net SGST: ₹{gstr3bData?.table61_taxPayable?.sgst?.toFixed(2) || '0.00'}</div>
                <div>Net IGST: ₹{gstr3bData?.table61_taxPayable?.igst?.toFixed(2) || '0.00'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: E-Way Bill */}
      {activeTab === 'EWAY' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          {/* Left: Input Form */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '16px' }}>
              Generate NIC E-Way Bill JSON
            </h3>
            <form onSubmit={handleGenerateEway}>
              <div style={{ marginBottom: '14px' }}>
                <label className="erp-label">Select Sales Tax Invoice *</label>
                <select
                  required
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="erp-input"
                >
                  {invoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      {inv.invoiceNumber} - {inv.partyId?.name || inv.buyerDetails?.name} (₹{inv.grandTotal?.toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Transport Vehicle #</label>
                  <input
                    type="text"
                    required
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value)}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Distance (Km)</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={transDistance}
                    onChange={(e) => setTransDistance(Number(e.target.value))}
                    className="erp-input"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isGeneratingEway || !selectedInvoiceId}
                className="erp-btn-primary"
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <Truck size={16} />
                {isGeneratingEway ? 'Generating...' : 'Generate E-Way JSON'}
              </button>
            </form>
          </div>

          {/* Right: Output Preview */}
          <div className="erp-card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '16px' }}>
              NIC Schema Preview
            </h3>
            {ewayResult ? (
              <pre
                style={{
                  background: '#f8fafc',
                  padding: '16px',
                  borderRadius: '6px',
                  maxHeight: '400px',
                  overflowY: 'auto',
                  fontSize: '11px',
                  lineHeight: 1.5,
                  border: '1px solid var(--navy-200)'
                }}
              >
                {JSON.stringify(ewayResult, null, 2)}
              </pre>
            ) : (
              <div style={{ textAlign: 'center', padding: '60px', color: 'var(--navy-500)' }}>
                Select an invoice and click Generate to see the NIC-compliant E-Way Bill schema
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Partner & Filing Monitoring (MOCK / Read-Only) */}
      {activeTab === 'MONITORING' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="erp-alert" style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: '12px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
            MOCK / DEMO MODE (Read-Only Monitoring): Simulated GSP workflows only. Admin cannot file returns or initiate payments on behalf of Dealers or Distributors.
          </div>

          {/* GSP Adapter Health */}
          <div className="erp-card" style={{ padding: '18px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--navy-900)' }}>
              GSP Adapter Health
            </h3>
            <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
              {(monitoringData?.gspHealth?.available || []).map((gsp) => (
                <div key={gsp.providerCode} style={{ padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--navy-200)', background: '#f8fafc', minWidth: '240px' }}>
                  <div style={{ fontWeight: 700, fontSize: '13px' }}>
                    {gsp.providerCode} ({gsp.environment}) — {gsp.healthy ? 'HEALTHY' : 'DISABLED'}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--navy-600)', marginTop: '4px' }}>{gsp.note}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Dealer & Distributor GST Overview */}
          <div className="erp-card" style={{ padding: '18px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--navy-900)' }}>
              Dealer & Distributor GST Overview ({monitoringData?.partners?.length || 0})
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Business Name</th>
                    <th>Type</th>
                    <th>GSTIN</th>
                    <th>State</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(monitoringData?.partners || []).length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--navy-500)' }}>No partner overview rows available for current role.</td></tr>
                  ) : (
                    monitoringData.partners.map((p) => (
                      <tr key={p._id}>
                        <td>{p.businessName}</td>
                        <td>{p.sellerType}</td>
                        <td style={{ fontFamily: 'monospace' }}>{p.gstin || 'MISSING'}</td>
                        <td>{p.stateCode} {p.stateName ? `(${p.stateName})` : ''}</td>
                        <td>{p.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Returns & Failed/Pending Filings */}
          <div className="erp-card" style={{ padding: '18px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--navy-900)' }}>
              GST Return & Filing Status (ARN / Failures)
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Business / GSTIN</th>
                    <th>Return</th>
                    <th>Period</th>
                    <th>Status</th>
                    <th>Mock ARN</th>
                  </tr>
                </thead>
                <tbody>
                  {(monitoringData?.returns || []).length === 0 ? (
                    <tr><td colSpan="5" style={{ textAlign: 'center', color: 'var(--navy-500)' }}>No GST returns prepared yet.</td></tr>
                  ) : (
                    monitoringData.returns.map((r) => (
                      <tr key={r._id}>
                        <td>{r.sellerId?.businessName || r.gstin}</td>
                        <td>{r.returnType}</td>
                        <td>{r.returnPeriod}</td>
                        <td><strong>{r.status}</strong></td>
                        <td style={{ fontFamily: 'monospace' }}>{r.arn || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Challans & Payments */}
          <div className="erp-card" style={{ padding: '18px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--navy-900)' }}>
              PMT-06 Challan & Payment Status (CPIN / CIN)
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>GSTIN</th>
                    <th>CPIN</th>
                    <th>Period</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Mock CIN</th>
                  </tr>
                </thead>
                <tbody>
                  {(monitoringData?.challans || []).length === 0 ? (
                    <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--navy-500)' }}>No mock challans generated yet.</td></tr>
                  ) : (
                    monitoringData.challans.map((c) => {
                      const pay = (monitoringData?.payments || []).find((p) => p.challanId === c._id);
                      return (
                        <tr key={c._id}>
                          <td style={{ fontFamily: 'monospace' }}>{c.gstin}</td>
                          <td style={{ fontFamily: 'monospace' }}>{c.cpin}</td>
                          <td>{c.returnPeriod}</td>
                          <td>₹{Number(c.totalAmount || 0).toFixed(2)}</td>
                          <td><strong>{c.status}</strong></td>
                          <td style={{ fontFamily: 'monospace' }}>{pay?.cin || '-'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* GST Audit Logs */}
          <div className="erp-card" style={{ padding: '18px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', color: 'var(--navy-900)' }}>
              Immutable GST Audit Logs (Latest 100)
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Period</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {(monitoringData?.auditLogs || []).length === 0 ? (
                    <tr><td colSpan="6" style={{ textAlign: 'center', color: 'var(--navy-500)' }}>No GST audit logs recorded yet.</td></tr>
                  ) : (
                    monitoringData.auditLogs.map((log) => (
                      <tr key={log._id}>
                        <td>{log.action}</td>
                        <td>{log.entityType}</td>
                        <td>{log.returnPeriod || '-'}</td>
                        <td>{log.userRole}</td>
                        <td>{log.status}</td>
                        <td>{new Date(log.createdAt).toLocaleString()}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}