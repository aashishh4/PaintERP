import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  BarChart3,
  FileText,
  TrendingUp,
  Download,
  Calendar,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';

export default function ReportsPage() {
  const { seller } = useAuth();
  const [gstSummary, setGstSummary] = useState(null);
  const [dashboardMetrics, setDashboardMetrics] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadReports = async () => {
      setIsLoading(true);
      try {
        const [gstRes, dashRes] = await Promise.all([
          api.get('/reports/gst-summary'),
          api.get('/reports/dashboard')
        ]);

        if (gstRes.success) setGstSummary(gstRes.data);
        if (dashRes.success) setDashboardMetrics(dashRes.data);
      } catch (err) {
        console.error('Failed to load reports:', err);
      } finally {
        setIsLoading(false);
      }
    };
    loadReports();
  }, []);

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val || 0);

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
            GST & Business Financial Reports
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Audited tax summaries for GSTR-1, GSTR-3B helper, and sales/purchase margin analysis
          </p>
        </div>

        <button onClick={() => window.print()} className="erp-btn erp-btn-secondary">
          <Download size={16} /> Export / Print Summary
        </button>
      </div>

      {/* GSTR-1 Tax Summary Card */}
      <div className="erp-card" style={{ marginBottom: '24px' }}>
        <div className="erp-card-header">
          <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileText size={18} color="var(--primary)" />
            <span>GSTR-1 Tax Computation Table (Sales Invoices)</span>
          </div>
          <span className="erp-badge erp-badge-blue">FY {seller?.invoiceSettings?.financialYear || '26-27'}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '20px' }}>
          <div style={{ padding: '14px', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Total Taxable Value</div>
            <strong style={{ fontSize: '18px', color: 'var(--navy-900)' }}>
              {formatINR(gstSummary?.totalTaxableValue)}
            </strong>
          </div>

          <div style={{ padding: '14px', backgroundColor: '#eff6ff', borderRadius: 'var(--radius-md)', border: '1px solid var(--primary-border)' }}>
            <div style={{ fontSize: '12px', color: 'var(--primary)' }}>Central Tax (CGST)</div>
            <strong style={{ fontSize: '18px', color: 'var(--primary)' }}>
              {formatINR(gstSummary?.totalCGST)}
            </strong>
          </div>

          <div style={{ padding: '14px', backgroundColor: '#eff6ff', borderRadius: 'var(--radius-md)', border: '1px solid var(--primary-border)' }}>
            <div style={{ fontSize: '12px', color: 'var(--primary)' }}>State Tax (SGST)</div>
            <strong style={{ fontSize: '18px', color: 'var(--primary)' }}>
              {formatINR(gstSummary?.totalSGST)}
            </strong>
          </div>

          <div style={{ padding: '14px', backgroundColor: '#f3e8ff', borderRadius: 'var(--radius-md)', border: '1px solid #e9d5ff' }}>
            <div style={{ fontSize: '12px', color: '#9333ea' }}>Integrated Tax (IGST)</div>
            <strong style={{ fontSize: '18px', color: '#9333ea' }}>
              {formatINR(gstSummary?.totalIGST)}
            </strong>
          </div>

          <div style={{ padding: '14px', backgroundColor: '#f0fdf4', borderRadius: 'var(--radius-md)', border: '1px solid #bbf7d0' }}>
            <div style={{ fontSize: '12px', color: 'var(--success)' }}>Total Tax Collected</div>
            <strong style={{ fontSize: '18px', color: 'var(--success)' }}>
              {formatINR(gstSummary?.totalTax)}
            </strong>
          </div>
        </div>

        {/* GST Invoice Classification Table */}
        <div className="erp-table-container">
          <table className="erp-table">
            <thead>
              <tr>
                <th>GSTR-1 Classification</th>
                <th>Description</th>
                <th>Invoices Count</th>
                <th>Tax Treatment</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>Table 4: B2B Invoices</strong>
                </td>
                <td>Supplies made to GST registered dealers, distributors, and contractors</td>
                <td>
                  <span className="erp-badge erp-badge-blue">{gstSummary?.b2bCount || 0} Invoices</span>
                </td>
                <td>Eligible for Input Tax Credit (ITC) to buyer</td>
              </tr>
              <tr>
                <td>
                  <strong>Table 7: B2C (Small / Retail)</strong>
                </td>
                <td>Supplies made to unregistered retail end-users and walk-ins</td>
                <td>
                  <span className="erp-badge erp-badge-green">{gstSummary?.b2cCount || 0} Invoices</span>
                </td>
                <td>Retail billing / Cash memo with tax included</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* P&L and Margin Overview */}
      <div className="erp-card">
        <div className="erp-card-header">
          <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TrendingUp size={18} color="var(--success)" />
            <span>Sales vs Purchase Valuation</span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
          <div style={{ padding: '16px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Total Billed Sales (Revenue)</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
              {formatINR(dashboardMetrics?.sales?.totalAmount)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Across {dashboardMetrics?.sales?.count || 0} sales invoices
            </div>
          </div>

          <div style={{ padding: '16px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Total Inward Material Cost</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
              {formatINR(dashboardMetrics?.purchases?.totalAmount)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Across {dashboardMetrics?.purchases?.count || 0} purchase GRNs
            </div>
          </div>

          <div style={{ padding: '16px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Current Party Receivables</div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
              {formatINR(dashboardMetrics?.financials?.totalReceivables)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Pending from customers and dealers
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
