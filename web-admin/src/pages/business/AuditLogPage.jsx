import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  ShieldCheck,
  Search,
  Filter,
  RefreshCw,
  Clock,
  User,
  Activity,
  Calendar,
  Loader2
} from 'lucide-react';

export default function AuditLogPage() {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 50, pages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [selectedModule, setSelectedModule] = useState('');
  const [selectedAction, setSelectedAction] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  useEffect(() => {
    fetchLogs(1);
  }, [selectedModule, selectedAction, fromDate, toDate]);

  const fetchLogs = async (page = 1) => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const params = {
        page,
        limit: 50
      };
      if (selectedModule) params.module = selectedModule;
      if (selectedAction) params.action = selectedAction;
      if (searchQuery) params.search = searchQuery;
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;

      const res = await axios.get('/api/v1/audit', {
        params,
        headers: { Authorization: `Bearer ${token}` }
      });

      setLogs(res.data.data?.logs || []);
      setPagination(res.data.data?.pagination || { total: 0, page: 1, limit: 50, pages: 1 });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch audit logs');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchLogs(1);
  };

  const getActionBadge = (action) => {
    switch (action) {
      case 'CREATE':
        return <span className="erp-badge erp-badge-green">CREATE</span>;
      case 'UPDATE':
        return <span className="erp-badge erp-badge-blue">UPDATE</span>;
      case 'DELETE':
        return <span className="erp-badge erp-badge-red">DELETE</span>;
      case 'CANCEL':
        return <span className="erp-badge erp-badge-amber">CANCEL</span>;
      case 'LOGIN':
        return <span className="erp-badge erp-badge-purple">LOGIN</span>;
      default:
        return <span className="erp-badge">{action}</span>;
    }
  };

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Security & Activity Audit Trail</h1>
          <p className="erp-page-subtitle">
            Immutable chronological record of user actions, financial changes, and master record modifications
          </p>
        </div>
        <button className="erp-btn erp-btn-secondary" onClick={() => fetchLogs(pagination.page)}>
          <RefreshCw size={15} /> Refresh Logs
        </button>
      </div>

      {/* Filter Bar */}
      <div className="erp-card" style={{ padding: '16px', marginBottom: '20px' }}>
        <form onSubmit={handleSearchSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'flex-end' }}>
          <div>
            <label className="erp-form-label">Module</label>
            <select
              className="erp-input"
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
            >
              <option value="">All Modules</option>
              <option value="BRANCH">Branches</option>
              <option value="BILLING">Billing & Invoices</option>
              <option value="INVENTORY">Inventory & Stock</option>
              <option value="PURCHASE">Purchases</option>
              <option value="SETTINGS">Company Settings</option>
              <option value="ACCOUNTING">Accounting</option>
              <option value="AUTH">Authentication</option>
            </select>
          </div>

          <div>
            <label className="erp-form-label">Action</label>
            <select
              className="erp-input"
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
            >
              <option value="">All Actions</option>
              <option value="CREATE">Create</option>
              <option value="UPDATE">Update</option>
              <option value="DELETE">Delete</option>
              <option value="CANCEL">Cancel</option>
              <option value="LOGIN">Login</option>
            </select>
          </div>

          <div>
            <label className="erp-form-label">From Date</label>
            <input
              type="date"
              className="erp-input"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>

          <div>
            <label className="erp-form-label">To Date</label>
            <input
              type="date"
              className="erp-input"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              className="erp-input"
              placeholder="Search description, user..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ flex: 1 }}
            />
            <button type="submit" className="erp-btn erp-btn-primary">
              <Search size={15} />
            </button>
          </div>
        </form>
      </div>

      {/* Logs Table */}
      <div className="erp-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
            Loading audit logs...
          </div>
        ) : logs.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <ShieldCheck size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No audit activity recorded</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>System actions, record updates, and security logs will appear here</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ width: '170px' }}>Date & Time</th>
                <th>User / Identity</th>
                <th>Action</th>
                <th>Module</th>
                <th>Entity Target</th>
                <th>Description</th>
                <th>IP Address</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log._id}>
                  <td>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--navy-900)' }}>
                      {new Date(log.createdAt).toLocaleDateString()}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={10} /> {new Date(log.createdAt).toLocaleTimeString()}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-900)' }}>
                      {log.userName || 'System'}
                    </div>
                    {log.userRole && (
                      <span className="erp-badge" style={{ fontSize: '10px', padding: '1px 6px', marginTop: '2px' }}>
                        {log.userRole}
                      </span>
                    )}
                  </td>
                  <td>{getActionBadge(log.action)}</td>
                  <td>
                    <span className="erp-badge erp-badge-blue" style={{ fontSize: '11px' }}>
                      {log.module}
                    </span>
                  </td>
                  <td>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--navy-700)' }}>
                      {log.entityType ? `${log.entityType}` : '—'}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', color: 'var(--navy-900)', maxWidth: '360px', lineHeight: 1.4 }}>
                      {log.description}
                    </div>
                  </td>
                  <td>
                    <span style={{ fontSize: '11px', color: 'var(--navy-500)', fontFamily: 'monospace' }}>
                      {log.ipAddress || '—'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
