import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  FileText,
  Receipt,
  Scale,
  Calendar,
  Filter,
  Search,
  AlertCircle,
  CreditCard,
  AlertTriangle,
  Building2,
  Clock,
  ArrowRight,
  TrendingUp,
  RotateCcw,
  CheckCircle2,
  Download,
  Eye,
  Plus
} from 'lucide-react';

import { useAuth } from '../../context/AuthContext.jsx';
import {
  getDistributorAging,
  getDistributorLedger,
  getDistributorPayments,
  downloadDistributorPaymentReceipt,
  previewDistributorPaymentReceipt,
  downloadDistributorInvoicePdf,
  previewDistributorInvoicePdf
} from './services/distributorAccountsApi.js';
import {
  formatINR,
  formatDate,
  formatCreditStatus,
  formatPaymentStatus,
  formatAgingBucket
} from './services/distributorAccountsFormatters.js';

import DistributorProfileHeader from './components/DistributorProfileHeader.jsx';
import CreditUtilizationBar from './components/CreditUtilizationBar.jsx';
import AgingSummaryBar from './components/AgingSummaryBar.jsx';
import PaymentCollectionModal from './components/PaymentCollectionModal.jsx';
import PaymentCancelModal from './components/PaymentCancelModal.jsx';
import CreditTermsModal from './components/CreditTermsModal.jsx';

const COMPANY_ADMIN_ROLES = ['SUPER_ADMIN', 'MANUFACTURER', 'COMPANY_ADMIN'];
const STAFF_ROLES = [
  'STAFF',
  'ACCOUNTS_STAFF',
  'SALES_STAFF',
  'OPERATIONS_STAFF',
  'SUPPORT_STAFF',
  'HR_STAFF'
];

/**
 * DistributorAccountDetailPage Component
 * Complete 360° financial view for an individual Distributor account under Company books.
 * Displays profile metadata, aging maturity tiers, open invoices, chronological ledger statement,
 * and credit terms audit history.
 */
export default function DistributorAccountDetailPage({ partyId: propPartyId }) {
  const { partyId: routePartyId } = useParams();
  const partyId = propPartyId || routePartyId;
  const navigate = useNavigate();
  const { user, seller } = useAuth();

  // Role permissions
  const isCompanyAdmin = COMPANY_ADMIN_ROLES.includes(user?.role);
  const canCollectPayment = isCompanyAdmin || STAFF_ROLES.includes(user?.role);

  // Modals state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);
  const [cancelPaymentTarget, setCancelPaymentTarget] = useState(null);

  // Navigation tab state
  const [activeTab, setActiveTab] = useState('INVOICES'); // 'INVOICES' | 'LEDGER' | 'CREDIT'

  // Aging & Profile data
  const [agingData, setAgingData] = useState(null);
  const [isLoadingAging, setIsLoadingAging] = useState(true);
  const [agingError, setAgingError] = useState(null);

  // Ledger Statement data
  const [ledgerData, setLedgerData] = useState(null);
  const [isLoadingLedger, setIsLoadingLedger] = useState(false);
  const [ledgerError, setLedgerError] = useState(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Payments data (for matching ledger receipts & actions)
  const [payments, setPayments] = useState([]);
  const [isLoadingPayments, setIsLoadingPayments] = useState(false);

  // PDF action loading indicators
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState(null);
  const [previewingInvoiceId, setPreviewingInvoiceId] = useState(null);
  const [downloadingPaymentId, setDownloadingPaymentId] = useState(null);
  const [previewingPaymentId, setPreviewingPaymentId] = useState(null);

  // Search filter inside open invoices
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Last refresh timestamp
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);

  // 1. Fetch Distributor Profile & Aging Breakdown
  const fetchAgingAndProfile = async () => {
    if (!partyId) return;
    setIsLoadingAging(true);
    setAgingError(null);
    try {
      const res = await getDistributorAging(partyId);
      setAgingData(res);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error('Failed to load distributor aging detail:', err);
      setAgingError(err.message || 'Failed to retrieve distributor account details');
    } finally {
      setIsLoadingAging(false);
    }
  };

  // 2. Fetch Ledger Statement
  const fetchLedgerStatement = async (params = {}) => {
    if (!partyId) return;
    setIsLoadingLedger(true);
    setLedgerError(null);
    try {
      const res = await getDistributorLedger(partyId, {
        fromDate: params.fromDate !== undefined ? params.fromDate : fromDate,
        toDate: params.toDate !== undefined ? params.toDate : toDate
      });
      setLedgerData(res);
    } catch (err) {
      console.error('Failed to load distributor ledger statement:', err);
      setLedgerError(err.message || 'Failed to retrieve ledger statement');
    } finally {
      setIsLoadingLedger(false);
    }
  };

  // 3. Fetch Payments (for matching receipts with ledger)
  const fetchPayments = async () => {
    if (!partyId) return;
    setIsLoadingPayments(true);
    try {
      const res = await getDistributorPayments(partyId);
      const rawList = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];

      // Defensive filtering: verify that every payment strictly belongs to this partyId and seller
      const verified = rawList.filter((p) => {
        const pPartyId = p?.partyId?._id ? String(p.partyId._id) : String(p?.partyId || '');
        if (pPartyId !== String(partyId)) return false;

        if (seller?._id) {
          const pSellerId = p?.sellerId?._id ? String(p.sellerId._id) : String(p?.sellerId || '');
          if (pSellerId && pSellerId !== String(seller._id)) return false;
        }
        return true;
      });

      setPayments(verified);
    } catch (err) {
      console.error('Failed to load distributor payments:', err);
      setPayments([]);
    } finally {
      setIsLoadingPayments(false);
    }
  };

  useEffect(() => {
    if (partyId) {
      fetchAgingAndProfile();
      fetchLedgerStatement();
      fetchPayments();
    }
  }, [partyId]);

  const handleApplyLedgerDates = (e) => {
    e.preventDefault();
    fetchLedgerStatement({ fromDate, toDate });
  };

  const handleRefreshAll = () => {
    fetchAgingAndProfile();
    fetchLedgerStatement();
    fetchPayments();
  };

  // Fast payment lookup strictly for verified payments belonging to this party
  const paymentLookup = useMemo(() => {
    const map = new Map();
    for (const p of payments) {
      const pPartyId = p?.partyId?._id ? String(p.partyId._id) : String(p?.partyId || '');
      if (pPartyId !== String(partyId)) continue;

      if (seller?._id) {
        const pSellerId = p?.sellerId?._id ? String(p.sellerId._id) : String(p?.sellerId || '');
        if (pSellerId && pSellerId !== String(seller._id)) continue;
      }

      if (p.voucherNumber) map.set(p.voucherNumber, p);
      if (p.cancellationVoucherNumber) map.set(p.cancellationVoucherNumber, p);
    }
    return map;
  }, [payments, partyId, seller]);

  // PDF action handlers
  const handleDownloadInvoice = async (invoiceId, invoiceNumber) => {
    setDownloadingInvoiceId(invoiceId);
    try {
      await downloadDistributorInvoicePdf(partyId, invoiceId, invoiceNumber);
    } catch (err) {
      alert(`Failed to download invoice PDF: ${err.message}`);
    } finally {
      setDownloadingInvoiceId(null);
    }
  };

  const handlePreviewInvoice = async (invoiceId) => {
    setPreviewingInvoiceId(invoiceId);
    try {
      await previewDistributorInvoicePdf(partyId, invoiceId);
    } catch (err) {
      alert(`Failed to preview invoice PDF: ${err.message}`);
    } finally {
      setPreviewingInvoiceId(null);
    }
  };

  const handleDownloadReceipt = async (payment) => {
    if (!payment?._id) return;
    const pPartyId = payment?.partyId?._id ? String(payment.partyId._id) : String(payment?.partyId || '');
    if (pPartyId && pPartyId !== String(partyId)) {
      alert('Security violation: Payment does not belong to active distributor.');
      return;
    }
    setDownloadingPaymentId(payment._id);
    try {
      await downloadDistributorPaymentReceipt(partyId, payment._id, payment.voucherNumber);
    } catch (err) {
      alert(`Failed to download receipt PDF: ${err.message}`);
    } finally {
      setDownloadingPaymentId(null);
    }
  };

  const handlePreviewReceipt = async (payment) => {
    if (!payment?._id) return;
    const pPartyId = payment?.partyId?._id ? String(payment.partyId._id) : String(payment?.partyId || '');
    if (pPartyId && pPartyId !== String(partyId)) {
      alert('Security violation: Payment does not belong to active distributor.');
      return;
    }
    setPreviewingPaymentId(payment._id);
    try {
      await previewDistributorPaymentReceipt(partyId, payment._id);
    } catch (err) {
      alert(`Failed to preview receipt PDF: ${err.message}`);
    } finally {
      setPreviewingPaymentId(null);
    }
  };

  const handleInitiateCancelPayment = (payment) => {
    if (!payment?._id) return;
    const pPartyId = payment?.partyId?._id ? String(payment.partyId._id) : String(payment?.partyId || '');
    if (pPartyId && pPartyId !== String(partyId)) {
      alert('Security violation: Payment does not belong to active distributor.');
      return;
    }
    setCancelPaymentTarget(payment);
  };

  const distributor = agingData?.distributor;
  const aging = agingData?.aging;
  const openInvoices = agingData?.openInvoices || [];
  const creditHistory = agingData?.creditHistory || [];

  const ledgerSummary = ledgerData?.summary;
  const ledgerEntries = ledgerData?.entries || [];

  // Filter open invoices by invoice number
  const filteredInvoices = openInvoices.filter((inv) =>
    invoiceSearch.trim()
      ? inv.invoiceNumber?.toLowerCase().includes(invoiceSearch.trim().toLowerCase())
      : true
  );

  return (
    <div>
      {/* 1. Distributor Profile Header */}
      {agingError ? (
        <div
          className="erp-card"
          style={{
            marginBottom: '20px',
            backgroundColor: 'var(--danger-bg)',
            borderColor: 'var(--danger)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '16px 20px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--danger)' }}>
            <AlertCircle size={22} />
            <div>
              <strong style={{ fontSize: '15px' }}>Account Not Found or Unauthorized</strong>
              <div style={{ fontSize: '12px', marginTop: '2px' }}>{agingError}</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => navigate('/distributor-accounts')}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '6px 14px', fontSize: '12px' }}
            >
              Back to Overview
            </button>
            <button
              onClick={fetchAgingAndProfile}
              className="erp-btn erp-btn-danger"
              style={{ padding: '6px 14px', fontSize: '12px' }}
            >
              Retry
            </button>
          </div>
        </div>
      ) : (
        <DistributorProfileHeader
          distributor={distributor}
          isLoading={isLoadingAging}
          onRefresh={handleRefreshAll}
          lastRefreshedAt={lastRefreshedAt}
          onBack={() => navigate('/distributor-accounts')}
          onCollectPayment={() => setIsPaymentModalOpen(true)}
          onManageCredit={() => setIsCreditModalOpen(true)}
          canCollectPayment={canCollectPayment}
          isCompanyAdmin={isCompanyAdmin}
        />
      )}

      {/* 2. Account Summary & Credit Utilization */}
      {distributor && aging && (
        <div style={{ marginBottom: '22px' }}>
          {/* KPI Summary Cards */}
          <div className="erp-stat-grid" style={{ marginBottom: '16px' }}>
            {/* Total Outstanding */}
            <div className="erp-stat-card">
              <div>
                <div className="erp-stat-label">Total Outstanding</div>
                <div className="erp-stat-value" style={{ color: 'var(--navy-900)' }}>
                  {formatINR(distributor.outstandingBalance)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  {aging.openInvoicesCount || openInvoices.length} open invoice
                  {(aging.openInvoicesCount || openInvoices.length) === 1 ? '' : 's'}
                </div>
              </div>
              <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#fef9c3', color: '#b8860b' }}>
                <CreditCard size={24} />
              </div>
            </div>

            {/* Current (Not Due) */}
            <div className="erp-stat-card">
              <div>
                <div className="erp-stat-label">Current / Not Due</div>
                <div className="erp-stat-value" style={{ color: '#16a34a' }}>
                  {formatINR(aging.current)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  Within sanctioned credit period
                </div>
              </div>
              <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
                <CheckCircle2 size={24} />
              </div>
            </div>

            {/* Total Overdue */}
            <div className="erp-stat-card">
              <div>
                <div className="erp-stat-label">Overdue Amount</div>
                <div
                  className="erp-stat-value"
                  style={{ color: aging.totalOverdue > 0 ? 'var(--danger)' : 'var(--navy-500)' }}
                >
                  {formatINR(aging.totalOverdue)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  {aging.totalOverdue > 0 ? 'Past payment due date' : 'Zero overdue arrears'}
                </div>
              </div>
              <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#fee2e2', color: '#dc2626' }}>
                <AlertTriangle size={24} />
              </div>
            </div>

            {/* Available Credit */}
            <div className="erp-stat-card">
              <div>
                <div className="erp-stat-label">Available Credit</div>
                <div className="erp-stat-value" style={{ color: '#2563eb' }}>
                  {formatINR(distributor.creditLimitRemaining)}
                </div>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  Of {formatINR(distributor.creditLimit)} sanctioned limit
                </div>
              </div>
              <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
                <Scale size={24} />
              </div>
            </div>
          </div>

          {/* Credit Utilization Bar */}
          <CreditUtilizationBar
            creditLimit={distributor.creditLimit}
            outstandingBalance={distributor.outstandingBalance}
            creditLimitRemaining={distributor.creditLimitRemaining}
          />

          {/* Segmented Aging Bar */}
          <div className="erp-card" style={{ padding: '16px 20px', marginBottom: '22px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy-700)', marginBottom: '10px' }}>
              Receivables Maturity Analysis
            </div>
            <AgingSummaryBar aging={aging} />
          </div>
        </div>
      )}

      {/* 3. Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '2px solid var(--border-color)',
          marginBottom: '20px'
        }}
      >
        <button
          onClick={() => setActiveTab('INVOICES')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '13.5px',
            fontWeight: activeTab === 'INVOICES' ? 700 : 500,
            color: activeTab === 'INVOICES' ? 'var(--primary)' : 'var(--navy-600)',
            borderBottom: activeTab === 'INVOICES' ? '3px solid var(--primary)' : '3px solid transparent',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <FileText size={16} />
          <span>Open Invoices</span>
          <span className="erp-badge erp-badge-blue" style={{ fontSize: '11px', padding: '1px 6px' }}>
            {openInvoices.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('LEDGER')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '13.5px',
            fontWeight: activeTab === 'LEDGER' ? 700 : 500,
            color: activeTab === 'LEDGER' ? 'var(--primary)' : 'var(--navy-600)',
            borderBottom: activeTab === 'LEDGER' ? '3px solid var(--primary)' : '3px solid transparent',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Receipt size={16} />
          <span>Ledger Statement</span>
          {ledgerSummary && (
            <span className="erp-badge erp-badge-gold" style={{ fontSize: '11px', padding: '1px 6px' }}>
              {ledgerSummary.entryCount || ledgerEntries.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('CREDIT')}
          style={{
            padding: '10px 18px',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            fontSize: '13.5px',
            fontWeight: activeTab === 'CREDIT' ? 700 : 500,
            color: activeTab === 'CREDIT' ? 'var(--primary)' : 'var(--navy-600)',
            borderBottom: activeTab === 'CREDIT' ? '3px solid var(--primary)' : '3px solid transparent',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Scale size={16} />
          <span>Credit Terms & Audit</span>
          <span className="erp-badge erp-badge-purple" style={{ fontSize: '11px', padding: '1px 6px' }}>
            {creditHistory.length}
          </span>
        </button>
      </div>

      {/* 4. TAB CONTENT 1: OPEN INVOICES */}
      {activeTab === 'INVOICES' && (
        <div className="erp-card">
          <div
            className="erp-card-header"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <div>
              <div className="erp-card-title">Open Invoices & Payment Schedule</div>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                Showing {filteredInvoices.length} of {openInvoices.length} unsettled invoices
              </div>
            </div>

            <div style={{ position: 'relative', minWidth: '220px' }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Search by invoice number..."
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                style={{ paddingLeft: '32px', fontSize: '13px' }}
              />
              <Search
                size={14}
                color="var(--navy-400)"
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Invoice Number</th>
                  <th>Invoice Date</th>
                  <th>Due Date</th>
                  <th>Aging Tier</th>
                  <th>Overdue Days</th>
                  <th style={{ textAlign: 'right' }}>Grand Total</th>
                  <th style={{ textAlign: 'right' }}>Paid Amount</th>
                  <th style={{ textAlign: 'right' }}>Due Amount</th>
                  <th style={{ textAlign: 'center' }}>Payment Status</th>
                  <th style={{ textAlign: 'center', width: '130px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingAging ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                      Loading open invoices...
                    </td>
                  </tr>
                ) : filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                        <CheckCircle2 size={32} color="#16a34a" />
                        <div style={{ fontWeight: 600, color: 'var(--navy-800)' }}>
                          No open invoices for this distributor.
                        </div>
                        <div style={{ fontSize: '12px' }}>
                          All sales invoices have been settled in full.
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const payStatusMeta = formatPaymentStatus(inv.paymentStatus);
                    const agingMeta = formatAgingBucket(inv.agingBucket);

                    return (
                      <tr key={inv.invoiceId}>
                        <td>
                          <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                            {inv.invoiceNumber}
                          </strong>
                        </td>
                        <td>{formatDate(inv.invoiceDate)}</td>
                        <td>
                          <span style={{ fontWeight: inv.isOverdue ? 700 : 500, color: inv.isOverdue ? 'var(--danger)' : 'var(--navy-800)' }}>
                            {formatDate(inv.dueDate)}
                          </span>
                        </td>
                        <td>
                          <span className={`erp-badge ${agingMeta.badgeClass}`}>
                            {agingMeta.label}
                          </span>
                        </td>
                        <td>
                          {inv.isOverdue ? (
                            <span style={{ fontWeight: 700, color: 'var(--danger)' }}>
                              {inv.overdueDays} days overdue
                            </span>
                          ) : (
                            <span style={{ color: '#16a34a' }}>On time</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatINR(inv.grandTotal)}</td>
                        <td style={{ textAlign: 'right' }}>{formatINR(inv.paidAmount)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ color: 'var(--navy-900)' }}>{formatINR(inv.dueAmount)}</strong>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span className={`erp-badge ${payStatusMeta.badgeClass}`}>
                            {payStatusMeta.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handleDownloadInvoice(inv.invoiceId, inv.invoiceNumber)}
                              disabled={downloadingInvoiceId === inv.invoiceId}
                              className="erp-btn erp-btn-secondary"
                              style={{ padding: '3px 8px', fontSize: '11px' }}
                              title="Download GST Tax Invoice PDF"
                            >
                              <Download size={11} />
                              <span>PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePreviewInvoice(inv.invoiceId)}
                              disabled={previewingInvoiceId === inv.invoiceId}
                              className="erp-btn erp-btn-secondary"
                              style={{ padding: '3px 5px', fontSize: '11px' }}
                              title="Preview GST Tax Invoice PDF"
                            >
                              <Eye size={11} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. TAB CONTENT 2: LEDGER STATEMENT */}
      {activeTab === 'LEDGER' && (
        <div className="erp-card">
          <div
            className="erp-card-header"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <div>
              <div className="erp-card-title">Chronological Ledger Statement</div>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                Double-entry running balance derived from authoritative accounting entries
              </div>
            </div>

            {/* Date Range Filter */}
            <form onSubmit={handleApplyLedgerDates} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                <span style={{ color: 'var(--navy-600)' }}>From:</span>
                <input
                  type="date"
                  className="erp-input"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  style={{ width: 'auto', padding: '5px 8px', fontSize: '12px' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                <span style={{ color: 'var(--navy-600)' }}>To:</span>
                <input
                  type="date"
                  className="erp-input"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  style={{ width: 'auto', padding: '5px 8px', fontSize: '12px' }}
                />
              </div>

              <button type="submit" disabled={isLoadingLedger} className="erp-btn erp-btn-secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>
                <Filter size={13} />
                <span>Apply</span>
              </button>
            </form>
          </div>

          {/* Ledger Summary Cards */}
          {ledgerSummary && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '12px',
                marginBottom: '16px'
              }}
            >
              <div style={{ padding: '10px 14px', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>OPENING BALANCE</div>
                <strong style={{ fontSize: '15px', color: 'var(--navy-900)' }}>
                  {formatINR(ledgerSummary.openingBalance, { showCrDr: true })}
                </strong>
              </div>

              <div style={{ padding: '10px 14px', backgroundColor: '#eff6ff', borderRadius: 'var(--radius-md)', border: '1px solid #bfdbfe' }}>
                <div style={{ fontSize: '11px', color: '#1d4ed8', fontWeight: 600 }}>PERIOD DEBIT (SALES)</div>
                <strong style={{ fontSize: '15px', color: '#1d4ed8' }}>
                  {formatINR(ledgerSummary.totalDebit)}
                </strong>
              </div>

              <div style={{ padding: '10px 14px', backgroundColor: '#f0fdf4', borderRadius: 'var(--radius-md)', border: '1px solid #bbf7d0' }}>
                <div style={{ fontSize: '11px', color: '#15803d', fontWeight: 600 }}>PERIOD CREDIT (PAYMENTS)</div>
                <strong style={{ fontSize: '15px', color: '#15803d' }}>
                  {formatINR(ledgerSummary.totalCredit)}
                </strong>
              </div>

              <div style={{ padding: '10px 14px', backgroundColor: '#fef9c3', borderRadius: 'var(--radius-md)', border: '1px solid #fde68a' }}>
                <div style={{ fontSize: '11px', color: '#854d0e', fontWeight: 600 }}>CLOSING BALANCE</div>
                <strong style={{ fontSize: '15px', color: '#854d0e' }}>
                  {formatINR(ledgerSummary.closingBalance, { showCrDr: true })}
                </strong>
              </div>
            </div>
          )}

          {/* Ledger Table */}
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Voucher / Ref #</th>
                  <th>Type</th>
                  <th>Description / Narration</th>
                  <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                  <th style={{ textAlign: 'right' }}>Credit (₹)</th>
                  <th style={{ textAlign: 'right' }}>Running Balance</th>
                  <th style={{ textAlign: 'center', width: '150px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingLedger ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                      Loading ledger entries...
                    </td>
                  </tr>
                ) : ledgerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                      No ledger transactions recorded in this period.
                    </td>
                  </tr>
                ) : (
                  ledgerEntries.map((e) => {
                    // Strict verification: only attempt matching for PAYMENT / PAYMENT_REVERSAL entries
                    const isPaymentEntry = e.entryType === 'PAYMENT' || e.entryType === 'PAYMENT_REVERSAL';
                    const candidate = isPaymentEntry && e.referenceNumber ? paymentLookup.get(e.referenceNumber) : null;

                    // Strictly verify that candidate payment exists and belongs to the active distributor
                    const candidatePartyId = candidate?.partyId?._id
                      ? String(candidate.partyId._id)
                      : String(candidate?.partyId || '');

                    const isVerifiedPayment = Boolean(
                      candidate &&
                      candidate._id &&
                      candidatePartyId === String(partyId)
                    );

                    const matched = isVerifiedPayment ? candidate : null;

                    return (
                      <tr key={e._id || e.referenceNumber + e.date}>
                        <td>{formatDate(e.date)}</td>
                        <td>
                          <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                            {e.referenceNumber || '—'}
                          </strong>
                        </td>
                        <td>
                          <span
                            className={`erp-badge ${
                              e.entryType === 'INVOICE'
                                ? 'erp-badge-blue'
                                : e.entryType === 'PAYMENT'
                                ? 'erp-badge-green'
                                : e.entryType === 'PAYMENT_REVERSAL'
                                ? 'erp-badge-red'
                                : 'erp-badge-purple'
                            }`}
                          >
                            {e.entryType}
                          </span>
                        </td>
                        <td style={{ maxWidth: '320px', color: 'var(--navy-700)' }}>{e.description}</td>
                        <td style={{ textAlign: 'right', fontWeight: e.debit > 0 ? 600 : 400 }}>
                          {e.debit > 0 ? formatINR(e.debit) : '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: e.credit > 0 ? 600 : 400, color: e.credit > 0 ? '#16a34a' : 'inherit' }}>
                          {e.credit > 0 ? formatINR(e.credit) : '—'}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <strong style={{ color: 'var(--navy-900)' }}>
                            {formatINR(e.runningBalance, { showCrDr: true })}
                          </strong>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {matched ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => handleDownloadReceipt(matched)}
                                disabled={downloadingPaymentId === matched._id}
                                className="erp-btn erp-btn-secondary"
                                style={{ padding: '3px 7px', fontSize: '11px' }}
                                title="Download Payment Receipt PDF"
                              >
                                <Download size={11} />
                                <span>PDF</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handlePreviewReceipt(matched)}
                                disabled={previewingPaymentId === matched._id}
                                className="erp-btn erp-btn-secondary"
                                style={{ padding: '3px 5px', fontSize: '11px' }}
                                title="Preview Payment Receipt PDF"
                              >
                                <Eye size={11} />
                              </button>

                              {isCompanyAdmin && !matched.isCancelled && (
                                <button
                                  type="button"
                                  onClick={() => handleInitiateCancelPayment(matched)}
                                  className="erp-btn erp-btn-danger"
                                  style={{
                                    padding: '3px 7px',
                                    fontSize: '11px',
                                    backgroundColor: '#fee2e2',
                                    color: '#dc2626',
                                    borderColor: '#fca5a5'
                                  }}
                                  title="Cancel & Reverse this payment receipt"
                                >
                                  <RotateCcw size={11} />
                                  <span>Reverse</span>
                                </button>
                              )}

                              {matched.isCancelled && (
                                <span className="erp-badge erp-badge-red" style={{ fontSize: '10px', padding: '1px 5px' }}>
                                  Reversed
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--navy-400)', fontSize: '11px' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. TAB CONTENT 3: CREDIT TERMS & HISTORY */}
      {activeTab === 'CREDIT' && (
        <div>
          {/* Current Terms Summary Card */}
          {distributor && (
            <div className="erp-card" style={{ marginBottom: '20px' }}>
              <div className="erp-card-header">
                <div className="erp-card-title">Sanctioned Credit Terms</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={`erp-badge ${formatCreditStatus(distributor.creditStatus).badgeClass}`}>
                    {formatCreditStatus(distributor.creditStatus).label}
                  </span>
                  {isCompanyAdmin && (
                    <button
                      type="button"
                      onClick={() => setIsCreditModalOpen(true)}
                      className="erp-btn erp-btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      <Scale size={13} color="var(--primary)" />
                      <span>Adjust Terms</span>
                    </button>
                  )}
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '16px'
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>
                    CREDIT LIMIT
                  </div>
                  <strong style={{ fontSize: '18px', color: 'var(--navy-900)' }}>
                    {formatINR(distributor.creditLimit)}
                  </strong>
                </div>

                <div>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>
                    CREDIT PERIOD
                  </div>
                  <strong style={{ fontSize: '18px', color: 'var(--navy-900)' }}>
                    {distributor.creditPeriodDays} days
                  </strong>
                </div>

                <div>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>
                    AVAILABLE HEADROOM
                  </div>
                  <strong style={{ fontSize: '18px', color: '#16a34a' }}>
                    {formatINR(distributor.creditLimitRemaining)}
                  </strong>
                </div>

                <div>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>
                    STATUS REASON
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--navy-700)', marginTop: '2px' }}>
                    {distributor.creditStatusReason || 'No special conditions applied'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Credit Modification Audit History */}
          <div className="erp-card">
            <div className="erp-card-header">
              <div>
                <div className="erp-card-title">Credit Modification Audit Trail</div>
                <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                  Immutable log of all credit limit and policy adjustments
                </div>
              </div>
            </div>

            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Date & Time</th>
                    <th>Limit Revision</th>
                    <th>Credit Period</th>
                    <th>Status Transition</th>
                    <th>Audit Reason</th>
                    <th>Updated By</th>
                  </tr>
                </thead>
                <tbody>
                  {creditHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                        No credit term modifications recorded yet.
                      </td>
                    </tr>
                  ) : (
                    creditHistory.map((h, idx) => (
                      <tr key={idx}>
                        <td>{formatDate(h.updatedAt, { includeTime: true })}</td>
                        <td>
                          {formatINR(h.previousLimit)} →{' '}
                          <strong style={{ color: 'var(--navy-900)' }}>{formatINR(h.newLimit)}</strong>
                        </td>
                        <td>
                          {h.previousPeriodDays}d →{' '}
                          <strong style={{ color: 'var(--navy-900)' }}>{h.newPeriodDays}d</strong>
                        </td>
                        <td>
                          <span className="erp-badge erp-badge-secondary" style={{ fontSize: '11px' }}>
                            {h.previousStatus}
                          </span>{' '}
                          →{' '}
                          <span
                            className={`erp-badge ${formatCreditStatus(h.newStatus).badgeClass}`}
                            style={{ fontSize: '11px' }}
                          >
                            {h.newStatus}
                          </span>
                        </td>
                        <td style={{ maxWidth: '280px', color: 'var(--navy-800)' }}>{h.reason}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                            {h.updatedBy?.name || 'Administrator'}
                          </div>
                          {h.updatedBy?.email && (
                            <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                              {h.updatedBy.email}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODALS */}
      {/* A. Payment Collection Modal */}
      <PaymentCollectionModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        partyId={partyId}
        distributorName={distributor?.name}
        openInvoices={openInvoices}
        onSuccess={() => {
          fetchAgingAndProfile();
          fetchLedgerStatement();
          fetchPayments();
        }}
      />

      {/* B. Credit Terms Modal (Company Admin Only) */}
      <CreditTermsModal
        isOpen={isCreditModalOpen}
        onClose={() => setIsCreditModalOpen(false)}
        partyId={partyId}
        distributor={distributor}
        onSuccess={() => {
          fetchAgingAndProfile();
          fetchLedgerStatement();
        }}
      />

      {/* C. Payment Reversal Modal (Company Admin Only) */}
      <PaymentCancelModal
        isOpen={Boolean(cancelPaymentTarget)}
        onClose={() => setCancelPaymentTarget(null)}
        partyId={partyId}
        payment={cancelPaymentTarget}
        onSuccess={() => {
          fetchAgingAndProfile();
          fetchLedgerStatement();
          fetchPayments();
        }}
      />
    </div>
  );
}
