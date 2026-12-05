import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import api, { API_BASE_URL } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  ShieldCheck,
  Building2,
  Store,
  RotateCcw,
  UserCheck,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Eye,
  FileText,
  Download,
  ExternalLink,
  Lock,
  Copy,
  Check,
  Ban,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  ArrowUpRight,
  KeyRound,
  X
} from 'lucide-react';

export default function RegistrationRequestsPage({ defaultTab = 'ALL' }) {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Active tab state: ALL, PENDING, DISTRIBUTORS, DEALERS, REJECTED, BLOCKED
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const limit = 15;

  // Data states
  const [requests, setRequests] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 15, totalPages: 1 });
  const [counts, setCounts] = useState({
    total: 0,
    pending: 0,
    activeDistributors: 0,
    activeDealers: 0,
    rejected: 0,
    blocked: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Selected request for details modal
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  // Action Modals State
  const [actionModal, setActionModal] = useState({
    isOpen: false,
    type: null, // 'APPROVE', 'REJECT', 'DEACTIVATE', 'BLOCK', 'REACTIVATE', 'UNBLOCK', 'RESET_PASSWORD'
    request: null,
    reason: '',
    assignedDistributorId: '',
    isSubmitting: false,
    error: '',
    successResult: null,
  });

  const [activeDistributors, setActiveDistributors] = useState([]);

  const [editEmailModal, setEditEmailModal] = useState({
    isOpen: false,
    request: null,
    newEmail: '',
    isSubmitting: false,
    error: '',
  });

  const [securityNotice, setSecurityNotice] = useState({
    loading: false,
    message: '',
    error: '',
  });

  const [tempPasswordModal, setTempPasswordModal] = useState({
    isOpen: false,
    data: null,
    copied: false,
  });
  const [isGeneratingTempPass, setIsGeneratingTempPass] = useState(false);

  const [copiedText, setCopiedText] = useState('');

  // Fetch count statistics
  const fetchCounts = useCallback(async () => {
    try {
      const res = await api.get('/auth/registration-requests/counts');
      if (res.success && res.data) {
        setCounts(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch registration counts:', err);
    }
  }, []);

  // Fetch paginated requests list
  const fetchRequests = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = {
        page,
        limit,
        search: searchTerm.trim() || undefined,
      };

      // Map active tab to status & type queries
      if (activeTab === 'PENDING') {
        params.status = 'PENDING';
      } else if (activeTab === 'DISTRIBUTORS') {
        params.status = 'ACTIVE';
        params.sellerType = 'DISTRIBUTOR';
      } else if (activeTab === 'DEALERS') {
        params.status = 'ACTIVE';
        params.sellerType = 'DEALER';
      } else if (activeTab === 'REJECTED') {
        params.status = 'REJECTED';
      } else if (activeTab === 'BLOCKED') {
        params.status = 'BLOCKED_DEACTIVATED';
      }

      // If user selected explicit type filter
      if (typeFilter !== 'ALL' && activeTab !== 'DISTRIBUTORS' && activeTab !== 'DEALERS') {
        params.sellerType = typeFilter;
      }

      const res = await api.get('/auth/registration-requests', { params });
      if (res.success && res.data) {
        setRequests(res.data.requests || []);
        setPagination(
          res.data.pagination || { total: 0, page: 1, limit, totalPages: 1 }
        );
      }
    } catch (err) {
      console.error('Failed to load registration requests:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeTab, typeFilter, searchTerm, page]);

  const fetchActiveDistributors = useCallback(async () => {
    try {
      const res = await api.get('/auth/registration-requests/distributors/active');
      if (res.success && res.data) {
        setActiveDistributors(res.data);
      }
    } catch (err) {
      console.error('Failed to load active distributors:', err);
    }
  }, []);

  // Sync tab with props
  useEffect(() => {
    setActiveTab(defaultTab);
    setPage(1);
  }, [defaultTab]);

  useEffect(() => {
    fetchCounts();
    fetchRequests();
    fetchActiveDistributors();
  }, [fetchCounts, fetchRequests, fetchActiveDistributors]);

  // Handle open details
  const handleOpenDetails = async (reqItem) => {
    setIsLoadingDetails(true);
    setSelectedRequest(reqItem);
    try {
      const res = await api.get(`/auth/registration-requests/${reqItem._id}`);
      if (res.success && res.data) {
        setSelectedRequest(res.data);
      }
    } catch (err) {
      console.error('Failed to load details for request:', err);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  // Close details
  const handleCloseDetails = () => {
    setSelectedRequest(null);
  };

  // Copy helper
  const handleCopy = (text, label) => {
    navigator.clipboard.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(''), 2500);
  };

  // Open action modal
  const openActionModal = (type, reqItem) => {
    setActionModal({
      isOpen: true,
      type,
      request: reqItem,
      reason: '',
      assignedDistributorId: '',
      isSubmitting: false,
      error: '',
      successResult: null,
    });
  };

  const closeActionModal = () => {
    setActionModal({
      isOpen: false,
      type: null,
      request: null,
      reason: '',
      assignedDistributorId: '',
      isSubmitting: false,
      error: '',
      successResult: null,
    });
  };

  // Execute Action (Approve, Reject, Status Change)
  const handleExecuteAction = async (e) => {
    e.preventDefault();
    const { type, request, reason, assignedDistributorId } = actionModal;
    if (!request) return;

    if (type === 'REJECT' && !reason.trim()) {
      setActionModal((prev) => ({ ...prev, error: 'Please enter a rejection reason.' }));
      return;
    }

    setActionModal((prev) => ({ ...prev, isSubmitting: true, error: '' }));

    try {
      if (type === 'APPROVE') {
        const res = await api.post(`/auth/registration-requests/${request._id}/approve`, {
          reason: reason.trim() || undefined,
          assignedDistributorId: assignedDistributorId || undefined,
        });
        if (res.success) {
          setActionModal((prev) => ({
            ...prev,
            isSubmitting: false,
            successResult: res.data,
          }));
          await fetchCounts();
          await fetchRequests();
          if (selectedRequest && selectedRequest._id === request._id) {
            handleOpenDetails(request);
          }
        }
      } else if (type === 'REJECT') {
        const res = await api.post(`/auth/registration-requests/${request._id}/reject`, {
          reason: reason.trim(),
        });
        if (res.success) {
          closeActionModal();
          await fetchCounts();
          await fetchRequests();
          if (selectedRequest && selectedRequest._id === request._id) {
            handleOpenDetails(request);
          }
        }
      } else if (type === 'RESET_PASSWORD') {
        const res = await api.post(`/auth/registration-requests/${request._id}/reset-password`, {
          temporaryPassword: reason.trim() || undefined,
        });
        if (res.success) {
          closeActionModal();
          setSecurityNotice({
            loading: false,
            message: res.message || 'Password reset completed.',
            error: '',
          });
          await fetchCounts();
          await fetchRequests();
          if (selectedRequest && selectedRequest._id === request._id) {
            handleOpenDetails(request);
          }
        }
      } else {
        // Status actions: DEACTIVATE, REACTIVATE, BLOCK, UNBLOCK
        const res = await api.patch(`/auth/registration-requests/${request._id}/status`, {
          action: type,
          reason: reason.trim() || undefined,
        });
        if (res.success) {
          closeActionModal();
          await fetchCounts();
          await fetchRequests();
          if (selectedRequest && selectedRequest._id === request._id) {
            handleOpenDetails(request);
          }
        }
      }
    } catch (err) {
      setActionModal((prev) => ({
        ...prev,
        isSubmitting: false,
        error: err.message || 'Operation failed. Please try again.',
      }));
    }
  };

  const handleUpdateEmail = async (e) => {
    e.preventDefault();
    if (!editEmailModal.request) return;
    const { request, newEmail } = editEmailModal;

    if (!newEmail || !/^\S+@\S+\.\S+$/.test(newEmail.trim())) {
      setEditEmailModal((prev) => ({ ...prev, error: 'Please enter a valid email address.' }));
      return;
    }

    setEditEmailModal((prev) => ({ ...prev, isSubmitting: true, error: '' }));
    try {
      const res = await api.patch(`/auth/registration-requests/${request._id}/email`, {
        email: newEmail.trim().toLowerCase(),
      });
      if (res.success) {
        setEditEmailModal({
          isOpen: false,
          request: null,
          newEmail: '',
          isSubmitting: false,
          error: '',
        });
        await fetchRequests();
        if (selectedRequest && selectedRequest._id === request._id) {
          handleOpenDetails(request);
        }
      }
    } catch (err) {
      setEditEmailModal((prev) => ({
        ...prev,
        isSubmitting: false,
        error: err.response?.data?.message || err.message || 'Failed to update email address.',
      }));
    }
  };

  // Generate or Regenerate 24-hour Temporary Password (Manual activation without SMTP)
  const handleGenerateTempPassword = async (requestId) => {
    setIsGeneratingTempPass(true);
    setSecurityNotice({ loading: false, message: '', error: '' });
    try {
      const res = await api.post(`/auth/registration-requests/${requestId}/generate-temp-password`);
      if (res.success && res.data) {
        setTempPasswordModal({
          isOpen: true,
          data: res.data,
          copied: false,
        });
        await fetchCounts();
        await fetchRequests();
        if (selectedRequest && selectedRequest._id === requestId) {
          handleOpenDetails({ _id: requestId });
        }
      }
    } catch (err) {
      setSecurityNotice({
        loading: false,
        message: '',
        error: err.message || 'Failed to generate temporary password.',
      });
    } finally {
      setIsGeneratingTempPass(false);
    }
  };

  const handleCopyTempPassword = (pwd) => {
    if (!pwd) return;
    navigator.clipboard.writeText(pwd);
    setTempPasswordModal((prev) => ({ ...prev, copied: true }));
    setTimeout(() => {
      setTempPasswordModal((prev) => ({ ...prev, copied: false }));
    }, 3000);
  };

  // Dispatch password setup link to user email
  const handleSendSetupLink = async (requestId) => {
    setSecurityNotice({ loading: true, message: '', error: '' });
    try {
      const res = await api.post(`/auth/registration-requests/${requestId}/send-setup-link`);
      if (res.success) {
        setSecurityNotice({
          loading: false,
          message: res.message || 'Password setup link dispatched successfully to registered email.',
          error: '',
        });
        if (selectedRequest) {
          handleOpenDetails(selectedRequest);
        }
      }
    } catch (err) {
      setSecurityNotice({
        loading: false,
        message: '',
        error: err.message || 'Failed to dispatch password setup link.',
      });
    }
  };

  // Construct Document URL with authentication token
  const getDocumentUrl = (requestId, documentType, isDownload = false) => {
    const token = localStorage.getItem('painterp_token');
    return `${API_BASE_URL}/auth/registration-requests/${requestId}/documents/${documentType}?token=${encodeURIComponent(
      token || ''
    )}${isDownload ? '&download=true' : ''}`;
  };

  // Status badge styling helper
  const renderStatusBadge = (status) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="erp-badge erp-badge-amber">
            <Clock size={12} /> Pending Review
          </span>
        );
      case 'ACTIVE':
        return (
          <span className="erp-badge erp-badge-green">
            <CheckCircle2 size={12} /> Active / Approved
          </span>
        );
      case 'REJECTED':
        return (
          <span className="erp-badge erp-badge-red">
            <XCircle size={12} /> Rejected
          </span>
        );
      case 'BLOCKED':
        return (
          <span className="erp-badge erp-badge-red" style={{ backgroundColor: '#1e293b', color: '#f8fafc' }}>
            <Ban size={12} /> Blocked
          </span>
        );
      case 'DEACTIVATED':
        return (
          <span className="erp-badge" style={{ backgroundColor: '#e2e8f0', color: '#475569' }}>
            <AlertCircle size={12} /> Deactivated
          </span>
        );
      default:
        return <span className="erp-badge erp-badge-amber">{status}</span>;
    }
  };

  const renderTypeBadge = (type) => {
    if (type === 'DISTRIBUTOR') {
      return <span className="erp-badge erp-badge-blue">Distributor</span>;
    }
    if (type === 'DEALER') {
      return <span className="erp-badge erp-badge-green">Dealer</span>;
    }
    return <span className="erp-badge erp-badge-purple">{type}</span>;
  };

  return (
    <div>
      {/* Page Title & Controls */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Registration & Account Approval Management
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '2px' }}>
            Review, verify, and approve Distributor & Dealer mobile onboarding applications with full audit control.
          </p>
        </div>
        <button
          onClick={() => {
            setIsRefreshing(true);
            fetchCounts();
            fetchRequests();
          }}
          className="erp-btn erp-btn-secondary"
          style={{ fontSize: '13px', padding: '8px 14px' }}
          disabled={isRefreshing}
        >
          <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          Refresh Requests
        </button>
      </div>

      {/* Overview Stat Cards */}
      <div className="erp-stat-grid" style={{ marginBottom: '20px' }}>
        <div
          className="erp-stat-card"
          style={{ cursor: 'pointer', borderLeft: activeTab === 'PENDING' ? '3px solid var(--warning)' : undefined }}
          onClick={() => {
            setActiveTab('PENDING');
            setPage(1);
          }}
        >
          <div>
            <div className="erp-stat-label">Pending Approvals</div>
            <div className="erp-stat-value" style={{ color: 'var(--warning)' }}>
              {counts.pending}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Action required
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: 'var(--warning-bg)', color: 'var(--warning)' }}>
            <Clock size={24} />
          </div>
        </div>

        <div
          className="erp-stat-card"
          style={{ cursor: 'pointer', borderLeft: activeTab === 'DISTRIBUTORS' ? '3px solid var(--primary)' : undefined }}
          onClick={() => {
            setActiveTab('DISTRIBUTORS');
            setPage(1);
          }}
        >
          <div>
            <div className="erp-stat-label">Active Distributors</div>
            <div className="erp-stat-value" style={{ color: 'var(--primary)' }}>
              {counts.activeDistributors}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Approved accounts
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: 'var(--primary-light)', color: 'var(--primary)' }}>
            <Building2 size={24} />
          </div>
        </div>

        <div
          className="erp-stat-card"
          style={{ cursor: 'pointer', borderLeft: activeTab === 'DEALERS' ? '3px solid var(--success)' : undefined }}
          onClick={() => {
            setActiveTab('DEALERS');
            setPage(1);
          }}
        >
          <div>
            <div className="erp-stat-label">Active Dealers</div>
            <div className="erp-stat-value" style={{ color: 'var(--success)' }}>
              {counts.activeDealers}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Approved accounts
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success)' }}>
            <Store size={24} />
          </div>
        </div>

        <div
          className="erp-stat-card"
          style={{ cursor: 'pointer', borderLeft: activeTab === 'REJECTED' ? '3px solid var(--danger)' : undefined }}
          onClick={() => {
            setActiveTab('REJECTED');
            setPage(1);
          }}
        >
          <div>
            <div className="erp-stat-label">Rejected Accounts</div>
            <div className="erp-stat-value" style={{ color: 'var(--danger)' }}>
              {counts.rejected}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Declined requests
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger)' }}>
            <XCircle size={24} />
          </div>
        </div>

        <div
          className="erp-stat-card"
          style={{ cursor: 'pointer', borderLeft: activeTab === 'BLOCKED' ? '3px solid #0f172a' : undefined }}
          onClick={() => {
            setActiveTab('BLOCKED');
            setPage(1);
          }}
        >
          <div>
            <div className="erp-stat-label">Blocked / Inactive</div>
            <div className="erp-stat-value" style={{ color: '#0f172a' }}>
              {counts.blocked}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
              Suspended logins
            </div>
          </div>
          <div className="erp-stat-icon-wrapper" style={{ backgroundColor: '#f1f5f9', color: '#0f172a' }}>
            <Ban size={24} />
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div
        style={{
          display: 'flex',
          gap: '8px',
          borderBottom: '1px solid var(--border-color)',
          marginBottom: '18px',
          overflowX: 'auto',
          paddingBottom: '2px',
        }}
      >
        {[
          { key: 'ALL', label: 'All Requests', count: counts.total },
          { key: 'PENDING', label: 'Pending Approvals', count: counts.pending, highlight: counts.pending > 0 },
          { key: 'DISTRIBUTORS', label: 'Active Distributors', count: counts.activeDistributors },
          { key: 'DEALERS', label: 'Active Dealers', count: counts.activeDealers },
          { key: 'REJECTED', label: 'Rejected Accounts', count: counts.rejected },
          { key: 'BLOCKED', label: 'Blocked / Deactivated', count: counts.blocked },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => {
                setActiveTab(tab.key);
                setPage(1);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 16px',
                border: 'none',
                background: 'transparent',
                borderBottom: isActive ? '2px solid var(--primary)' : '2px solid transparent',
                color: isActive ? 'var(--primary)' : 'var(--navy-600)',
                fontWeight: isActive ? 600 : 500,
                fontSize: '13px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              <span>{tab.label}</span>
              <span
                style={{
                  fontSize: '11px',
                  padding: '2px 7px',
                  borderRadius: '10px',
                  backgroundColor: tab.highlight
                    ? 'var(--warning-bg)'
                    : isActive
                    ? 'var(--primary-light)'
                    : '#f1f5f9',
                  color: tab.highlight
                    ? 'var(--warning)'
                    : isActive
                    ? 'var(--primary)'
                    : 'var(--navy-600)',
                  fontWeight: 600,
                }}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search and Filters Bar */}
      <div
        className="erp-card"
        style={{
          padding: '14px 18px',
          marginBottom: '18px',
          display: 'flex',
          gap: '12px',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--navy-500)',
            }}
          />
          <input
            type="text"
            placeholder="Search by Request ID, Business Name, Owner, Mobile, Email, GSTIN..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            className="erp-input"
            style={{ paddingLeft: '36px', height: '38px', fontSize: '13px' }}
          />
        </div>

        {activeTab !== 'DISTRIBUTORS' && activeTab !== 'DEALERS' && (
          <div style={{ minWidth: '160px' }}>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="erp-select"
              style={{ height: '38px', fontSize: '13px' }}
            >
              <option value="ALL">All Business Types</option>
              <option value="DISTRIBUTOR">Distributor Only</option>
              <option value="DEALER">Dealer Only</option>
            </select>
          </div>
        )}

        {(searchTerm || typeFilter !== 'ALL') && (
          <button
            onClick={() => {
              setSearchTerm('');
              setTypeFilter('ALL');
              setPage(1);
            }}
            className="erp-btn erp-btn-secondary"
            style={{ height: '38px', padding: '0 12px', fontSize: '12px' }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Main Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Business Name</th>
              <th>Owner Name</th>
              <th>Type</th>
              <th>Mobile Number</th>
              <th>Email Address</th>
              <th>GSTIN</th>
              <th>Registration Date</th>
              <th>Verification Status</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                    <RefreshCw size={18} className="animate-spin" />
                    <span>Loading registration requests...</span>
                  </div>
                </td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan="10" style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--navy-500)' }}>
                  <ShieldCheck size={36} color="var(--navy-500)" style={{ margin: '0 auto 12px' }} />
                  <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--navy-800)' }}>
                    No registration requests found
                  </div>
                  <div style={{ fontSize: '13px', marginTop: '4px' }}>
                    {searchTerm
                      ? 'No requests match your search criteria. Try a different query.'
                      : activeTab === 'PENDING'
                      ? 'All onboarding applications have been reviewed. There are no pending requests.'
                      : 'No records exist under this category.'}
                  </div>
                </td>
              </tr>
            ) : (
              requests.map((item) => (
                <tr key={item._id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span
                        onClick={() => handleOpenDetails(item)}
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                          fontSize: '12px',
                          color: 'var(--primary)',
                          cursor: 'pointer',
                        }}
                        title="Click to view full details"
                      >
                        {item.reference}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{item.businessName}</div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                      {item.city}, {item.state}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{item.ownerName}</div>
                  </td>
                  <td>{renderTypeBadge(item.sellerType)}</td>
                  <td>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>{item.mobile}</span>
                  </td>
                  <td>
                    <span style={{ fontSize: '12px', color: 'var(--navy-700)' }}>{item.email}</span>
                  </td>
                  <td>
                    {item.gstRegistered && item.gstin ? (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '11px',
                          fontWeight: 600,
                          backgroundColor: '#f1f5f9',
                          padding: '2px 6px',
                          borderRadius: '4px',
                        }}
                      >
                        {item.gstin}
                      </span>
                    ) : (
                      <span style={{ fontSize: '11px', color: 'var(--navy-500)', fontStyle: 'italic' }}>
                        Non-GST
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: '12px' }}>
                      {new Date(item.submittedAt || item.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                    <div style={{ fontSize: '10px', color: 'var(--navy-500)' }}>
                      {new Date(item.submittedAt || item.createdAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>
                  <td>{renderStatusBadge(item.status)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center' }}>
                      <button
                        onClick={() => handleOpenDetails(item)}
                        className="erp-btn erp-btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '12px' }}
                        title="View Full Request Details & Documents"
                      >
                        <Eye size={14} /> View
                      </button>

                      {item.status === 'PENDING' && (
                        <>
                          <button
                            onClick={() => openActionModal('APPROVE', item)}
                            className="erp-btn erp-btn-primary"
                            style={{
                              padding: '6px 10px',
                              fontSize: '12px',
                              backgroundColor: 'var(--success)',
                              borderColor: 'var(--success)',
                            }}
                            title="Approve Registration Request"
                          >
                            <CheckCircle2 size={14} /> Approve
                          </button>
                          <button
                            onClick={() => openActionModal('REJECT', item)}
                            className="erp-btn erp-btn-danger"
                            style={{ padding: '6px 10px', fontSize: '12px' }}
                            title="Reject Registration Request"
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </>
                      )}

                      {item.status === 'ACTIVE' && (
                        <button
                          onClick={() => openActionModal('DEACTIVATE', item)}
                          className="erp-btn erp-btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px', color: 'var(--danger)' }}
                          title="Deactivate Account"
                        >
                          <Ban size={14} /> Deactivate
                        </button>
                      )}

                      {(item.status === 'DEACTIVATED' || item.status === 'BLOCKED') && (
                        <button
                          onClick={() => openActionModal('REACTIVATE', item)}
                          className="erp-btn erp-btn-secondary"
                          style={{ padding: '6px 10px', fontSize: '12px', color: 'var(--success)' }}
                          title="Reactivate Account"
                        >
                          <CheckCircle2 size={14} /> Reactivate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination Footer */}
        <div
          style={{
            padding: '14px 18px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '13px',
            color: 'var(--navy-600)',
          }}
        >
          <div>
            Showing{' '}
            <strong>
              {pagination.total > 0 ? (page - 1) * limit + 1 : 0} to{' '}
              {Math.min(page * limit, pagination.total)}
            </strong>{' '}
            of <strong>{pagination.total}</strong> requests
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px' }}
            >
              <ChevronLeft size={14} /> Previous
            </button>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '0 8px',
                fontWeight: 600,
                color: 'var(--navy-800)',
              }}
            >
              Page {page} of {pagination.totalPages}
            </div>
            <button
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={page >= pagination.totalPages}
              className="erp-btn erp-btn-secondary"
              style={{ padding: '6px 12px', fontSize: '12px' }}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================
          Request Details Modal / Drawer
          =================================================================== */}
      {selectedRequest && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 100,
            padding: '20px',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '850px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
              borderRadius: 'var(--radius-xl)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '1px solid var(--border-color)',
                paddingBottom: '16px',
                marginBottom: '20px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--navy-900)' }}>
                    {selectedRequest.businessName}
                  </h2>
                  {renderTypeBadge(selectedRequest.sellerType)}
                  {renderStatusBadge(selectedRequest.status)}
                </div>
                <div
                  style={{
                    fontSize: '12px',
                    color: 'var(--navy-500)',
                    fontFamily: 'var(--font-mono)',
                    marginTop: '4px',
                  }}
                >
                  Request Reference: <strong>{selectedRequest.reference}</strong>
                </div>
              </div>
              <button
                onClick={handleCloseDetails}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--navy-500)',
                  padding: '4px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Section 1: Business & Owner Profile */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '16px',
                  backgroundColor: '#f8fafc',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Owner Name
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                    {selectedRequest.ownerName}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Business / Firm Name
                  </div>
                  <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                    {selectedRequest.businessName}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Seller Type
                  </div>
                  <div>{renderTypeBadge(selectedRequest.sellerType)}</div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Email Address
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: 'var(--navy-800)', wordBreak: 'break-all' }}>
                      {selectedRequest.email}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditEmailModal({
                          isOpen: true,
                          request: selectedRequest,
                          newEmail: selectedRequest.email,
                          isSubmitting: false,
                          error: '',
                        })
                      }
                      className="erp-btn erp-btn-sm erp-btn-outline"
                      style={{ padding: '2px 8px', fontSize: '11px', height: 'auto' }}
                      title="Edit applicant email"
                    >
                      Edit
                    </button>
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Mobile Number
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {selectedRequest.mobile}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    GST Registration Status
                  </div>
                  <div>
                    {selectedRequest.gstRegistered ? (
                      <span style={{ color: 'var(--success)', fontWeight: 600 }}>GST Registered</span>
                    ) : (
                      <span style={{ color: 'var(--navy-500)' }}>Unregistered / Non-GST</span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    GSTIN
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {selectedRequest.gstin || 'N/A'}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Registration Date
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--navy-800)' }}>
                    {new Date(selectedRequest.createdAt || selectedRequest.submittedAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Approval Date
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--navy-800)' }}>
                    {selectedRequest.approvedAt
                      ? new Date(selectedRequest.approvedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Pending Approval'}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Account Status
                  </div>
                  <div>{renderStatusBadge(selectedRequest.status)}</div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Password Setup Status
                  </div>
                  <div>
                    {selectedRequest.passwordSetupStatus === 'COMPLETED' ||
                    (selectedRequest.createdUserId && !selectedRequest.createdUserId.mustChangePassword) ? (
                      <span className="erp-badge erp-badge-green" style={{ fontSize: '11px' }}>
                        <Check size={11} /> Completed
                      </span>
                    ) : (
                      <span className="erp-badge erp-badge-amber" style={{ fontSize: '11px' }}>
                        <Clock size={11} /> Pending
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Last Login
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--navy-700)' }}>
                    {selectedRequest.createdUserId?.lastLogin
                      ? new Date(selectedRequest.createdUserId.lastLogin).toLocaleString('en-IN')
                      : 'Never logged in'}
                  </div>
                </div>

                <div>
                  <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                    Account Activation Information
                  </div>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color:
                        selectedRequest.status === 'ACTIVE'
                          ? 'var(--success)'
                          : selectedRequest.status === 'BLOCKED'
                          ? 'var(--danger)'
                          : 'var(--navy-600)',
                    }}
                  >
                    {selectedRequest.status === 'ACTIVE'
                      ? 'Active & Ready'
                      : selectedRequest.status === 'BLOCKED'
                      ? 'Blocked Account'
                      : selectedRequest.status === 'DEACTIVATED'
                      ? 'Deactivated'
                      : selectedRequest.status === 'REJECTED'
                      ? 'Rejected'
                      : 'Pending Review'}
                  </div>
                </div>
              </div>

              {/* Section 2: Address */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div
                  className="erp-label"
                  style={{ fontSize: '11px', textTransform: 'uppercase', marginBottom: '8px' }}
                >
                  Principal Place of Business Address
                </div>
                <div style={{ fontSize: '13px', color: 'var(--navy-800)', lineHeight: '1.6' }}>
                  {selectedRequest.address}
                  <br />
                  <strong>City:</strong> {selectedRequest.city} | <strong>State:</strong>{' '}
                  {selectedRequest.state} | <strong>PIN:</strong> {selectedRequest.pincode}
                </div>
              </div>

              {/* Section 3: Uploaded Compliance Documents */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div
                  className="erp-card-title"
                  style={{ fontSize: '14px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <FileText size={16} color="var(--primary)" />
                  Submitted Verification Documents ({selectedRequest.documents?.length || 0})
                </div>

                {(!selectedRequest.documents || selectedRequest.documents.length === 0) ? (
                  <div style={{ fontSize: '13px', color: 'var(--navy-500)', fontStyle: 'italic' }}>
                    No documents were attached with this registration.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '12px' }}>
                    {selectedRequest.documents.map((doc, idx) => (
                      <div
                        key={idx}
                        style={{
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--radius-md)',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                          backgroundColor: '#fafbfc',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span className="erp-badge erp-badge-purple" style={{ fontSize: '11px' }}>
                            {doc.type === 'GST_CERTIFICATE' ? 'GST Certificate' : 'Gumasta / Shop Act'}
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                            {(doc.size / 1024).toFixed(1)} KB
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: '12px',
                            fontWeight: 600,
                            color: 'var(--navy-800)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {doc.originalName}
                        </div>

                        <div style={{ fontSize: '10px', color: 'var(--navy-500)', fontFamily: 'var(--font-mono)' }}>
                          SHA-256: {doc.sha256?.substring(0, 16)}...
                        </div>

                        {/* Action Buttons for Document */}
                        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                          <a
                            href={getDocumentUrl(selectedRequest._id, doc.type, false)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="erp-btn erp-btn-secondary"
                            style={{ flex: 1, padding: '6px', fontSize: '12px', textAlign: 'center' }}
                          >
                            <ExternalLink size={13} /> View / Preview
                          </a>
                          <a
                            href={getDocumentUrl(selectedRequest._id, doc.type, true)}
                            download
                            className="erp-btn erp-btn-secondary"
                            style={{ flex: 1, padding: '6px', fontSize: '12px', textAlign: 'center' }}
                          >
                            <Download size={13} /> Download
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 4: Login & Security */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div
                  className="erp-card-title"
                  style={{
                    fontSize: '14px',
                    marginBottom: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ShieldCheck size={18} color="var(--primary)" />
                    <span>Login & Security</span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 400 }}>
                    Zero Plaintext Exposure • Token-Based Authentication
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '12px',
                    backgroundColor: '#f8fafc',
                    padding: '14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-color)',
                    marginBottom: '14px',
                  }}
                >
                  <div>
                    <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                      Registered Email
                    </div>
                    <div style={{ fontWeight: 600, color: 'var(--navy-900)', wordBreak: 'break-all' }}>
                      {selectedRequest.email}
                    </div>
                  </div>

                  <div>
                    <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                      Mobile Number
                    </div>
                    <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
                      {selectedRequest.mobile || selectedRequest.createdUserId?.phone || 'N/A'}
                    </div>
                  </div>

                  <div>
                    <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                      Login Status
                    </div>
                    <div>
                      {selectedRequest.status === 'ACTIVE' && selectedRequest.createdUserId?.isActive !== false ? (
                        <span className="erp-badge erp-badge-green" style={{ fontSize: '11px' }}>
                          <CheckCircle2 size={11} /> Active
                        </span>
                      ) : (
                        <span className="erp-badge erp-badge-red" style={{ fontSize: '11px' }}>
                          <XCircle size={11} /> Inactive
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                      Password Setup Status
                    </div>
                    <div>
                      {selectedRequest.passwordSetupStatus === 'COMPLETED' ||
                      (selectedRequest.createdUserId && !selectedRequest.createdUserId.mustChangePassword) ? (
                        <span className="erp-badge erp-badge-green" style={{ fontSize: '11px' }}>
                          <Check size={11} /> Completed
                        </span>
                      ) : (
                        <span className="erp-badge erp-badge-amber" style={{ fontSize: '11px' }}>
                          <Clock size={11} /> Pending Setup
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                      Temporary Password Expiry
                    </div>
                    <div>
                      {selectedRequest.temporaryPasswordExpiry ? (
                        new Date(selectedRequest.temporaryPasswordExpiry) > new Date() ? (
                          <span
                            className="erp-badge erp-badge-blue"
                            style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <Clock size={10} /> Active until{' '}
                            {new Date(selectedRequest.temporaryPasswordExpiry).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        ) : (
                          <span className="erp-badge erp-badge-red" style={{ fontSize: '11px' }}>
                            Expired
                          </span>
                        )
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                          Not Generated
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Security Feedback Notices */}
                {securityNotice.message && (
                  <div
                    style={{
                      padding: '10px 14px',
                      backgroundColor: 'var(--success-bg)',
                      border: '1px solid #86efac',
                      borderRadius: 'var(--radius-md)',
                      color: 'var(--success)',
                      fontSize: '12px',
                      marginBottom: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <CheckCircle2 size={16} />
                    <span>{securityNotice.message}</span>
                  </div>
                )}

                {securityNotice.error && (
                  <div
                    style={{
                      padding: '10px 14px',
                      backgroundColor: 'var(--danger-bg)',
                      border: '1px solid #fca5a5',
                      borderRadius: 'var(--radius-md)',
                      color: 'var(--danger)',
                      fontSize: '12px',
                      marginBottom: '12px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <AlertCircle size={16} />
                    <span>{securityNotice.error}</span>
                  </div>
                )}

                {/* Security Action Buttons */}
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                  {selectedRequest.status === 'ACTIVE' && (
                    <>
                      {/* Manual Temporary Password Generation (No SMTP required) */}
                      <button
                        onClick={() => handleGenerateTempPassword(selectedRequest._id)}
                        disabled={isGeneratingTempPass}
                        className="erp-btn erp-btn-primary"
                        style={{
                          fontSize: '12px',
                          padding: '7px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                        }}
                        title={
                          selectedRequest.temporaryPasswordExpiry
                            ? 'Regenerate a new 24-hour temporary login password'
                            : 'Generate a secure 24-hour temporary login password for manual activation'
                        }
                      >
                        <KeyRound size={14} />
                        {isGeneratingTempPass
                          ? 'Generating...'
                          : selectedRequest.temporaryPasswordExpiry
                          ? 'Regenerate Temporary Password'
                          : 'Generate Temporary Password'}
                      </button>

                      <button
                        onClick={() => handleSendSetupLink(selectedRequest._id)}
                        disabled={securityNotice.loading}
                        className="erp-btn erp-btn-secondary"
                        style={{ fontSize: '12px', padding: '7px 12px' }}
                        title="Send Password Setup Link to Registered Email (Requires SMTP)"
                      >
                        <ExternalLink size={14} />
                        {securityNotice.loading ? 'Dispatching...' : 'Send Setup Link (Email)'}
                      </button>

                      <button
                        onClick={() => openActionModal('RESET_PASSWORD', selectedRequest)}
                        className="erp-btn erp-btn-secondary"
                        style={{ fontSize: '12px', padding: '7px 12px' }}
                        title="Reset User Password"
                      >
                        <Lock size={14} /> Reset Password
                      </button>

                      <button
                        onClick={() => openActionModal('BLOCK', selectedRequest)}
                        className="erp-btn erp-btn-danger"
                        style={{ fontSize: '12px', padding: '7px 12px' }}
                        title="Block Account"
                      >
                        <Ban size={14} /> Block Account
                      </button>
                    </>
                  )}

                  {selectedRequest.status === 'BLOCKED' && (
                    <button
                      onClick={() => openActionModal('UNBLOCK', selectedRequest)}
                      className="erp-btn erp-btn-primary"
                      style={{ fontSize: '12px', padding: '7px 12px', backgroundColor: 'var(--success)' }}
                    >
                      <CheckCircle2 size={14} /> Unblock Account
                    </button>
                  )}

                  {selectedRequest.status === 'DEACTIVATED' && (
                    <button
                      onClick={() => openActionModal('REACTIVATE', selectedRequest)}
                      className="erp-btn erp-btn-primary"
                      style={{ fontSize: '12px', padding: '7px 12px', backgroundColor: 'var(--success)' }}
                    >
                      <CheckCircle2 size={14} /> Reactivate Account
                    </button>
                  )}
                </div>
              </div>

              {/* Section 5: Verification & Audit History */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <div
                  className="erp-card-title"
                  style={{ fontSize: '14px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}
                >
                  <Clock size={16} color="var(--navy-600)" />
                  Verification & Audit Timeline
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {selectedRequest.history && selectedRequest.history.length > 0 ? (
                    selectedRequest.history.map((hist, hIdx) => (
                      <div
                        key={hIdx}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '12px',
                          borderLeft: '2px solid var(--primary-border)',
                          paddingLeft: '12px',
                          marginLeft: '6px',
                        }}
                      >
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontWeight: 600, fontSize: '12px', color: 'var(--navy-900)' }}>
                              {hist.status}
                            </span>
                            <span style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                              {new Date(hist.changedAt).toLocaleString('en-IN')}
                            </span>
                            {hist.changedBy && (
                              <span style={{ fontSize: '11px', color: 'var(--navy-600)' }}>
                                by {hist.changedBy.name || hist.changedBy.email || 'Admin'}
                              </span>
                            )}
                          </div>
                          {hist.reason && (
                            <div style={{ fontSize: '12px', color: 'var(--navy-700)', marginTop: '2px' }}>
                              {hist.reason}
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                      No history events recorded.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div
              style={{
                marginTop: '24px',
                borderTop: '1px solid var(--border-color)',
                paddingTop: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <button
                onClick={handleCloseDetails}
                className="erp-btn erp-btn-secondary"
                style={{ padding: '8px 16px', fontSize: '13px' }}
              >
                Close
              </button>

              <div style={{ display: 'flex', gap: '8px' }}>
                {selectedRequest.status === 'PENDING' && (
                  <>
                    <button
                      onClick={() => openActionModal('REJECT', selectedRequest)}
                      className="erp-btn erp-btn-danger"
                      style={{ padding: '8px 16px', fontSize: '13px' }}
                    >
                      <XCircle size={15} /> Reject Account
                    </button>
                    <button
                      onClick={() => openActionModal('APPROVE', selectedRequest)}
                      className="erp-btn erp-btn-primary"
                      style={{
                        padding: '8px 16px',
                        fontSize: '13px',
                        backgroundColor: 'var(--success)',
                        borderColor: 'var(--success)',
                      }}
                    >
                      <CheckCircle2 size={15} /> Approve Account
                    </button>
                  </>
                )}

                {selectedRequest.status === 'ACTIVE' && (
                  <>
                    <button
                      onClick={() => openActionModal('DEACTIVATE', selectedRequest)}
                      className="erp-btn erp-btn-secondary"
                      style={{ padding: '8px 16px', fontSize: '13px', color: 'var(--danger)' }}
                    >
                      <AlertCircle size={15} /> Deactivate
                    </button>
                    <button
                      onClick={() => openActionModal('BLOCK', selectedRequest)}
                      className="erp-btn erp-btn-danger"
                      style={{ padding: '8px 16px', fontSize: '13px', backgroundColor: '#0f172a' }}
                    >
                      <Ban size={15} /> Block Account
                    </button>
                  </>
                )}

                {(selectedRequest.status === 'DEACTIVATED' || selectedRequest.status === 'BLOCKED') && (
                  <button
                    onClick={() => openActionModal('REACTIVATE', selectedRequest)}
                    className="erp-btn erp-btn-primary"
                    style={{
                      padding: '8px 16px',
                      fontSize: '13px',
                      backgroundColor: 'var(--success)',
                      borderColor: 'var(--success)',
                    }}
                  >
                    <CheckCircle2 size={15} /> Reactivate Account
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          Action Confirmation & Execution Modal
          =================================================================== */}
      {actionModal.isOpen && (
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
              maxWidth: '520px',
              padding: '28px',
              borderRadius: 'var(--radius-xl)',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            {/* If action succeeded (Approval credentials view) */}
            {actionModal.successResult ? (
              <div>
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    backgroundColor: 'var(--success-bg)',
                    color: 'var(--success)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 16px',
                  }}
                >
                  <CheckCircle2 size={28} />
                </div>

                <h3
                  style={{
                    fontSize: '18px',
                    fontWeight: 700,
                    textAlign: 'center',
                    color: 'var(--navy-900)',
                    marginBottom: '8px',
                  }}
                >
                  Account Approved Successfully!
                </h3>

                <p
                  style={{
                    fontSize: '13px',
                    color: 'var(--navy-600)',
                    textAlign: 'center',
                    marginBottom: '20px',
                  }}
                >
                  The seller tenant has been established in the database, Chart of Accounts has been seeded, and
                  temporary login credentials have been dispatched via email.
                </p>

                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px',
                    marginBottom: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Business Name:</span>
                    <strong style={{ fontSize: '13px', color: 'var(--navy-900)' }}>
                      {actionModal.successResult.businessName}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Role / Account Type:</span>
                    <strong style={{ fontSize: '13px', color: 'var(--primary)' }}>
                      {actionModal.successResult.sellerType}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Login Email:</span>
                    <strong style={{ fontSize: '13px', color: 'var(--navy-900)' }}>
                      {actionModal.request.email}
                    </strong>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      borderTop: '1px dashed var(--border-color)',
                      paddingTop: '8px',
                    }}
                  >
                    <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Security & Credentials:</span>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--success)',
                      }}
                    >
                      {actionModal.successResult.emailDelivery?.delivered
                        ? 'Expiring Setup Link Sent via Email'
                        : 'Account Provisioned (Zero Plaintext Exposure)'}
                    </span>
                  </div>
                </div>

                <button
                  onClick={closeActionModal}
                  className="erp-btn erp-btn-primary"
                  style={{ width: '100%', padding: '10px', fontSize: '14px' }}
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleExecuteAction}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      backgroundColor:
                        actionModal.type === 'APPROVE' || actionModal.type === 'REACTIVATE'
                          ? 'var(--success-bg)'
                          : 'var(--danger-bg)',
                      color:
                        actionModal.type === 'APPROVE' || actionModal.type === 'REACTIVATE'
                          ? 'var(--success)'
                          : 'var(--danger)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {actionModal.type === 'APPROVE' ? (
                      <CheckCircle2 size={22} />
                    ) : actionModal.type === 'REJECT' ? (
                      <XCircle size={22} />
                    ) : actionModal.type === 'RESET_PASSWORD' ? (
                      <Lock size={22} />
                    ) : (
                      <ShieldAlert size={22} />
                    )}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)' }}>
                      {actionModal.type === 'APPROVE' && 'Confirm Account Approval'}
                      {actionModal.type === 'REJECT' && 'Reject Registration Request'}
                      {actionModal.type === 'DEACTIVATE' && 'Deactivate Account'}
                      {actionModal.type === 'BLOCK' && 'Block Account'}
                      {actionModal.type === 'UNBLOCK' && 'Unblock Account'}
                      {actionModal.type === 'REACTIVATE' && 'Reactivate Account'}
                      {actionModal.type === 'RESET_PASSWORD' && 'Reset Account Password'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                      Request: {actionModal.request?.reference} - {actionModal.request?.businessName}
                    </p>
                  </div>
                </div>

                {actionModal.error && (
                  <div
                    style={{
                      padding: '10px 14px',
                      backgroundColor: 'var(--danger-bg)',
                      border: '1px solid #fecaca',
                      borderRadius: 'var(--radius-md)',
                      color: 'var(--danger)',
                      fontSize: '13px',
                      marginBottom: '14px',
                    }}
                  >
                    {actionModal.error}
                  </div>
                )}

                {actionModal.type === 'APPROVE' && (
                  <p style={{ fontSize: '13px', color: 'var(--navy-700)', marginBottom: '14px', lineHeight: '1.5' }}>
                    Approving this request will automatically create the <strong>{actionModal.request?.sellerType}</strong> seller
                    organization, set up their primary admin user, generate a secure temporary credential, and dispatch
                    an onboarding notification to <strong>{actionModal.request?.email}</strong>.
                  </p>
                )}

                {actionModal.type === 'RESET_PASSWORD' && (
                  <p style={{ fontSize: '13px', color: 'var(--navy-700)', marginBottom: '14px', lineHeight: '1.5' }}>
                    Trigger a secure password reset for <strong>{actionModal.request?.email}</strong>. The user will be required
                    to choose a new password upon signing in.
                  </p>
                )}

                {actionModal.type === 'REJECT' && (
                  <p style={{ fontSize: '13px', color: 'var(--navy-700)', marginBottom: '14px', lineHeight: '1.5' }}>
                    Please provide an explicit reason for declining this onboarding application. The reason will be
                    logged and emailed to <strong>{actionModal.request?.email}</strong>.
                  </p>
                )}

                {(actionModal.type === 'DEACTIVATE' || actionModal.type === 'BLOCK') && (
                  <p style={{ fontSize: '13px', color: 'var(--danger)', marginBottom: '14px', lineHeight: '1.5' }}>
                    Warning: Changing status to <strong>{actionModal.type}</strong> will immediately revoke user login
                    and disable tenant operations across Mobile and Web applications.
                  </p>
                )}

                {actionModal.type === 'APPROVE' && actionModal.request?.sellerType === 'DEALER' && (
                  <div style={{ marginBottom: '16px' }}>
                    <label className="erp-label" style={{ fontWeight: 600 }}>
                      Assign Parent Distributor (Optional / Recommended for Dealers):
                    </label>
                    <select
                      value={actionModal.assignedDistributorId}
                      onChange={(e) =>
                        setActionModal((prev) => ({
                          ...prev,
                          assignedDistributorId: e.target.value,
                        }))
                      }
                      className="erp-input"
                      style={{ width: '100%' }}
                    >
                      <option value="">-- No Direct Distributor (Independent Dealer) --</option>
                      {activeDistributors.map((dist) => (
                        <option key={dist._id} value={dist._id}>
                          {dist.businessName} ({dist.address?.city || dist.stateName || 'Active'})
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px', display: 'block' }}>
                      Links this Dealer to the selected Distributor for stock routing and fulfillment.
                    </span>
                  </div>
                )}

                <div style={{ marginBottom: '18px' }}>
                  <label className="erp-label">
                    {actionModal.type === 'REJECT'
                      ? 'Rejection Reason (Required) *'
                      : actionModal.type === 'RESET_PASSWORD'
                      ? 'New Temporary Password (Optional - leave blank to auto-generate)'
                      : 'Audit Note / Remarks (Optional)'}
                  </label>
                  {actionModal.type === 'RESET_PASSWORD' ? (
                    <input
                      type="text"
                      placeholder="e.g. Paint@2026 or leave blank for automatic generation"
                      value={actionModal.reason}
                      onChange={(e) =>
                        setActionModal((prev) => ({ ...prev, reason: e.target.value }))
                      }
                      className="erp-input"
                    />
                  ) : (
                    <textarea
                      rows={3}
                      placeholder={
                        actionModal.type === 'REJECT'
                          ? 'e.g. GST Certificate blurred or expired, mismatch in business address, etc.'
                          : 'e.g. Approved after physical store verification and KYC review.'
                      }
                      value={actionModal.reason}
                      onChange={(e) =>
                        setActionModal((prev) => ({ ...prev, reason: e.target.value }))
                      }
                      className="erp-input"
                      style={{ resize: 'vertical' }}
                      required={actionModal.type === 'REJECT'}
                    />
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={closeActionModal}
                    className="erp-btn erp-btn-secondary"
                    disabled={actionModal.isSubmitting}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className={
                      actionModal.type === 'APPROVE' || actionModal.type === 'REACTIVATE' || actionModal.type === 'UNBLOCK' || actionModal.type === 'RESET_PASSWORD'
                        ? 'erp-btn erp-btn-primary'
                        : 'erp-btn erp-btn-danger'
                    }
                    disabled={actionModal.isSubmitting}
                    style={
                      actionModal.type === 'APPROVE' || actionModal.type === 'REACTIVATE' || actionModal.type === 'UNBLOCK'
                        ? { backgroundColor: 'var(--success)', borderColor: 'var(--success)' }
                        : {}
                    }
                  >
                    {actionModal.isSubmitting ? (
                      <>
                        <RefreshCw size={14} className="animate-spin" /> Processing...
                      </>
                    ) : actionModal.type === 'APPROVE' ? (
                      'Confirm Approval'
                    ) : actionModal.type === 'REJECT' ? (
                      'Confirm Rejection'
                    ) : actionModal.type === 'RESET_PASSWORD' ? (
                      'Confirm Reset'
                    ) : (
                      `Confirm ${actionModal.type}`
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Email Modal */}
      {editEmailModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 120,
            padding: '20px',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '460px',
              padding: '24px',
              borderRadius: 'var(--radius-xl)',
            }}
          >
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '8px' }}>
              Edit Applicant Email Address
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--navy-600)', marginBottom: '16px' }}>
              Updating the email will update the registration record and any associated user login identity.
            </p>
            {editEmailModal.error && (
              <div
                style={{
                  padding: '10px 14px',
                  backgroundColor: 'var(--danger-bg)',
                  border: '1px solid #fecaca',
                  borderRadius: 'var(--radius-md)',
                  color: 'var(--danger)',
                  fontSize: '13px',
                  marginBottom: '14px',
                }}
              >
                {editEmailModal.error}
              </div>
            )}
            <form onSubmit={handleUpdateEmail}>
              <div style={{ marginBottom: '16px' }}>
                <label className="erp-label">New Email Address *</label>
                <input
                  type="email"
                  value={editEmailModal.newEmail}
                  onChange={(e) =>
                    setEditEmailModal((prev) => ({ ...prev, newEmail: e.target.value }))
                  }
                  className="erp-input"
                  style={{ width: '100%' }}
                  required
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() =>
                    setEditEmailModal({
                      isOpen: false,
                      request: null,
                      newEmail: '',
                      isSubmitting: false,
                      error: '',
                    })
                  }
                  className="erp-btn erp-btn-secondary"
                  disabled={editEmailModal.isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={editEmailModal.isSubmitting}
                >
                  {editEmailModal.isSubmitting ? 'Updating...' : 'Save Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================
          Secure One-Time Temporary Password Display Modal
          =================================================================== */}
      {tempPasswordModal.isOpen && tempPasswordModal.data && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 120,
            padding: '20px',
            backdropFilter: 'blur(4px)',
          }}
        >
          <div
            className="erp-card"
            style={{
              width: '100%',
              maxWidth: '540px',
              padding: '28px',
              borderRadius: 'var(--radius-xl)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              backgroundColor: '#ffffff',
            }}
          >
            {/* Header Badge */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--primary-light)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--primary)',
                  }}
                >
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
                    Temporary Credentials Generated
                  </h3>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)', letterSpacing: '0.5px' }}>
                    CONFIDENTIAL • SECURE ONE-TIME DISPLAY
                  </div>
                </div>
              </div>
              <span className="erp-badge erp-badge-amber" style={{ fontSize: '11px' }}>
                Valid 24 Hours
              </span>
            </div>

            {/* Account Metadata */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                padding: '12px 16px',
                marginBottom: '16px',
                display: 'grid',
                gridTemplateColumns: 'repeat(2, 1fr)',
                gap: '8px',
                fontSize: '12px',
              }}
            >
              <div>
                <span style={{ color: 'var(--navy-500)' }}>Business Firm:</span>{' '}
                <strong style={{ color: 'var(--navy-900)' }}>{tempPasswordModal.data.businessName || 'Authorized Seller'}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)' }}>Owner Name:</span>{' '}
                <strong style={{ color: 'var(--navy-900)' }}>{tempPasswordModal.data.ownerName}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)' }}>Role:</span>{' '}
                <span className="erp-badge erp-badge-blue" style={{ fontSize: '10px' }}>
                  {tempPasswordModal.data.sellerType}
                </span>
              </div>
              <div>
                <span style={{ color: 'var(--navy-500)' }}>Mobile:</span>{' '}
                <strong style={{ color: 'var(--navy-900)' }}>{tempPasswordModal.data.mobile || 'N/A'}</strong>
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <span style={{ color: 'var(--navy-500)' }}>Registered Email:</span>{' '}
                <strong style={{ color: 'var(--navy-900)', wordBreak: 'break-all' }}>{tempPasswordModal.data.email}</strong>
              </div>
            </div>

            {/* Prominent Temporary Password Display Box */}
            <div style={{ marginBottom: '16px' }}>
              <label className="erp-label" style={{ fontSize: '11px', textTransform: 'uppercase', marginBottom: '6px' }}>
                Temporary Login Password
              </label>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: '#f1f5f9',
                  border: '2px dashed var(--primary-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '12px 16px',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '20px',
                    fontWeight: 700,
                    letterSpacing: '2px',
                    color: 'var(--navy-900)',
                    userSelect: 'all',
                  }}
                >
                  {tempPasswordModal.data.temporaryPassword}
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyTempPassword(tempPasswordModal.data.temporaryPassword)}
                  className="erp-btn erp-btn-primary"
                  style={{
                    padding: '8px 14px',
                    fontSize: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {tempPasswordModal.copied ? (
                    <>
                      <Check size={14} color="#ffffff" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy size={14} /> Copy Password
                    </>
                  )}
                </button>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                Expires on: {new Date(tempPasswordModal.data.expiresAt).toLocaleString('en-IN')}
              </div>
            </div>

            {/* Security Notice */}
            <div
              style={{
                backgroundColor: 'var(--amber-bg)',
                border: '1px solid #fde68a',
                borderRadius: 'var(--radius-md)',
                padding: '12px 14px',
                marginBottom: '20px',
                fontSize: '12px',
                color: 'var(--amber-text)',
                display: 'flex',
                gap: '10px',
                lineHeight: '1.4',
              }}
            >
              <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Important Security Notice:</strong>
                <div>
                  This temporary password is shown <strong>ONLY ONCE</strong>. It is stored as a secure one-way bcrypt hash and will <strong>never</strong> be displayed again after closing this window.
                </div>
                <div style={{ marginTop: '4px' }}>
                  Share this password with the applicant. They can sign in on the mobile app using their registered <strong>email or mobile number</strong> and will be required to create their permanent password immediately.
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setTempPasswordModal({ isOpen: false, data: null, copied: false })}
                className="erp-btn erp-btn-primary"
                style={{ width: '100%', padding: '10px', fontSize: '13px', justifyContent: 'center' }}
              >
                I Have Securely Copied / Shared This Password (Close)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
