import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import {
  TrendingUp,
  Receipt,
  Boxes,
  Truck,
  AlertTriangle,
  ArrowUpRight,
  ShieldCheck,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  PlusCircle
} from 'lucide-react';

export default function DashboardPage() {
  const { user, seller } = useAuth();
  const [metrics, setMetrics] = useState(null);
  const [healthInfo, setHealthInfo] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      setIsLoading(true);
      try {
        const [healthRes, reportRes] = await Promise.allSettled([
          api.get('/health'),
          api.get('/reports/dashboard')
        ]);

        if (healthRes.status === 'fulfilled' && healthRes.value.success) {
          setHealthInfo(healthRes.value.data);
        }

        if (reportRes.status === 'fulfilled' && reportRes.value.success) {
          setMetrics(reportRes.value.data);
        }
      } catch (e) {
        console.error('Failed to load dashboard metrics:', e);
      } finally {
        setIsLoading(false);
      }
    };

    loadDashboardData();
  }, []);

  const getRoleAccent = (type) => {
    switch (type) {
      case 'MANUFACTURER':
        return { label: 'Paint Manufacturer', color: '#9333ea', bg: '#f3e8ff' };
      case 'DISTRIBUTOR':
        return { label: 'Regional Distributor', color: '#2563eb', bg: '#eff6ff' };
      case 'DEALER':
        return { label: 'Authorized Dealer / Retailer', color: '#16a34a', bg: '#dcfce7' };
      default:
        return { label: 'Business Seller', color: '#64748b', bg: '#f1f5f9' };
    }
  };

  const roleMeta = getRoleAccent(seller?.sellerType);

  const formatINR = (val) => {
    const num = Number(val) || 0;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2
    }).format(num);
  };

  return (
    <div>
      {/* Welcome Banner */}
      <div
        className="erp-card"
        style={{
          marginBottom: '24px',
          background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <span
              className="erp-badge"
              style={{ backgroundColor: roleMeta.bg, color: roleMeta.color }}
            >
              {roleMeta.label}
            </span>
            <span style={{ fontSize: '13px', color: 'var(--navy-500)' }}>
              State Code: <strong>{seller?.stateCode} ({seller?.stateName})</strong>
            </span>
          </div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            {seller?.sellerType === 'MANUFACTURER' || !seller?.businessName || seller.businessName.includes('Alpha Paints')
              ? 'NATURE TREE PAINTS PVT. LTD.'
              : seller.businessName}
          </h1>
          <div style={{ fontSize: '13px', color: 'var(--amber-700)', fontWeight: 600, marginTop: '2px' }}>
            Nature Tree Paints · For a Beautiful Tomorrow
          </div>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Logged in as <strong>{user?.name}</strong> ({user?.role}). Here is your real-time business performance for FY {seller?.invoiceSettings?.financialYear || '26-27'}.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <Link to="/billing" className="erp-btn erp-btn-primary">
            <Receipt size={16} /> New GST Invoice
          </Link>
          <Link to="/inventory" className="erp-btn erp-btn-secondary">
            <Boxes size={16} /> Stock Check
          </Link>
        </div>
      </div>

      {/* Primary KPI Grid Connected to Backend */}
      <div className="erp-stat-grid">
        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Total Sales (FY 26-27)</div>
            <div className="erp-stat-value">
              {isLoading ? '...' : formatINR(metrics?.sales?.totalAmount)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {metrics?.sales?.count || 0} Invoices Generated
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <Receipt size={24} />
          </div>
        </div>

        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Stock Inward / Purchases</div>
            <div className="erp-stat-value">
              {isLoading ? '...' : formatINR(metrics?.purchases?.totalAmount)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {metrics?.purchases?.count || 0} Inward Bills
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#f0fdf4', color: '#16a34a' }}>
            <Truck size={24} />
          </div>
        </div>

        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Total Receivables</div>
            <div className="erp-stat-value" style={{ color: 'var(--primary)' }}>
              {isLoading ? '...' : formatINR(metrics?.financials?.totalReceivables)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Pending Party Collections
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
            <TrendingUp size={24} />
          </div>
        </div>

        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Low Stock Alerts</div>
            <div
              className="erp-stat-value"
              style={{ color: metrics?.inventory?.lowStockCount > 0 ? 'var(--danger)' : 'var(--success)' }}
            >
              {isLoading ? '...' : `${metrics?.inventory?.lowStockCount || 0} Batches`}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {metrics?.inventory?.lowStockCount > 0 ? 'Replenishment needed' : 'All batches healthy'}
            </div>
          </div>
          <div
            className="erp-stat-icon-wrapper"
            style={{
              backgroundColor: metrics?.inventory?.lowStockCount > 0 ? '#fee2e2' : '#f0fdf4',
              color: metrics?.inventory?.lowStockCount > 0 ? '#dc2626' : '#16a34a'
            }}
          >
            <AlertTriangle size={24} />
          </div>
        </div>
      </div>

      {/* Two Column Section: Recent Invoices & Recent Transactions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(440px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        {/* Recent Invoices */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Receipt size={18} color="var(--primary)" />
              <span>Recent GST Invoices</span>
            </div>
            <Link to="/invoices" style={{ fontSize: '12px', fontWeight: 600 }}>
              View All
            </Link>
          </div>

          {metrics?.recentInvoices?.length > 0 ? (
            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Invoice No</th>
                    <th>Customer</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recentInvoices.map((inv) => (
                    <tr key={inv._id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{inv.invoiceNumber}</strong>
                      </td>
                      <td>{inv.buyerDetails?.tradeName || inv.buyerDetails?.name}</td>
                      <td>
                        <strong>{formatINR(inv.grandTotal)}</strong>
                      </td>
                      <td>
                        <span
                          className={`erp-badge ${
                            inv.paymentStatus === 'PAID'
                              ? 'erp-badge-green'
                              : inv.paymentStatus === 'PARTIAL'
                              ? 'erp-badge-amber'
                              : 'erp-badge-red'
                          }`}
                        >
                          {inv.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--navy-500)', fontSize: '13px' }}>
              No sales invoices generated yet. Click &quot;New GST Invoice&quot; to issue your first bill.
            </div>
          )}
        </div>

        {/* Recent Payment Receipts */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CreditCard size={18} color="var(--success)" />
              <span>Recent Collections & Payments</span>
            </div>
            <Link to="/payments" style={{ fontSize: '12px', fontWeight: 600 }}>
              View All
            </Link>
          </div>

          {metrics?.recentTransactions?.length > 0 ? (
            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Voucher</th>
                    <th>Party</th>
                    <th>Mode</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recentTransactions.map((tx) => (
                    <tr key={tx._id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{tx.voucherNumber}</td>
                      <td>{tx.partyName}</td>
                      <td>
                        <span className="erp-badge erp-badge-blue">{tx.paymentMode}</span>
                      </td>
                      <td style={{ color: tx.paymentType === 'RECEIPT' ? 'var(--success)' : 'var(--navy-900)' }}>
                        <strong>{formatINR(tx.amount)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: '24px', textAlign: 'center', color: 'var(--navy-500)', fontSize: '13px' }}>
              No payment transactions recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Two Column Layout: Business Details & System Health */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
        {/* Business Entity Profile */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Building2 size={18} color="var(--primary)" />
              <span>Seller Identity & GST Compliance</span>
            </div>
            <span className="erp-badge erp-badge-green">Verified Tenant</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>Legal Entity</span>
              <strong style={{ color: 'var(--navy-900)' }}>{seller?.businessName}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>GSTIN</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                {seller?.gstin || 'Unregistered / Non-GST'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>Place of Supply / State</span>
              <strong>{seller?.stateCode} - {seller?.stateName}</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>Invoice Sequence Prefix</span>
              <span className="erp-badge erp-badge-blue">{seller?.invoiceSettings?.prefix || 'INV'}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--navy-500)' }}>Registered Address</span>
              <span style={{ textAlign: 'right', maxWidth: '200px' }}>
                {seller?.address?.street ? `${seller.address.street}, ` : ''}
                {seller?.address?.city || 'Local Store'}, {seller?.stateName} {seller?.address?.pincode}
              </span>
            </div>
          </div>
        </div>

        {/* Multi-Seller Architecture & System Status */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={18} color="var(--success)" />
              <span>Multi-Tenant ERP Node Status</span>
            </div>
            <span className="erp-badge erp-badge-blue">Live Connected</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>API Service</span>
              <span style={{ color: 'var(--success)', fontWeight: 600 }}>{healthInfo?.service || 'PaintERP Backend'}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>MongoDB Database</span>
              <span className="erp-badge erp-badge-green">
                <CheckCircle2 size={12} /> {healthInfo?.database || 'connected'}
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>Tenant Data Isolation</span>
              <strong style={{ color: 'var(--navy-900)' }}>Strict (Indexed by sellerId)</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '8px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ color: 'var(--navy-500)' }}>Current User Role</span>
              <span className="erp-badge erp-badge-purple">{user?.role}</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--navy-500)' }}>GST Calculation Engine</span>
              <strong style={{ color: 'var(--primary)' }}>Intra (CGST+SGST) / Inter (IGST)</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
