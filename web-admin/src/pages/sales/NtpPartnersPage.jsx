import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  AlertCircle,
  ShieldCheck,
  Building2,
  Store,
  UserX
} from 'lucide-react';
import api from '../../services/api';

const TABS = [
  { key: 'ALL', label: 'All Partners' },
  { key: 'DEALERS', label: 'Dealers' },
  { key: 'DISTRIBUTORS', label: 'Distributors' },
  { key: 'ACTIVE_ACCOUNTS', label: 'PaintERP Active Accounts' },
  { key: 'NOT_LOGGED_IN', label: 'Not Yet Logged In' },
  { key: 'PENDING_APPROVAL', label: 'Pending Approval' }
];

const getApprovalBadge = (status) => {
  switch (String(status || '').toUpperCase()) {
    case 'APPROVED':
      return <span className="erp-badge-success">Approved</span>;
    case 'PENDING':
      return <span className="erp-badge-warning">Pending Approval</span>;
    case 'REJECTED':
      return <span className="erp-badge-danger">Rejected</span>;
    case 'DISABLED':
      return <span className="erp-badge-danger">Disabled</span>;
    default:
      return <span className="erp-badge-neutral">{status || 'Unknown'}</span>;
  }
};

const getLoginStatusBadge = (loginStatus) => {
  if (loginStatus === 'LOGGED_IN') {
    return <span className="erp-badge-success">PaintERP Active</span>;
  }
  return <span className="erp-badge-neutral">Not Yet Logged In</span>;
};

const getRoleBadge = (role) => {
  if (String(role).toUpperCase() === 'DISTRIBUTOR') {
    return <span className="erp-badge-purple">DISTRIBUTOR</span>;
  }
  return <span className="erp-badge-info">DEALER</span>;
};

const formatDateTime = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

export default function NtpPartnersPage() {
  const [activeTab, setActiveTab] = useState('ALL');
  const [district, setDistrict] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [approvalStatus, setApprovalStatus] = useState('ALL');
  const [loginStatus, setLoginStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({
    allPartners: 0,
    dealers: 0,
    distributors: 0,
    activeAccounts: 0,
    notLoggedIn: 0,
    pendingApproval: 0
  });
  const [filterOptions, setFilterOptions] = useState({
    districts: [],
    states: []
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 50,
    total: 0,
    totalPages: 1
  });

  const fetchPartners = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({
        tab: activeTab,
        page: String(page),
        limit: '50'
      });
      if (district !== 'ALL') params.set('district', district);
      if (stateFilter !== 'ALL') params.set('state', stateFilter);
      if (roleFilter !== 'ALL') params.set('role', roleFilter);
      if (approvalStatus !== 'ALL') params.set('approvalStatus', approvalStatus);
      if (loginStatus !== 'ALL') params.set('loginStatus', loginStatus);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get(`/integrations/mall/company/ntp-partners?${params.toString()}`);
      const payload = res?.data || {};
      setRecords(payload.partners || []);
      const c = payload.counts || {};
      setSummary({
        allPartners: c.ALL || 0,
        dealers: c.DEALERS || 0,
        distributors: c.DISTRIBUTORS || 0,
        activeAccounts: c.ACTIVE_ACCOUNTS || 0,
        notLoggedIn: c.NOT_LOGGED_IN || 0,
        pendingApproval: c.PENDING_APPROVAL || 0
      });
      setFilterOptions(payload.filterOptions || { districts: [], states: [] });
      setPagination(
        payload.pagination || { page: 1, limit: 50, total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load NTP partner directory.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, district, stateFilter, roleFilter, approvalStatus, loginStatus, search, page]);

  useEffect(() => {
    fetchPartners();
  }, [fetchPartners]);

  const handleManualSync = async () => {
    try {
      setSyncing(true);
      setError('');
      setSuccessMsg('');
      const res = await api.post('/integrations/mall/company/ntp-partners/sync', {
        pageSize: 500
      });
      setSuccessMsg(
        res?.message ||
          `Synchronized ${res?.data?.totalFetched ?? 0} NTP partner accounts.`
      );
      await fetchPartners();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'NTP synchronization failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleResetFilters = () => {
    setDistrict('ALL');
    setStateFilter('ALL');
    setRoleFilter('ALL');
    setApprovalStatus('ALL');
    setLoginStatus('ALL');
    setSearch('');
    setPage(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px'
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: '22px',
              fontWeight: 700,
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '10px'
            }}
          >
            <Users size={24} style={{ color: 'var(--brand-primary)' }} />
            NTP Partner Management
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--text-muted)' }}>
            Read-only master directory of Nature Tree Paints (nature-tree) Dealers &amp; Distributors synced by immutable Firebase UID.
          </p>
        </div>

        <button
          type="button"
          className="erp-btn-primary"
          onClick={handleManualSync}
          disabled={syncing}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
        >
          <RefreshCw size={16} className={syncing ? 'spin' : ''} />
          {syncing ? 'Syncing NTP Directory...' : 'Sync Now'}
        </button>
      </div>

      {/* Alerts */}
      {error && (
        <div className="erp-alert erp-alert-danger" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="erp-alert erp-alert-success" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle2 size={18} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px'
        }}
      >
        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>All NTP Partners</span>
            <Users size={16} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: 'var(--text-primary)' }}>
            {summary.allPartners}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>Dealers</span>
            <Store size={16} style={{ color: '#2563eb' }} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: '#2563eb' }}>
            {summary.dealers}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>Distributors</span>
            <Building2 size={16} style={{ color: '#7c3aed' }} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: '#7c3aed' }}>
            {summary.distributors}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>PaintERP Active</span>
            <ShieldCheck size={16} style={{ color: '#16a34a' }} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: '#16a34a' }}>
            {summary.activeAccounts}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>Not Yet Logged In</span>
            <UserX size={16} style={{ color: '#64748b' }} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: '#475569' }}>
            {summary.notLoggedIn}
          </div>
        </div>

        <div className="erp-card" style={{ padding: '14px 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            <span>Pending Approval</span>
            <Clock size={16} style={{ color: '#d97706' }} />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, marginTop: '6px', color: '#d97706' }}>
            {summary.pendingApproval}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '10px'
        }}
      >
        {TABS.map((t) => {
          const isActive = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key);
                setPage(1);
              }}
              className={isActive ? 'erp-btn-primary' : 'erp-btn-secondary'}
              style={{ fontSize: '13px', padding: '7px 14px' }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="erp-card" style={{ padding: '14px 16px' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '10px',
            alignItems: 'end'
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              Search
            </label>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="erp-input"
                placeholder="Name, email, mobile, GSTIN..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                style={{ paddingLeft: '32px' }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              District
            </label>
            <select
              className="erp-input"
              value={district}
              onChange={(e) => {
                setDistrict(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Districts</option>
              {(filterOptions.districts || []).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              State
            </label>
            <select
              className="erp-input"
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All States</option>
              {(filterOptions.states || []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              Role
            </label>
            <select
              className="erp-input"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Roles</option>
              <option value="DEALER">DEALER</option>
              <option value="DISTRIBUTOR">DISTRIBUTOR</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              Approval Status
            </label>
            <select
              className="erp-input"
              value={approvalStatus}
              onChange={(e) => {
                setApprovalStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending Approval</option>
              <option value="REJECTED">Rejected</option>
              <option value="DISABLED">Disabled</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px', color: 'var(--text-muted)' }}>
              Login Status
            </label>
            <select
              className="erp-input"
              value={loginStatus}
              onChange={(e) => {
                setLoginStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All</option>
              <option value="LOGGED_IN">PaintERP Active</option>
              <option value="NOT_LOGGED_IN">Not Yet Logged In</option>
            </select>
          </div>

          <div>
            <button
              type="button"
              className="erp-btn-secondary"
              onClick={handleResetFilters}
              style={{ width: '100%' }}
            >
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="erp-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Mobile</th>
                <th>Email</th>
                <th>NTP Role</th>
                <th>District</th>
                <th>State</th>
                <th>NTP Registration Status</th>
                <th>PaintERP Login Status</th>
                <th>Last Synced</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    Loading NTP partner directory...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '32px', color: 'var(--text-muted)' }}>
                    No NTP partners matched the current filters. Click &quot;Sync Now&quot; to import from Firebase.
                  </td>
                </tr>
              ) : (
                records.map((item) => (
                  <tr key={item._id || item.firebaseUid}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {item.name || item.companyName || 'Unnamed Partner'}
                      </div>
                      {item.companyName && item.companyName !== item.name && (
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {item.companyName}
                        </div>
                      )}
                      {item.gstNumber && (
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          GSTIN: {item.gstNumber}
                        </div>
                      )}
                    </td>
                    <td>{item.mobile || '—'}</td>
                    <td style={{ fontSize: '13px' }}>{item.ntpEmail || '—'}</td>
                    <td>{getRoleBadge(item.ntpRole)}</td>
                    <td>{item.district || '—'}</td>
                    <td>{item.state || '—'}</td>
                    <td>{getApprovalBadge(item.ntpApprovalStatus)}</td>
                    <td>{getLoginStatusBadge(item.loginStatus)}</td>
                    <td style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {formatDateTime(item.lastSyncedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 16px',
              borderTop: '1px solid var(--border-color)'
            }}
          >
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                className="erp-btn-secondary"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="erp-btn-secondary"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
