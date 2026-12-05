import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  CreditCard,
  AlertTriangle,
  Scale,
  RefreshCw,
  Search,
  Filter,
  ArrowRight,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ExternalLink
} from 'lucide-react';

import { getDistributorAccountsOverview } from './services/distributorAccountsApi.js';
import {
  formatINR,
  formatDate,
  formatCreditStatus
} from './services/distributorAccountsFormatters.js';
import AgingSummaryBar from './components/AgingSummaryBar.jsx';

export default function DistributorAccountsOverviewPage() {
  const navigate = useNavigate();

  // Data states
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);

  // Filter states
  const [asOfDateInput, setAsOfDateInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [balanceFilter, setBalanceFilter] = useState('ALL');

  const fetchOverview = async (customDate = null) => {
    setIsLoading(true);
    setError(null);
    try {
      const params = {};
      if (customDate) {
        params.asOfDate = customDate;
      } else if (asOfDateInput) {
        params.asOfDate = asOfDateInput;
      }

      const res = await getDistributorAccountsOverview(params);
      setData(res);
      setLastRefreshedAt(new Date());
    } catch (err) {
      console.error('Failed to load distributor accounts overview:', err);
      setError(err.message || 'Failed to retrieve distributor accounts overview');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  const handleDateChange = (e) => {
    const val = e.target.value;
    setAsOfDateInput(val);
    fetchOverview(val);
  };

  // Filter top outstanding distributors list
  const filteredDistributors = useMemo(() => {
    if (!data?.topOutstandingDistributors) return [];

    let list = [...data.topOutstandingDistributors];

    // Text search (name, tradeName, gstin, phone, state)
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter(
        (d) =>
          d.name?.toLowerCase().includes(q) ||
          d.tradeName?.toLowerCase().includes(q) ||
          d.gstin?.toLowerCase().includes(q) ||
          d.phone?.includes(q) ||
          d.stateName?.toLowerCase().includes(q)
      );
    }

    // Credit status filter
    if (statusFilter !== 'ALL') {
      list = list.filter((d) => (d.creditStatus || 'ACTIVE') === statusFilter);
    }

    // Balance filter
    if (balanceFilter === 'OVERDUE_ONLY') {
      list = list.filter((d) => (Number(d.overdueAmount) || 0) > 0);
    } else if (balanceFilter === 'BALANCE_ONLY') {
      list = list.filter(
        (d) => (Number(d.outstandingBalance) || 0) > 0 || (Number(d.openDueAmount) || 0) > 0
      );
    }

    return list;
  }, [data?.topOutstandingDistributors, searchTerm, statusFilter, balanceFilter]);

  const metrics = data?.metrics;
  const aging = data?.aging;

  return (
    <div>
      {/* A. Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '22px',
          flexWrap: 'wrap',
          gap: '14px'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
              Distributor Accounts
            </h1>
            <span className="erp-badge erp-badge-purple">Company-to-Distributor</span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Manage distributor balances, outstanding payments and credit exposure.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* As-of Date filter */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-color)',
              padding: '6px 10px',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px'
            }}
          >
            <Calendar size={14} color="var(--navy-500)" />
            <span style={{ color: 'var(--navy-600)', fontWeight: 500 }}>As of:</span>
            <input
              type="date"
              value={asOfDateInput}
              onChange={handleDateChange}
              style={{
                border: 'none',
                outline: 'none',
                fontSize: '12px',
                color: 'var(--navy-900)',
                backgroundColor: 'transparent',
                cursor: 'pointer'
              }}
            />
          </div>

          {/* Last refreshed indicator */}
          {lastRefreshedAt && (
            <div
              style={{
                fontSize: '11px',
                color: 'var(--navy-500)',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Clock size={12} />
              <span>Updated: {lastRefreshedAt.toLocaleTimeString()}</span>
            </div>
          )}

          {/* Refresh Button */}
          <button
            onClick={() => fetchOverview()}
            disabled={isLoading}
            className="erp-btn erp-btn-secondary"
            style={{ padding: '8px 14px', fontSize: '13px' }}
          >
            <RefreshCw size={14} className={isLoading ? 'erp-spin' : ''} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Error State with Retry */}
      {error && (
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
            padding: '14px 18px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--danger)' }}>
            <AlertCircle size={20} />
            <div>
              <strong style={{ fontSize: '14px' }}>Unable to load overview metrics</strong>
              <div style={{ fontSize: '12px', marginTop: '2px' }}>{error}</div>
            </div>
          </div>
          <button
            onClick={() => fetchOverview()}
            className="erp-btn erp-btn-danger"
            style={{ padding: '6px 14px', fontSize: '12px' }}
          >
            Retry
          </button>
        </div>
      )}

      {/* B. KPI Cards */}
      <div className="erp-stat-grid" style={{ marginBottom: '22px' }}>
        {/* Card 1: Total Distributors */}
        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Total Distributors</div>
            <div className="erp-stat-value">
              {isLoading ? '...' : (metrics?.totalDistributors ?? 0)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {isLoading
                ? 'Loading...'
                : `${metrics?.activeDistributorsCount ?? 0} active accounts`}
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <Building2 size={24} />
          </div>
        </div>

        {/* Card 2: Total Outstanding */}
        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Total Outstanding</div>
            <div className="erp-stat-value" style={{ color: 'var(--navy-900)' }}>
              {isLoading ? '...' : formatINR(metrics?.totalReceivables ?? metrics?.totalOutstandingBalance ?? 0)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {isLoading
                ? 'Loading...'
                : `${metrics?.distributorsWithBalanceCount ?? 0} accounts with balance`}
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#fef9c3', color: '#b8860b' }}>
            <CreditCard size={24} />
          </div>
        </div>

        {/* Card 3: Total Overdue */}
        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Total Overdue</div>
            <div
              className="erp-stat-value"
              style={{
                color: (metrics?.totalOverdue ?? 0) > 0 ? 'var(--danger)' : 'var(--success)'
              }}
            >
              {isLoading ? '...' : formatINR(metrics?.totalOverdue ?? 0)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              {isLoading
                ? 'Loading...'
                : `${metrics?.overdueDistributorsCount ?? 0} accounts overdue`}
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#fee2e2', color: '#dc2626' }}>
            <AlertTriangle size={24} />
          </div>
        </div>

        {/* Card 4: Active Credit Exposure */}
        <div className="erp-stat-card">
          <div>
            <div className="erp-stat-label">Active Credit Exposure</div>
            <div className="erp-stat-value" style={{ color: '#16a34a' }}>
              {isLoading ? '...' : formatINR(metrics?.totalCreditLimit ?? 0)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Sanctioned credit limits
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#dcfce7', color: '#16a34a' }}>
            <Scale size={24} />
          </div>
        </div>
      </div>

      {/* C. Aging Summary Card */}
      <div className="erp-card" style={{ marginBottom: '22px' }}>
        <div className="erp-card-header" style={{ marginBottom: '14px', paddingBottom: '12px' }}>
          <div>
            <div className="erp-card-title">Receivables Aging Summary</div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
              Maturity analysis of outstanding distributor invoices across 5 aging tiers
            </div>
          </div>
          {aging && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="erp-badge erp-badge-blue">
                Total Due: <strong>{formatINR(aging.totalDue)}</strong>
              </span>
              {aging.totalOverdue > 0 && (
                <span className="erp-badge erp-badge-red">
                  Overdue: <strong>{formatINR(aging.totalOverdue)}</strong>
                </span>
              )}
            </div>
          )}
        </div>

        {isLoading ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--navy-500)' }}>
            Loading aging metrics...
          </div>
        ) : (
          <AgingSummaryBar aging={aging} />
        )}
      </div>

      {/* D. Top Outstanding Distributors Table & Filters */}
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
            <div className="erp-card-title">Top Outstanding Distributors</div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
              Showing {filteredDistributors.length} of {data?.topOutstandingDistributors?.length || 0} distributors
            </div>
          </div>

          {/* Search & Filter Bar */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            {/* Search input */}
            <div style={{ position: 'relative', minWidth: '220px' }}>
              <input
                type="text"
                className="erp-input"
                placeholder="Search distributor or GSTIN..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ paddingLeft: '32px', fontSize: '13px' }}
              />
              <Search
                size={14}
                color="var(--navy-400)"
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>

            {/* Credit status filter */}
            <select
              className="erp-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto', fontSize: '13px' }}
            >
              <option value="ALL">All Credit Statuses</option>
              <option value="ACTIVE">Active Status</option>
              <option value="ON_HOLD">On Hold</option>
              <option value="BLOCKED">Blocked</option>
            </select>

            {/* Balance filter */}
            <select
              className="erp-select"
              value={balanceFilter}
              onChange={(e) => setBalanceFilter(e.target.value)}
              style={{ width: 'auto', fontSize: '13px' }}
            >
              <option value="ALL">All Balances</option>
              <option value="OVERDUE_ONLY">Overdue Only</option>
              <option value="BALANCE_ONLY">With Balance (&gt; 0)</option>
            </select>
          </div>
        </div>

        {/* Table Container */}
        <div className="erp-table-container">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Distributor Legal / Trade Name</th>
                <th>GSTIN / State</th>
                <th>Credit Status</th>
                <th style={{ textAlign: 'right' }}>Credit Limit</th>
                <th style={{ textAlign: 'right' }}>Outstanding Balance</th>
                <th style={{ textAlign: 'right' }}>Overdue Amount</th>
                <th style={{ textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                    Loading distributor accounts...
                  </td>
                </tr>
              ) : filteredDistributors.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                      <Building2 size={32} color="var(--navy-400)" />
                      <div style={{ fontWeight: 600, color: 'var(--navy-700)' }}>
                        No distributors match the selected filters.
                      </div>
                      <div style={{ fontSize: '12px' }}>
                        Try clearing search terms or status filters.
                      </div>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredDistributors.map((d) => {
                  const creditMeta = formatCreditStatus(d.creditStatus);
                  const isOverdue = (Number(d.overdueAmount) || 0) > 0;
                  const hasBalance = (Number(d.outstandingBalance) || 0) > 0;

                  return (
                    <tr key={d.partyId}>
                      {/* Name & Trade Name */}
                      <td>
                        <strong style={{ fontSize: '13.5px', color: 'var(--navy-900)' }}>
                          {d.name}
                        </strong>
                        {d.tradeName && d.tradeName !== d.name && (
                          <div style={{ fontSize: '11.5px', color: 'var(--navy-500)' }}>
                            Trade: {d.tradeName}
                          </div>
                        )}
                        {d.phone && (
                          <div style={{ fontSize: '11px', color: 'var(--navy-400)' }}>
                            Tel: {d.phone}
                          </div>
                        )}
                      </td>

                      {/* GSTIN / State */}
                      <td>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 600 }}>
                          {d.gstin || <span style={{ color: 'var(--navy-400)' }}>Unregistered</span>}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          {d.stateName || 'Maharashtra'}
                        </div>
                      </td>

                      {/* Credit Status Badge */}
                      <td>
                        <span className={`erp-badge ${creditMeta.badgeClass}`}>
                          {creditMeta.label}
                        </span>
                        {d.creditPeriodDays !== undefined && (
                          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '2px' }}>
                            Terms: {d.creditPeriodDays} days
                          </div>
                        )}
                      </td>

                      {/* Credit Limit */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ fontWeight: 600 }}>{formatINR(d.creditLimit)}</div>
                        <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                          Avail: {formatINR(d.creditLimitRemaining)}
                        </div>
                      </td>

                      {/* Outstanding Balance */}
                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            fontWeight: 700,
                            color: hasBalance ? 'var(--navy-900)' : 'var(--success)'
                          }}
                        >
                          {formatINR(d.outstandingBalance)}
                        </div>
                        {d.openInvoicesCount > 0 && (
                          <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                            {d.openInvoicesCount} open inv.
                          </div>
                        )}
                      </td>

                      {/* Overdue Amount */}
                      <td style={{ textAlign: 'right' }}>
                        <div
                          style={{
                            fontWeight: isOverdue ? 700 : 500,
                            color: isOverdue ? 'var(--danger)' : 'var(--navy-500)'
                          }}
                        >
                          {formatINR(d.overdueAmount)}
                        </div>
                      </td>

                      {/* Action */}
                      <td style={{ textAlign: 'center' }}>
                        <button
                          onClick={() => navigate(`/distributor-accounts/${d.partyId}`)}
                          className="erp-btn erp-btn-secondary"
                          style={{ padding: '6px 12px', fontSize: '12px' }}
                          title={`View 360 Account for ${d.name}`}
                        >
                          <span>View Account</span>
                          <ArrowRight size={13} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
