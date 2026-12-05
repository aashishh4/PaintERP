import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Filter,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Terminal,
  X,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Server,
  Monitor,
} from 'lucide-react';
import api from '../../services/api';

export default function SystemMonitoringPage() {
  const [metrics, setMetrics] = useState({
    totalErrors: 0,
    criticalErrors: 0,
    unresolvedErrors: 0,
    last24hCount: 0,
    bySource: { BACKEND: 0, WEB_ADMIN: 0, MOBILE_APP: 0 },
    bySeverity: { CRITICAL: 0, ERROR: 0, WARNING: 0, INFO: 0 },
    systemStatus: 'HEALTHY',
  });

  const [logs, setLogs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });

  // Filters
  const [activeTab, setActiveTab] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState('');

  // Selected Log Modal
  const [selectedLog, setSelectedLog] = useState(null);
  const [modalResolutionStatus, setModalResolutionStatus] = useState('UNRESOLVED');
  const [modalAdminNotes, setModalAdminNotes] = useState('');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [modalSuccessMsg, setModalSuccessMsg] = useState('');

  // Fetch metrics
  const fetchMetrics = useCallback(async () => {
    try {
      const res = await api.get('/system/errors/metrics');
      if (res.success && res.data) {
        setMetrics(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch error metrics:', err);
    }
  }, []);

  // Fetch logs with current filters
  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        limit: 20,
        search: searchTerm.trim() || undefined,
      };

      // Source or Tab filtering
      if (activeTab === 'MOBILE_APP') params.source = 'MOBILE_APP';
      else if (activeTab === 'WEB_ADMIN') params.source = 'WEB_ADMIN';
      else if (activeTab === 'BACKEND') params.source = 'BACKEND';
      else if (activeTab === 'REGISTRATION') params.module = 'REGISTRATION';
      else if (activeTab === 'AUTH') params.module = 'AUTH';
      else if (activeTab === 'CRITICAL') params.severity = 'CRITICAL';
      else if (activeTab === 'UNRESOLVED') params.resolutionStatus = 'UNRESOLVED';

      if (severityFilter !== 'ALL' && activeTab !== 'CRITICAL') {
        params.severity = severityFilter;
      }
      if (statusFilter !== 'ALL' && activeTab !== 'UNRESOLVED') {
        params.resolutionStatus = statusFilter;
      }

      const res = await api.get('/system/errors', { params });
      if (res.success && res.data) {
        setLogs(res.data.logs || []);
        setPagination(
          res.data.pagination || { total: 0, page: 1, limit: 20, totalPages: 1 }
        );
      }
    } catch (err) {
      console.error('Failed to load error logs:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeTab, severityFilter, statusFilter, searchTerm, page]);

  useEffect(() => {
    fetchMetrics();
    fetchLogs();
  }, [fetchMetrics, fetchLogs]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchMetrics();
    fetchLogs();
  };

  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 2000);
  };

  const handleOpenLog = (log) => {
    setSelectedLog(log);
    setModalResolutionStatus(log.resolutionStatus || 'UNRESOLVED');
    setModalAdminNotes(log.adminNotes || '');
    setModalSuccessMsg('');
  };

  const handleCloseModal = () => {
    setSelectedLog(null);
    setModalSuccessMsg('');
  };

  const handleSaveResolution = async (e) => {
    e.preventDefault();
    if (!selectedLog) return;

    setIsUpdatingStatus(true);
    setModalSuccessMsg('');
    try {
      const res = await api.patch(`/system/errors/${selectedLog.errorId || selectedLog._id}`, {
        resolutionStatus: modalResolutionStatus,
        adminNotes: modalAdminNotes,
      });

      if (res.success) {
        setModalSuccessMsg('Resolution updated successfully.');
        setSelectedLog((prev) => ({
          ...prev,
          resolutionStatus: modalResolutionStatus,
          adminNotes: modalAdminNotes,
        }));
        fetchMetrics();
        fetchLogs();
      }
    } catch (err) {
      alert(err.message || 'Failed to update resolution status.');
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleExportCSV = () => {
    if (!logs.length) {
      alert('No error logs available to export.');
      return;
    }

    const headers = ['Error ID', 'Timestamp', 'Source', 'Module', 'Status', 'Severity', 'Message', 'Resolution'];
    const rows = logs.map((l) => [
      l.errorId,
      new Date(l.timestamp || l.createdAt).toISOString(),
      l.source,
      l.module,
      l.httpStatus,
      l.severity,
      `"${(l.message || '').replace(/"/g, '""')}"`,
      l.resolutionStatus,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `PaintERP_Error_Logs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Helper styles for badges
  const getSeverityBadge = (sev) => {
    switch (sev) {
      case 'CRITICAL':
        return <span className="erp-badge erp-badge-red"><ShieldAlert size={12} /> CRITICAL</span>;
      case 'ERROR':
        return <span className="erp-badge erp-badge-red"><AlertTriangle size={12} /> ERROR</span>;
      case 'WARNING':
        return <span className="erp-badge erp-badge-amber"><AlertTriangle size={12} /> WARNING</span>;
      default:
        return <span className="erp-badge erp-badge-blue"><Info size={12} /> INFO</span>;
    }
  };

  const getSourceBadge = (src) => {
    switch (src) {
      case 'MOBILE_APP':
        return <span className="erp-badge erp-badge-purple"><Smartphone size={12} /> Mobile App</span>;
      case 'WEB_ADMIN':
        return <span className="erp-badge erp-badge-blue"><Monitor size={12} /> Web Admin</span>;
      default:
        return <span className="erp-badge erp-badge-dark"><Server size={12} /> Backend API</span>;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'RESOLVED':
        return <span className="erp-badge erp-badge-green"><CheckCircle2 size={12} /> RESOLVED</span>;
      case 'INVESTIGATING':
        return <span className="erp-badge erp-badge-blue"><RefreshCw size={12} /> INVESTIGATING</span>;
      case 'IGNORED':
        return <span className="erp-badge erp-badge-muted">IGNORED</span>;
      default:
        return <span className="erp-badge erp-badge-amber"><Clock size={12} /> UNRESOLVED</span>;
    }
  };

  return (
    <div className="erp-page-container">
      {/* Page Header */}
      <div className="erp-page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 className="erp-page-title" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Bug color="var(--primary)" size={26} />
            System Monitoring & Error Diagnostics
          </h1>
          <p className="erp-page-subtitle">
            Centralized error tracking across Mobile App, Web Admin, and Backend APIs with tenant-isolated diagnostics.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={handleExportCSV}
            className="erp-btn erp-btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Download size={15} /> Export CSV
          </button>
          <button
            onClick={handleRefresh}
            className="erp-btn erp-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-600)' }}>Total Incidents</span>
            <Bug size={18} color="var(--navy-400)" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--navy-900)' }}>
            {metrics.totalErrors.toLocaleString()}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Lifetime error logs in database
          </div>
        </div>

        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-600)' }}>Critical Errors</span>
            <ShieldAlert size={18} color="var(--danger)" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--danger)' }}>
            {metrics.criticalErrors.toLocaleString()}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Severity 5xx or unhandled crashes
          </div>
        </div>

        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-600)' }}>Unresolved Issues</span>
            <Clock size={18} color="var(--warning)" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--warning)' }}>
            {metrics.unresolvedErrors.toLocaleString()}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Pending review or fix
          </div>
        </div>

        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-600)' }}>Source Distribution</span>
            <Server size={18} color="var(--primary)" />
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
            <span className="erp-badge erp-badge-dark">Backend: {metrics.bySource.BACKEND}</span>
            <span className="erp-badge erp-badge-purple">Mobile: {metrics.bySource.MOBILE_APP}</span>
            <span className="erp-badge erp-badge-blue">Web: {metrics.bySource.WEB_ADMIN}</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '6px' }}>
            Status: <strong>{metrics.systemStatus}</strong>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="erp-tabs" style={{ marginBottom: '16px', display: 'flex', gap: '8px', overflowX: 'auto' }}>
        {[
          { key: 'ALL', label: 'All Incidents' },
          { key: 'MOBILE_APP', label: 'Mobile App' },
          { key: 'WEB_ADMIN', label: 'Web Admin' },
          { key: 'BACKEND', label: 'Backend API' },
          { key: 'REGISTRATION', label: 'Registration' },
          { key: 'AUTH', label: 'Auth & Login' },
          { key: 'CRITICAL', label: 'Critical' },
          { key: 'UNRESOLVED', label: 'Unresolved' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => {
              setActiveTab(tab.key);
              setPage(1);
            }}
            className={`erp-tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            style={{ padding: '8px 16px', borderRadius: 'var(--radius-md)', whiteSpace: 'nowrap' }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div
        className="erp-card"
        style={{
          padding: '16px',
          marginBottom: '20px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: '1 1 300px' }}>
          <div style={{ position: 'relative', width: '100%' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--navy-400)' }}
            />
            <input
              type="text"
              placeholder="Search by Error ID, message, endpoint or module..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              className="erp-input"
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="erp-input"
            style={{ width: 'auto' }}
          >
            <option value="ALL">All Severities</option>
            <option value="CRITICAL">Critical Only</option>
            <option value="ERROR">Error Only</option>
            <option value="WARNING">Warning Only</option>
            <option value="INFO">Info Only</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="erp-input"
            style={{ width: 'auto' }}
          >
            <option value="ALL">All Resolution Statuses</option>
            <option value="UNRESOLVED">Unresolved</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="RESOLVED">Resolved</option>
            <option value="IGNORED">Ignored</option>
          </select>
        </div>
      </div>

      {/* Error Logs Table */}
      <div className="erp-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Error ID</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Timestamp</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Source</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Module</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Endpoint & Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Message</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Severity</th>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '12px' }}>Status</th>
                <th style={{ padding: '12px 16px', textAlign: 'right', fontSize: '12px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                    <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 10px' }} />
                    Loading system errors...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan="9" style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                    <CheckCircle2 size={32} color="var(--success)" style={{ margin: '0 auto 10px' }} />
                    No error logs matching the criteria. System is healthy!
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log._id || log.errorId}
                    style={{ borderBottom: '1px solid var(--border-color)', transition: 'background 0.2s' }}
                  >
                    <td style={{ padding: '12px 16px', fontSize: '12px', fontFamily: 'monospace', fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{log.errorId}</span>
                        <button
                          onClick={() => handleCopy(log.errorId, log.errorId)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--navy-400)' }}
                          title="Copy Error ID"
                        >
                          <Copy size={13} color={copiedId === log.errorId ? 'var(--success)' : 'currentColor'} />
                        </button>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '12px', color: 'var(--navy-600)' }}>
                      {new Date(log.timestamp || log.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td style={{ padding: '12px 16px' }}>{getSourceBadge(log.source)}</td>
                    <td style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: 'var(--navy-800)' }}>
                      {log.module}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: '12px' }}>
                      <div style={{ fontFamily: 'monospace', color: 'var(--navy-700)' }}>
                        {log.httpMethod ? `${log.httpMethod} ` : ''}{log.apiEndpoint || '—'}
                      </div>
                      {log.httpStatus > 0 && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            color: log.httpStatus >= 500 ? 'var(--danger)' : 'var(--warning)',
                          }}
                        >
                          HTTP {log.httpStatus}
                        </span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontSize: '12px',
                        color: 'var(--navy-900)',
                        maxWidth: '280px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={log.message}
                    >
                      {log.message}
                    </td>
                    <td style={{ padding: '12px 16px' }}>{getSeverityBadge(log.severity)}</td>
                    <td style={{ padding: '12px 16px' }}>{getStatusBadge(log.resolutionStatus)}</td>
                    <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                      <button
                        onClick={() => handleOpenLog(log)}
                        className="erp-btn erp-btn-sm erp-btn-primary"
                        style={{ padding: '4px 10px', fontSize: '12px' }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            padding: '14px 20px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
            Showing {logs.length} of {pagination.total} entries
          </span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="erp-btn erp-btn-sm erp-btn-secondary"
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <span style={{ fontSize: '12px', fontWeight: 600 }}>
              Page {page} of {pagination.totalPages || 1}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={page >= pagination.totalPages}
              className="erp-btn erp-btn-sm erp-btn-secondary"
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Detailed Error Inspector Modal */}
      {selectedLog && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 110,
            padding: '20px',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '720px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '26px',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '16px', fontWeight: 800, fontFamily: 'monospace' }}>
                    {selectedLog.errorId}
                  </span>
                  {getSeverityBadge(selectedLog.severity)}
                  {getSourceBadge(selectedLog.source)}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                  Logged at {new Date(selectedLog.timestamp || selectedLog.createdAt).toLocaleString('en-IN')}
                </div>
              </div>
              <button
                onClick={handleCloseModal}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--navy-400)' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Error Message Box */}
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 'var(--radius-md)',
                padding: '14px',
                marginBottom: '16px',
                color: '#991b1b',
                fontSize: '13px',
                fontWeight: 600,
                lineHeight: 1.5,
              }}
            >
              {selectedLog.message}
            </div>

            {/* Context Details Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '12px',
                backgroundColor: '#f8fafc',
                padding: '14px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-color)',
                marginBottom: '16px',
                fontSize: '12px',
              }}
            >
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>Module</span>
                <strong>{selectedLog.module}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>API Endpoint</span>
                <span style={{ fontFamily: 'monospace' }}>{selectedLog.apiEndpoint || 'N/A'}</span>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>HTTP Status</span>
                <strong>{selectedLog.httpStatus || 'N/A'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>Seller Organization</span>
                <strong>{selectedLog.sellerId?.businessName || selectedLog.sellerType || 'N/A'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>User / Identity</span>
                <strong>{selectedLog.userId?.email || selectedLog.userId?.name || 'Anonymous / Unauthenticated'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)', display: 'block' }}>Client Platform</span>
                <strong>{selectedLog.deviceInfo?.platform || selectedLog.source}</strong>
              </div>
            </div>

            {/* Sanitized Stack Trace */}
            {selectedLog.stackTrace ? (
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label className="erp-label" style={{ marginBottom: 0 }}>Sanitized Stack Trace</label>
                  <button
                    onClick={() => handleCopy(selectedLog.stackTrace, 'stack')}
                    className="erp-btn erp-btn-sm erp-btn-outline"
                    style={{ padding: '2px 8px', fontSize: '11px', height: 'auto' }}
                  >
                    {copiedId === 'stack' ? 'Copied' : 'Copy Stack'}
                  </button>
                </div>
                <pre
                  style={{
                    backgroundColor: '#0f172a',
                    color: '#e2e8f0',
                    padding: '12px',
                    borderRadius: 'var(--radius-md)',
                    fontSize: '11px',
                    maxHeight: '160px',
                    overflowY: 'auto',
                    fontFamily: 'monospace',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                  }}
                >
                  {selectedLog.stackTrace}
                </pre>
              </div>
            ) : null}

            {/* Resolution Form */}
            <form onSubmit={handleSaveResolution} style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '12px' }}>
                Incident Resolution & Triage
              </h4>

              {modalSuccessMsg && (
                <div
                  style={{
                    padding: '10px 14px',
                    backgroundColor: 'var(--success-bg)',
                    border: '1px solid #bbf7d0',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--success)',
                    fontSize: '12px',
                    marginBottom: '12px',
                  }}
                >
                  {modalSuccessMsg}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Resolution Status</label>
                  <select
                    value={modalResolutionStatus}
                    onChange={(e) => setModalResolutionStatus(e.target.value)}
                    className="erp-input"
                  >
                    <option value="UNRESOLVED">UNRESOLVED</option>
                    <option value="INVESTIGATING">INVESTIGATING</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="IGNORED">IGNORED</option>
                  </select>
                </div>

                <div>
                  <label className="erp-label">Admin Triage Notes</label>
                  <input
                    type="text"
                    placeholder="e.g. Patch deployed in PR #42, or Transient client network dropout"
                    value={modalAdminNotes}
                    onChange={(e) => setModalAdminNotes(e.target.value)}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="erp-btn erp-btn-secondary"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isUpdatingStatus}
                >
                  {isUpdatingStatus ? 'Saving...' : 'Update Resolution'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
