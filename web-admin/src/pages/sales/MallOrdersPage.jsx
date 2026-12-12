import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  X
} from 'lucide-react';
import api from '../../services/api';

const formatInr = (val) =>
  `₹${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const ROUTING_STATUS_OPTIONS = [
  'ALL',
  'WAITING_FOR_DISTRIBUTOR',
  'DISTRIBUTOR_ACCEPTED',
  'DISTRIBUTOR_REJECTED',
  'DISTRIBUTOR_UNABLE_TO_FULFIL',
  'COMPANY_FALLBACK',
  'COMPANY_PROCESSING',
  'INVOICED',
  'COMPLETED',
  'CANCELLED'
];

const getRoutingBadgeStyle = (status) => {
  switch (status) {
    case 'WAITING_FOR_DISTRIBUTOR':
      return { bg: 'var(--warning-bg)', color: 'var(--warning)' };
    case 'DISTRIBUTOR_ACCEPTED':
    case 'COMPANY_PROCESSING':
      return { bg: 'var(--info-bg)', color: 'var(--info)' };
    case 'DISTRIBUTOR_REJECTED':
    case 'DISTRIBUTOR_UNABLE_TO_FULFIL':
    case 'COMPANY_FALLBACK':
      return { bg: 'var(--danger-bg)', color: 'var(--danger)' };
    case 'INVOICED':
    case 'COMPLETED':
      return { bg: 'var(--success-bg)', color: 'var(--success)' };
    default:
      return { bg: 'var(--bg-subtle)', color: 'var(--navy-700)' };
  }
};

export default function MallOrdersPage() {
  const [activeTab, setActiveTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [partners, setPartners] = useState([]);

  // Filters
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [distributorFilter, setDistributorFilter] = useState('ALL');
  const [routingFilter, setRoutingFilter] = useState('ALL');
  const [billingFilter, setBillingFilter] = useState('ALL');
  const [invoiceFilter, setInvoiceFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [invoicingId, setInvoicingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderTimeline, setOrderTimeline] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ordersRes, partnersRes] = await Promise.all([
        api.get('/integrations/mall/company/orders?limit=200'),
        api.get('/integrations/mall/company/partners')
      ]);
      setOrders(Array.isArray(ordersRes?.data) ? ordersRes.data : []);
      setPartners(Array.isArray(partnersRes?.data) ? partnersRes.data : []);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load NTP Partner Orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleManualSync = async () => {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await api.post('/integrations/mall/company/sync-orders', { limit: 100 });
      setNotice(res?.message || 'Synced NTP orders successfully.');
      await loadData();
    } catch (err) {
      setError(err?.message || 'Failed to sync NTP orders.');
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenOrderDetail = async (order) => {
    setSelectedOrder(order);
    setOrderTimeline([]);
    try {
      const res = await api.get(`/integrations/mall/company/orders/${order._id}`);
      if (res?.success && res.data) {
        setSelectedOrder(res.data);
        setOrderTimeline(Array.isArray(res.data.timeline) ? res.data.timeline : []);
      }
    } catch {
      // keep summary order open if detail fetch fails
    }
  };

  const handleGenerateCompanyInvoice = async (order) => {
    setInvoicingId(order._id);
    setError('');
    setNotice('');
    try {
      const res = await api.post(`/integrations/mall/orders/${order._id}/generate-invoice`);
      setNotice(res?.message || 'Company GST Invoice generated successfully.');
      await loadData();
      if (selectedOrder?._id === order._id) {
        await handleOpenOrderDetail(order);
      }
    } catch (err) {
      setError(err?.message || 'Failed to generate Company GST Invoice.');
    } finally {
      setInvoicingId('');
    }
  };

  const districts = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => {
      if (o.district) set.add(o.district);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [orders]);

  const distributors = useMemo(() => {
    const set = new Set();
    orders.forEach((o) => {
      const d = o.assignedDistributorEmail || o.distributorSellerId?.businessName;
      if (d) set.add(d);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [orders]);

  const summary = useMemo(() => {
    const counts = {
      total: orders.length,
      waitingDistributor: 0,
      distributorAccepted: 0,
      distributorRejected: 0,
      companyFallback: 0,
      companyProcessing: 0,
      invoiced: 0,
      completed: 0
    };
    orders.forEach((o) => {
      const rs = o.routingStatus;
      if (rs === 'WAITING_FOR_DISTRIBUTOR') counts.waitingDistributor += 1;
      else if (rs === 'DISTRIBUTOR_ACCEPTED') counts.distributorAccepted += 1;
      else if (rs === 'DISTRIBUTOR_REJECTED' || rs === 'DISTRIBUTOR_UNABLE_TO_FULFIL')
        counts.distributorRejected += 1;
      else if (rs === 'COMPANY_FALLBACK') counts.companyFallback += 1;
      else if (rs === 'COMPANY_PROCESSING') counts.companyProcessing += 1;
      else if (rs === 'INVOICED' || o.invoiceId) counts.invoiced += 1;
      if (rs === 'COMPLETED' || ['DELIVERED', 'SETTLED'].includes(o.status)) counts.completed += 1;
    });
    return counts;
  }, [orders]);

  const filteredOrders = orders.filter((o) => {
    if (districtFilter !== 'ALL' && o.district !== districtFilter) return false;
    const distKey = o.assignedDistributorEmail || o.distributorSellerId?.businessName || '';
    if (distributorFilter !== 'ALL' && distKey !== distributorFilter) return false;
    if (routingFilter !== 'ALL' && o.routingStatus !== routingFilter) return false;
    if (billingFilter !== 'ALL' && o.billingResponsibility !== billingFilter) return false;
    if (invoiceFilter === 'INVOICED' && !o.invoiceId && !o.dispatch?.companyInvoiceId) return false;
    if (invoiceFilter === 'NOT_INVOICED' && (o.invoiceId || o.dispatch?.companyInvoiceId))
      return false;
    if (fromDate && new Date(o.orderDate) < new Date(fromDate)) return false;
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      if (new Date(o.orderDate) > end) return false;
    }

    const q = search.trim().toLowerCase();
    if (!q) return true;
    const haystack = [
      o.externalOrderNumber,
      o.externalOrderId,
      o.dealerName,
      o.dealerEmail,
      o.dealerMobile,
      o.district,
      o.assignedDistributorEmail,
      o.distributorSellerId?.businessName,
      o.dealerSellerId?.businessName,
      o.companyPartyId?.name
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const filteredPartners = partners.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.seller?.businessName || '').toLowerCase().includes(q) ||
      (p.user?.email || '').toLowerCase().includes(q) ||
      (p.seller?.gstin || '').toLowerCase().includes(q)
    );
  });

  const summaryCards = [
    { label: 'Total Mall Orders', value: summary.total, color: 'var(--navy-900)' },
    { label: 'Waiting for Distributor', value: summary.waitingDistributor, color: 'var(--warning)' },
    { label: 'Distributor Accepted', value: summary.distributorAccepted, color: 'var(--info)' },
    { label: 'Distributor Rejected', value: summary.distributorRejected, color: 'var(--danger)' },
    { label: 'Company Fallback', value: summary.companyFallback, color: 'var(--danger)' },
    { label: 'Company Processing', value: summary.companyProcessing, color: 'var(--primary)' },
    { label: 'Invoiced Orders', value: summary.invoiced, color: 'var(--brand-emerald)' },
    { label: 'Completed Orders', value: summary.completed, color: 'var(--success)' }
  ];

  return (
    <div style={{ padding: '24px', maxWidth: '1440px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            Partner Orders &amp; District Routing (NTP)
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Read-only NTP sync with District Distributor routing, Company Fallback visibility, and GST billing responsibility.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleManualSync}
            disabled={syncing}
            className="erp-btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing NTP...' : 'Sync Orders'}
          </button>
          <button
            type="button"
            onClick={loadData}
            className="erp-btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </div>

      {/* 8 Dashboard Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
        {summaryCards.map((c) => (
          <div key={c.label} className="erp-card" style={{ padding: '14px 16px' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy-500)', textTransform: 'uppercase' }}>
              {c.label}
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: c.color, marginTop: '6px' }}>
              {c.value}
            </div>
          </div>
        ))}
      </div>

      {notice ? (
        <div className="erp-alert erp-alert-success">
          <CheckCircle2 size={16} /> {notice}
        </div>
      ) : null}
      {error ? (
        <div className="erp-alert erp-alert-error">
          <AlertCircle size={16} /> {error}
        </div>
      ) : null}

      {/* Tabs & Filters */}
      <div className="erp-card" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={activeTab === 'orders' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            >
              <ShoppingBag size={15} />
              Partner Orders ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('partners')}
              className={activeTab === 'partners' ? 'erp-btn-primary' : 'erp-btn-secondary'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
            >
              <Store size={15} />
              Synced Dealers &amp; Distributors ({partners.length})
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--navy-400)' }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order, dealer, district, email..."
              className="erp-input"
              style={{ paddingLeft: '36px', width: '280px' }}
            />
          </div>
        </div>

        {activeTab === 'orders' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <select value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)} className="erp-input" style={{ width: '155px' }}>
              {districts.map((d) => (
                <option key={d} value={d}>{d === 'ALL' ? 'All Districts' : d}</option>
              ))}
            </select>
            <select value={distributorFilter} onChange={(e) => setDistributorFilter(e.target.value)} className="erp-input" style={{ width: '185px' }}>
              {distributors.map((d) => (
                <option key={d} value={d}>{d === 'ALL' ? 'All Distributors' : d}</option>
              ))}
            </select>
            <select value={routingFilter} onChange={(e) => setRoutingFilter(e.target.value)} className="erp-input" style={{ width: '190px' }}>
              {ROUTING_STATUS_OPTIONS.map((r) => (
                <option key={r} value={r}>{r === 'ALL' ? 'All Routing Statuses' : r}</option>
              ))}
            </select>
            <select value={billingFilter} onChange={(e) => setBillingFilter(e.target.value)} className="erp-input" style={{ width: '160px' }}>
              <option value="ALL">All Billing Owners</option>
              <option value="DISTRIBUTOR">Distributor Billing</option>
              <option value="COMPANY">Company Billing</option>
              <option value="UNASSIGNED">Unassigned</option>
            </select>
            <select value={invoiceFilter} onChange={(e) => setInvoiceFilter(e.target.value)} className="erp-input" style={{ width: '150px' }}>
              <option value="ALL">All Invoices</option>
              <option value="INVOICED">Invoiced</option>
              <option value="NOT_INVOICED">Pending Invoice</option>
            </select>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input" style={{ width: '140px' }} />
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input" style={{ width: '140px' }} />
          </div>
        ) : null}
      </div>

      {/* Main Table */}
      {activeTab === 'orders' ? (
        <div className="erp-card" style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Order ID</th>
                <th>Order Date</th>
                <th>Dealer</th>
                <th>District / State</th>
                <th>Assigned Distributor</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th>Routing Status</th>
                <th>Billing Owner</th>
                <th>Invoice</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '32px', color: 'var(--navy-500)' }}>
                    {loading ? 'Loading partner orders...' : 'No NTP partner orders match current filters.'}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => {
                  const badge = getRoutingBadgeStyle(o.routingStatus);
                  const invNo = o.invoiceNumber || o.invoiceId?.invoiceNumber || o.dispatch?.companyInvoiceNumber || '';
                  const canCompanyInvoice =
                    o.billingResponsibility === 'COMPANY' && !invNo && o.routingStatus !== 'CANCELLED';
                  return (
                    <tr key={o._id}>
                      <td style={{ fontWeight: 700, color: 'var(--navy-900)' }}>
                        {o.externalOrderNumber || o.externalOrderId}
                      </td>
                      <td style={{ color: 'var(--navy-600)' }}>
                        {o.orderDate ? new Date(o.orderDate).toLocaleDateString('en-IN') : '-'}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                          {o.dealerName || o.dealerSellerId?.businessName || o.companyPartyId?.name || '-'}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--navy-500)' }}>
                          {o.dealerMobile || o.dealerEmail || ''}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{o.district || '-'}</div>
                        <div style={{ fontSize: '11.5px', color: 'var(--navy-500)' }}>{o.state || ''}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {o.distributorSellerId?.businessName || o.distributorName || o.assignedDistributorEmail || 'Direct Company'}
                        </div>
                        {o.companyFallback?.isFallback ? (
                          <div style={{ fontSize: '11px', color: 'var(--danger)', fontWeight: 600 }}>
                            Fallback from: {o.companyFallback.previousDistributorEmail || 'Distributor'}
                          </div>
                        ) : null}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>
                        {formatInr(o.totals?.grandTotal)}
                      </td>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontSize: '11px',
                            fontWeight: 700,
                            background: badge.bg,
                            color: badge.color
                          }}
                        >
                          {o.routingStatus || o.status}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, fontSize: '12px' }}>
                        {o.billingResponsibility || o.fulfilmentOwner || 'COMPANY'}
                      </td>
                      <td style={{ fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
                        {invNo ? (
                          <span style={{ color: 'var(--success)', fontWeight: 700 }}>{invNo}</span>
                        ) : (
                          <span style={{ color: 'var(--navy-400)' }}>Pending</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenOrderDetail(o)}
                            className="erp-btn-secondary"
                            style={{ padding: '5px 10px', fontSize: '12px' }}
                          >
                            Details
                          </button>
                          {canCompanyInvoice ? (
                            <button
                              type="button"
                              onClick={() => handleGenerateCompanyInvoice(o)}
                              disabled={invoicingId === o._id}
                              className="erp-btn-primary"
                              style={{ padding: '5px 10px', fontSize: '12px' }}
                            >
                              {invoicingId === o._id ? 'Billing...' : 'Bill GST'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="erp-card" style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Business Name</th>
                <th>Role</th>
                <th>Email &amp; Phone</th>
                <th>GSTIN</th>
                <th style={{ textAlign: 'right' }}>Partner Orders</th>
                <th style={{ textAlign: 'right' }}>Purchases</th>
                <th style={{ textAlign: 'right' }}>Invoices</th>
                <th style={{ textAlign: 'right' }}>Stock Batches</th>
              </tr>
            </thead>
            <tbody>
              {filteredPartners.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '32px', color: 'var(--navy-500)' }}>
                    {loading ? 'Loading synced partners...' : 'No synced Dealers or Distributors found.'}
                  </td>
                </tr>
              ) : (
                filteredPartners.map((p) => (
                  <tr key={p.mappingId}>
                    <td style={{ fontWeight: 700 }}>{p.seller?.businessName || '-'}</td>
                    <td>{p.role}</td>
                    <td>
                      <div>{p.user?.email || p.seller?.contact?.email || '-'}</div>
                      <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                        {p.user?.phone || p.seller?.contact?.phone || ''}
                      </div>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                      {p.seller?.gstin || 'N/A'}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.stats?.externalOrdersCount ?? 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.stats?.purchasesCount ?? 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.stats?.invoicesCount ?? 0}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{p.stats?.batchesCount ?? 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Order Detail + Timeline Modal */}
      {selectedOrder ? (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            padding: '16px'
          }}
        >
          <div className="erp-card" style={{ width: '100%', maxWidth: '720px', maxHeight: '88vh', overflowY: 'auto', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px', marginBottom: '16px' }}>
              <div>
                <h2 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                  Order {selectedOrder.externalOrderNumber || selectedOrder.externalOrderId}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  Routing: <strong>{selectedOrder.routingStatus}</strong> · Billing Owner: <strong>{selectedOrder.billingResponsibility}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="erp-btn-secondary" style={{ padding: '6px' }}>
                <X size={18} />
              </button>
            </div>

            {/* Dealer, Distributor & District Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '16px' }}>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy-500)' }}>DEALER DETAILS</div>
                <div style={{ fontWeight: 700, marginTop: '4px' }}>{selectedOrder.dealerName || selectedOrder.dealerSellerId?.businessName || '-'}</div>
                <div style={{ fontSize: '12px' }}>{selectedOrder.dealerEmail || '-'}</div>
                <div style={{ fontSize: '12px' }}>{selectedOrder.dealerMobile || '-'}</div>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy-500)' }}>DISTRICT &amp; DISTRIBUTOR</div>
                <div style={{ fontWeight: 700, marginTop: '4px' }}>{selectedOrder.district || '-'}, {selectedOrder.state || '-'}</div>
                <div style={{ fontSize: '12px' }}>Assigned: {selectedOrder.assignedDistributorEmail || 'Direct Company'}</div>
                <div style={{ fontSize: '12px' }}>Decision: {selectedOrder.distributorDecision?.decision || 'PENDING'}</div>
              </div>
              <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-subtle)' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--navy-500)' }}>FALLBACK &amp; INVOICE</div>
                <div style={{ fontWeight: 700, marginTop: '4px' }}>
                  {selectedOrder.companyFallback?.isFallback ? 'COMPANY FALLBACK' : selectedOrder.fulfilmentOwner}
                </div>
                <div style={{ fontSize: '12px' }}>{selectedOrder.companyFallback?.reason || '-'}</div>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--success)' }}>
                  Invoice: {selectedOrder.invoiceNumber || selectedOrder.invoiceId?.invoiceNumber || 'Pending'}
                </div>
              </div>
            </div>

            {/* Products */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
              {(selectedOrder.items || []).map((it, idx) => (
                <div key={`${it.externalProductId || idx}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-subtle)', fontSize: '13px' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{it.productName} ({it.packSize})</div>
                    <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                      SKU: {it.skuCode || '-'} · Qty: {it.quantity} × {formatInr(it.unitPrice)} · GST {it.gstRate ?? 18}%
                    </div>
                  </div>
                  <div style={{ fontWeight: 700 }}>{formatInr(it.lineTotal)}</div>
                </div>
              ))}
            </div>

            {/* Tax Totals */}
            <div style={{ padding: '12px', borderRadius: '8px', background: 'var(--bg-subtle)', fontSize: '13px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Taxable Amount</span>
                <span>{formatInr(selectedOrder.totals?.taxableTotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>CGST / SGST / IGST</span>
                <span>
                  {formatInr(selectedOrder.totals?.cgstTotal)} / {formatInr(selectedOrder.totals?.sgstTotal)} / {formatInr(selectedOrder.totals?.igstTotal)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: '15px', marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
                <span>Grand Total</span>
                <span>{formatInr(selectedOrder.totals?.grandTotal)}</span>
              </div>
            </div>

            {/* Immutable Order Timeline */}
            <div>
              <h3 style={{ fontSize: '14px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
                <Clock size={15} /> Order Routing &amp; Billing Timeline
              </h3>
              {orderTimeline.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>No timeline events logged yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {orderTimeline.map((ev) => (
                    <div key={ev._id} style={{ padding: '8px 12px', borderLeft: '3px solid var(--primary)', background: '#f8fafc', fontSize: '12px' }}>
                      <div style={{ fontWeight: 700 }}>
                        {ev.eventType} ({ev.previousStatus ? `${ev.previousStatus} → ` : ''}{ev.newStatus})
                      </div>
                      <div style={{ color: 'var(--navy-600)' }}>
                        {ev.reason} · Role: {ev.userRole} · {new Date(ev.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
