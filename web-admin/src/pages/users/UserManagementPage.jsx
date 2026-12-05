import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import {
  Users,
  UserPlus,
  ShieldCheck,
  UserCheck,
  Shield,
  AlertTriangle,
  Search,
  RefreshCw,
  KeyRound,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Eye,
  Edit2,
  Lock,
  Unlock,
  Building,
  Briefcase,
  Mail,
  Phone,
  Calendar,
  Clock,
  Sparkles,
  Info,
  X,
  ChevronRight,
  Sliders
} from 'lucide-react';

export default function UserManagementPage({ defaultTab = 'ALL' }) {
  const { user: currentUser } = useAuth();

  const [activeTab, setActiveTab] = useState(defaultTab);
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);
  const [rolesMetadata, setRolesMetadata] = useState([]);
  const [modulesMetadata, setModulesMetadata] = useState([]);
  const [departmentsList, setDepartmentsList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isStatsLoading, setIsStatsLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Modals state
  const [detailsUser, setDetailsUser] = useState(null);
  const [editingUser, setEditingUser] = useState(null);
  const [statusModalUser, setStatusModalUser] = useState(null);
  const [statusChangeTarget, setStatusChangeTarget] = useState('BLOCKED');
  const [statusChangeReason, setStatusChangeReason] = useState('');
  const [tempPassModalData, setTempPassModalData] = useState(null);
  const [copied, setCopied] = useState(false);

  // Notification banners
  const [successBanner, setSuccessBanner] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Create User Form state
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'ACCOUNTS_STAFF',
    department: 'Finance & Accounts',
    designation: '',
    status: 'ACTIVE',
    customPassword: '',
    permissions: []
  });
  const [isCreating, setIsCreating] = useState(false);

  // Sync activeTab if prop changes
  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  // Load metadata (roles, permissions, departments)
  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const res = await api.get('/users/roles-permissions');
        if (res.success && res.data) {
          setRolesMetadata(res.data.roles || []);
          setModulesMetadata(res.data.modules || []);
          setDepartmentsList(res.data.departments || []);
        }
      } catch (err) {
        console.error('Failed to load roles metadata:', err);
      }
    };
    fetchMetadata();
  }, []);

  // Fetch users & stats
  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (roleFilter !== 'ALL') params.role = roleFilter;
      if (statusFilter !== 'ALL') params.status = statusFilter;
      if (deptFilter !== 'ALL') params.department = deptFilter;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      if (activeTab === 'ADMINS') params.scope = 'admins';
      if (activeTab === 'STAFF') params.scope = 'staff';
      if (activeTab === 'BLOCKED') params.status = 'BLOCKED';

      const res = await api.get('/users', { params });
      if (res.success && res.data) {
        setUsers(res.data.users || []);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
      setErrorBanner(err.message || 'Failed to load users.');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchStats = async () => {
    setIsStatsLoading(true);
    try {
      const res = await api.get('/users/stats');
      if (res.success && res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.error('Failed to load user stats:', err);
    } finally {
      setIsStatsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchStats();
  }, [activeTab, roleFilter, statusFilter, deptFilter]);

  // Update default permissions when role changes in create form
  const handleRoleChangeInCreate = (newRole) => {
    const roleMeta = rolesMetadata.find((r) => r.key === newRole);
    setCreateForm((prev) => ({
      ...prev,
      role: newRole,
      permissions: roleMeta ? [...roleMeta.defaultPermissions] : []
    }));
  };

  // Toggle permission item
  const togglePermissionInCreate = (permKey) => {
    setCreateForm((prev) => {
      const exists = prev.permissions.includes(permKey);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== permKey)
          : [...prev.permissions, permKey]
      };
    });
  };

  const toggleAllModulePermissionsInCreate = (moduleActions) => {
    setCreateForm((prev) => {
      const allPresent = moduleActions.every((a) => prev.permissions.includes(a));
      let newPerms = [...prev.permissions];
      if (allPresent) {
        newPerms = newPerms.filter((p) => !moduleActions.includes(p));
      } else {
        moduleActions.forEach((a) => {
          if (!newPerms.includes(a)) newPerms.push(a);
        });
      }
      return { ...prev, permissions: newPerms };
    });
  };

  // Handle Create User Submit
  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSuccessBanner('');
    setErrorBanner('');
    setIsCreating(true);

    try {
      const res = await api.post('/users', createForm);
      if (res.success && res.data) {
        setSuccessBanner(`User "${createForm.name}" created successfully!`);
        setTempPassModalData({
          name: createForm.name,
          email: createForm.email,
          role: createForm.role,
          temporaryPassword: res.data.temporaryPassword,
          expiresAt: res.data.expiresAt
        });

        // Reset form
        setCreateForm({
          name: '',
          email: '',
          phone: '',
          role: 'ACCOUNTS_STAFF',
          department: 'Finance & Accounts',
          designation: '',
          status: 'ACTIVE',
          customPassword: '',
          permissions: []
        });

        await fetchUsers();
        await fetchStats();
      }
    } catch (err) {
      setErrorBanner(err.message || 'Failed to create user account.');
    } finally {
      setIsCreating(false);
    }
  };

  // Handle Status Toggle Submit
  const handleStatusSubmit = async () => {
    if (!statusModalUser) return;
    setErrorBanner('');
    try {
      const res = await api.patch(`/users/${statusModalUser._id}/status`, {
        status: statusChangeTarget,
        reason: statusChangeReason || `Administrator marked account as ${statusChangeTarget}`
      });
      if (res.success) {
        setSuccessBanner(`User status updated to ${statusChangeTarget}`);
        setStatusModalUser(null);
        setStatusChangeReason('');
        await fetchUsers();
        await fetchStats();
      }
    } catch (err) {
      setErrorBanner(err.message || 'Failed to update user status.');
    }
  };

  // Handle Reset Password
  const handleResetPassword = async (targetUser) => {
    setErrorBanner('');
    try {
      const res = await api.post(`/users/${targetUser._id}/reset-password`);
      if (res.success && res.data) {
        setTempPassModalData({
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          temporaryPassword: res.data.temporaryPassword,
          expiresAt: res.data.expiresAt
        });
        setSuccessBanner(`Temporary password generated for ${targetUser.email}`);
        await fetchUsers();
      }
    } catch (err) {
      setErrorBanner(err.message || 'Failed to reset password.');
    }
  };

  // Copy temporary password
  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Helper for Role badge styling
  const getRoleBadge = (role) => {
    switch (role) {
      case 'SUPER_ADMIN':
        return <span className="erp-badge erp-badge-purple">Super Admin</span>;
      case 'COMPANY_ADMIN':
      case 'MANUFACTURER':
        return <span className="erp-badge erp-badge-amber">Company Admin</span>;
      case 'ACCOUNTS_STAFF':
        return <span className="erp-badge erp-badge-blue">Accounts Staff</span>;
      case 'SALES_STAFF':
        return <span className="erp-badge erp-badge-green">Sales Staff</span>;
      case 'OPERATIONS_STAFF':
        return <span className="erp-badge erp-badge-cyan">Operations Staff</span>;
      case 'SUPPORT_STAFF':
        return <span className="erp-badge erp-badge-orange">Support Staff</span>;
      case 'HR_STAFF':
        return <span className="erp-badge erp-badge-pink">HR Staff</span>;
      default:
        return <span className="erp-badge erp-badge-gray">{role}</span>;
    }
  };

  // Helper for Status badge styling
  const getStatusBadge = (status) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <span className="erp-badge erp-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
            Active
          </span>
        );
      case 'BLOCKED':
        return (
          <span className="erp-badge erp-badge-red" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444' }} />
            Blocked
          </span>
        );
      case 'DEACTIVATED':
        return (
          <span className="erp-badge erp-badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#64748b' }} />
            Deactivated
          </span>
        );
      default:
        return <span className="erp-badge erp-badge-gray">{status}</span>;
    }
  };

  // Filtered users for active tab
  const displayedUsers = useMemo(() => {
    let list = [...users];
    if (activeTab === 'ADMINS') {
      list = list.filter((u) => ['SUPER_ADMIN', 'COMPANY_ADMIN', 'MANUFACTURER'].includes(u.role));
    } else if (activeTab === 'STAFF') {
      list = list.filter((u) =>
        ['STAFF', 'ACCOUNTS_STAFF', 'SALES_STAFF', 'OPERATIONS_STAFF', 'SUPPORT_STAFF', 'HR_STAFF'].includes(u.role)
      );
    } else if (activeTab === 'BLOCKED') {
      list = list.filter((u) => u.status === 'BLOCKED' || u.status === 'DEACTIVATED');
    }
    return list;
  }, [users, activeTab]);

  return (
    <div style={{ paddingBottom: '60px' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', color: 'var(--amber-700)', textTransform: 'uppercase' }}>
              Company Administration
            </span>
            <span style={{ color: 'var(--navy-300)' }}>•</span>
            <span style={{ fontSize: '11px', color: 'var(--navy-500)', fontWeight: 600 }}>Nature Tree Paints Pvt. Ltd.</span>
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px', letterSpacing: '-0.02em' }}>
            Company User Management & Roles
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Administer internal company employees, administrators, role capabilities, and security credentials.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            onClick={() => {
              fetchUsers();
              fetchStats();
            }}
            className="erp-btn erp-btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={14} className={isLoading ? 'erp-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={() => setActiveTab('CREATE')}
            className="erp-btn erp-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <UserPlus size={16} />
            Create New User
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successBanner && (
        <div className="erp-alert erp-alert-success" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={18} />
            <span>{successBanner}</span>
          </div>
          <button onClick={() => setSuccessBanner('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="erp-alert erp-alert-danger" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={18} />
            <span>{errorBanner}</span>
          </div>
          <button onClick={() => setErrorBanner('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Metric Cards Bar */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--navy-500)', fontSize: '12px', fontWeight: 600 }}>
            <span>Total Users</span>
            <Users size={16} color="var(--navy-400)" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '6px' }}>
            {isStatsLoading ? '...' : stats?.totalCompanyUsers || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-400)', marginTop: '4px' }}>
            {stats?.activeUsers || 0} active accounts
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--navy-500)', fontSize: '12px', fontWeight: 600 }}>
            <span>Company Admins</span>
            <ShieldCheck size={16} color="var(--amber-600)" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--amber-700)', marginTop: '6px' }}>
            {isStatsLoading ? '...' : stats?.totalAdmins || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-400)', marginTop: '4px' }}>
            {stats?.superAdmins || 0} Super, {stats?.companyAdmins || 0} Company
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--navy-500)', fontSize: '12px', fontWeight: 600 }}>
            <span>Company Staff</span>
            <UserCheck size={16} color="var(--blue-600)" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--blue-700)', marginTop: '6px' }}>
            {isStatsLoading ? '...' : stats?.totalStaff || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-400)', marginTop: '4px' }}>
            Accounts, Sales, Ops, HR
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--navy-500)', fontSize: '12px', fontWeight: 600 }}>
            <span>Inactive / Blocked</span>
            <AlertTriangle size={16} color="var(--red-600)" />
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--red-700)', marginTop: '6px' }}>
            {isStatsLoading ? '...' : stats?.inactiveUsers || 0}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-400)', marginTop: '4px' }}>
            {stats?.blockedUsers || 0} blocked, {stats?.deactivatedUsers || 0} deactivated
          </div>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="erp-tabs" style={{ marginBottom: '20px', borderBottom: '1px solid var(--border-color)', display: 'flex', gap: '4px', overflowX: 'auto' }}>
        <button
          className={`erp-tab-btn ${activeTab === 'ALL' ? 'active' : ''}`}
          onClick={() => setActiveTab('ALL')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <Users size={15} />
          All Users
          {stats?.totalCompanyUsers ? (
            <span className="erp-badge erp-badge-gray" style={{ fontSize: '10px', padding: '2px 6px' }}>
              {stats.totalCompanyUsers}
            </span>
          ) : null}
        </button>

        <button
          className={`erp-tab-btn ${activeTab === 'CREATE' ? 'active' : ''}`}
          onClick={() => setActiveTab('CREATE')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <UserPlus size={15} />
          Create New User
        </button>

        <button
          className={`erp-tab-btn ${activeTab === 'ADMINS' ? 'active' : ''}`}
          onClick={() => setActiveTab('ADMINS')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <ShieldCheck size={15} />
          Company Admins
          {stats?.totalAdmins ? (
            <span className="erp-badge erp-badge-amber" style={{ fontSize: '10px', padding: '2px 6px' }}>
              {stats.totalAdmins}
            </span>
          ) : null}
        </button>

        <button
          className={`erp-tab-btn ${activeTab === 'STAFF' ? 'active' : ''}`}
          onClick={() => setActiveTab('STAFF')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <UserCheck size={15} />
          Company Staff
          {stats?.totalStaff ? (
            <span className="erp-badge erp-badge-blue" style={{ fontSize: '10px', padding: '2px 6px' }}>
              {stats.totalStaff}
            </span>
          ) : null}
        </button>

        <button
          className={`erp-tab-btn ${activeTab === 'ROLES' ? 'active' : ''}`}
          onClick={() => setActiveTab('ROLES')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <Shield size={15} />
          Roles & Permissions
        </button>

        <button
          className={`erp-tab-btn ${activeTab === 'BLOCKED' ? 'active' : ''}`}
          onClick={() => setActiveTab('BLOCKED')}
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', cursor: 'pointer' }}
        >
          <AlertTriangle size={15} />
          Blocked / Deactivated
          {stats?.inactiveUsers ? (
            <span className="erp-badge erp-badge-red" style={{ fontSize: '10px', padding: '2px 6px' }}>
              {stats.inactiveUsers}
            </span>
          ) : null}
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB: CREATE NEW USER                                      */}
      {/* ========================================================= */}
      {activeTab === 'CREATE' ? (
        <div className="erp-card" style={{ padding: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px', marginBottom: '24px' }}>
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--navy-900)' }}>
                Onboard New Company User
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
                Create employee credentials for Nature Tree Paints administration and staff. A 24-hour temporary login password will be generated.
              </p>
            </div>
            <button onClick={() => setActiveTab('ALL')} className="erp-btn erp-btn-secondary" style={{ fontSize: '13px' }}>
              Cancel & View List
            </button>
          </div>

          <form onSubmit={handleCreateUser}>
            {/* 1. Basic Information */}
            <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy-800)', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              1. Basic Profile & Contact Details
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '24px' }}>
              <div>
                <label className="erp-form-label">Full Name *</label>
                <input
                  type="text"
                  required
                  className="erp-form-control"
                  placeholder="e.g. Ramesh Chandra Sharma"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                />
              </div>

              <div>
                <label className="erp-form-label">Email Address (Login Identifier) *</label>
                <input
                  type="email"
                  required
                  className="erp-form-control"
                  placeholder="e.g. ramesh.sharma@naturetreepaints.com"
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                />
              </div>

              <div>
                <label className="erp-form-label">Mobile Number (10 Digits)</label>
                <input
                  type="tel"
                  className="erp-form-control"
                  placeholder="e.g. 9820123456"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                />
              </div>
            </div>

            {/* 2. Organization, Role & Department */}
            <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy-800)', marginBottom: '14px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              2. Role Assignment & Department
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px', marginBottom: '24px' }}>
              <div>
                <label className="erp-form-label">Account Role *</label>
                <select
                  className="erp-form-control"
                  value={createForm.role}
                  onChange={(e) => handleRoleChangeInCreate(e.target.value)}
                >
                  {currentUser?.role === 'SUPER_ADMIN' && (
                    <>
                      <option value="SUPER_ADMIN">Super Admin (Full System Authority)</option>
                      <option value="COMPANY_ADMIN">Company Admin (Nature Tree Paints Executive)</option>
                    </>
                  )}
                  <option value="ACCOUNTS_STAFF">Accounts Staff (Ledgers, GST, Billing)</option>
                  <option value="SALES_STAFF">Sales Staff (CRM, Quotations, Sales Orders)</option>
                  <option value="OPERATIONS_STAFF">Operations Staff (Inventory, Godowns, GRN)</option>
                  <option value="SUPPORT_STAFF">Support Staff (Customer Service & Desk)</option>
                  <option value="HR_STAFF">HR Staff (Employee Directory & Payroll)</option>
                  <option value="STAFF">General Staff (Basic Operations)</option>
                </select>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                  Distributor and Dealer accounts register exclusively via the Android Mobile App.
                </div>
              </div>

              <div>
                <label className="erp-form-label">Department</label>
                <select
                  className="erp-form-control"
                  value={createForm.department}
                  onChange={(e) => setCreateForm({ ...createForm, department: e.target.value })}
                >
                  {departmentsList.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="erp-form-label">Designation / Title</label>
                <input
                  type="text"
                  className="erp-form-control"
                  placeholder="e.g. Senior Billing Executive / Plant Officer"
                  value={createForm.designation}
                  onChange={(e) => setCreateForm({ ...createForm, designation: e.target.value })}
                />
              </div>

              <div>
                <label className="erp-form-label">Initial Account Status</label>
                <select
                  className="erp-form-control"
                  value={createForm.status}
                  onChange={(e) => setCreateForm({ ...createForm, status: e.target.value })}
                >
                  <option value="ACTIVE">ACTIVE (Authorized to login immediately)</option>
                  <option value="DEACTIVATED">DEACTIVATED (Inactive until activated)</option>
                </select>
              </div>
            </div>

            {/* 3. Granular Permissions Selector */}
            <div style={{ marginBottom: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy-800)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    3. Granular Role Permissions
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                    Assigned: {createForm.permissions.length} granular capabilities
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => handleRoleChangeInCreate(createForm.role)}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '12px', padding: '4px 10px' }}
                  >
                    Reset to Role Defaults
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const all = [];
                      modulesMetadata.forEach((m) => {
                        m.actions.forEach((a) => all.push(`${m.key}:${a}`));
                      });
                      setCreateForm({ ...createForm, permissions: all });
                    }}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '12px', padding: '4px 10px' }}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, permissions: [] })}
                    className="erp-btn erp-btn-secondary"
                    style={{ fontSize: '12px', padding: '4px 10px' }}
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '14px' }}>
                {modulesMetadata.map((module) => {
                  const modulePermKeys = module.actions.map((act) => `${module.key}:${act}`);
                  const allSelected = modulePermKeys.every((k) => createForm.permissions.includes(k));
                  const someSelected = modulePermKeys.some((k) => createForm.permissions.includes(k));

                  return (
                    <div
                      key={module.key}
                      style={{
                        background: 'var(--bg-main, #f8fafc)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '8px',
                        padding: '14px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--navy-900)' }}>
                            {module.label}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                            {module.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleAllModulePermissionsInCreate(modulePermKeys)}
                          style={{
                            fontSize: '11px',
                            color: allSelected ? 'var(--red-600)' : 'var(--amber-700)',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            fontWeight: 600
                          }}
                        >
                          {allSelected ? 'Deselect All' : 'Select All'}
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                        {module.actions.map((act) => {
                          const permKey = `${module.key}:${act}`;
                          const isChecked = createForm.permissions.includes(permKey);

                          return (
                            <label
                              key={permKey}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '4px 8px',
                                borderRadius: '4px',
                                border: isChecked ? '1px solid var(--amber-600)' : '1px solid var(--border-color)',
                                background: isChecked ? 'var(--amber-50, #fefce8)' : '#fff',
                                cursor: 'pointer',
                                fontSize: '12px',
                                fontWeight: isChecked ? 600 : 400,
                                color: isChecked ? 'var(--amber-900)' : 'var(--navy-700)'
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => togglePermissionInCreate(permKey)}
                                style={{ accentColor: 'var(--amber-600)' }}
                              />
                              <span style={{ textTransform: 'capitalize' }}>{act}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4. Credentials & Security Information */}
            <div style={{ background: 'var(--navy-50, #f1f5f9)', padding: '16px', borderRadius: '8px', marginBottom: '24px', display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
              <KeyRound size={20} color="var(--amber-700)" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '13px', color: 'var(--navy-900)' }}>
                  Automated Security Credentials Delivery
                </div>
                <div style={{ fontSize: '12px', color: 'var(--navy-600)', marginTop: '2px', lineHeight: 1.5 }}>
                  A cryptographically secure temporary password will be generated automatically. You will be able to copy the password upon submission to deliver to the employee. The user will be required to choose a new permanent password on their first login.
                </div>
              </div>
            </div>

            {/* Submit Button */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setActiveTab('ALL')}
                className="erp-btn erp-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreating}
                className="erp-btn erp-btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                {isCreating ? (
                  <>
                    <RefreshCw size={14} className="erp-spin" />
                    Creating User...
                  </>
                ) : (
                  <>
                    <UserPlus size={16} />
                    Create Company User
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : activeTab === 'ROLES' ? (
        /* ========================================================= */
        /* TAB: ROLES & PERMISSIONS OVERVIEW MATRIX                  */
        /* ========================================================= */
        <div>
          <div className="erp-card" style={{ padding: '24px', marginBottom: '20px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--navy-900)', marginBottom: '8px' }}>
              Company Roles & Operational Capability Matrix
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--navy-500)', lineHeight: 1.5 }}>
              Nature Tree Paints enforces strict separation of responsibilities between executive administrators, specialized departmental staff, and external mobile partners.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '16px' }}>
            {rolesMetadata.map((role) => (
              <div key={role.key} className="erp-card" style={{ padding: '20px', display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--navy-900)' }}>
                      {role.label}
                    </div>
                    <div style={{ marginTop: '4px' }}>
                      {getRoleBadge(role.key)}
                    </div>
                  </div>
                  <span className="erp-badge erp-badge-gray" style={{ fontSize: '11px' }}>
                    {role.category}
                  </span>
                </div>

                <p style={{ fontSize: '12px', color: 'var(--navy-600)', lineHeight: 1.5, marginBottom: '14px', flexGrow: 1 }}>
                  {role.description}
                </p>

                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--navy-500)', marginBottom: '6px' }}>
                    Default Granted Permissions ({role.defaultPermissions?.length || 0})
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', maxHeight: '120px', overflowY: 'auto' }}>
                    {role.defaultPermissions?.map((perm) => (
                      <span
                        key={perm}
                        style={{
                          fontSize: '10px',
                          background: 'var(--bg-main, #f1f5f9)',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          color: 'var(--navy-700)',
                          border: '1px solid var(--border-color)'
                        }}
                      >
                        {perm}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ========================================================= */
        /* TAB: USERS LIST (ALL, ADMINS, STAFF, BLOCKED)             */
        /* ========================================================= */
        <div>
          {/* Filter Bar */}
          <div className="erp-card" style={{ padding: '16px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flex: '1 1 280px', position: 'relative' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '10px', color: 'var(--navy-400)' }} />
                <input
                  type="text"
                  className="erp-form-control"
                  style={{ paddingLeft: '36px' }}
                  placeholder="Search by name, email, phone, designation..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && fetchUsers()}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {activeTab === 'ALL' && (
                  <select
                    className="erp-form-control"
                    style={{ width: 'auto' }}
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                  >
                    <option value="ALL">All Roles</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                    <option value="COMPANY_ADMIN">Company Admin</option>
                    <option value="ACCOUNTS_STAFF">Accounts Staff</option>
                    <option value="SALES_STAFF">Sales Staff</option>
                    <option value="OPERATIONS_STAFF">Operations Staff</option>
                    <option value="SUPPORT_STAFF">Support Staff</option>
                    <option value="HR_STAFF">HR Staff</option>
                    <option value="STAFF">General Staff</option>
                  </select>
                )}

                {activeTab !== 'BLOCKED' && (
                  <select
                    className="erp-form-control"
                    style={{ width: 'auto' }}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ACTIVE">Active</option>
                    <option value="BLOCKED">Blocked</option>
                    <option value="DEACTIVATED">Deactivated</option>
                  </select>
                )}

                <select
                  className="erp-form-control"
                  style={{ width: 'auto' }}
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                >
                  <option value="ALL">All Departments</option>
                  {departmentsList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <button
                  onClick={fetchUsers}
                  className="erp-btn erp-btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  Filter
                </button>
              </div>
            </div>
          </div>

          {/* Users Table */}
          <div className="erp-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>User & Identity</th>
                    <th>Role</th>
                    <th>Department & Title</th>
                    <th>Permissions</th>
                    <th>Status</th>
                    <th>Last Active</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                        <RefreshCw size={24} className="erp-spin" style={{ margin: '0 auto 8px' }} />
                        <div>Loading Company Users...</div>
                      </td>
                    </tr>
                  ) : displayedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--navy-500)' }}>
                        <Users size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                        <div style={{ fontWeight: 600 }}>No company users match the selected filters.</div>
                        <div style={{ fontSize: '12px', marginTop: '4px' }}>Click "Create New User" to onboard an employee.</div>
                      </td>
                    </tr>
                  ) : (
                    displayedUsers.map((u) => {
                      const isSelf = currentUser?._id === u._id || currentUser?.id === u._id;
                      const isSuper = u.role === 'SUPER_ADMIN';

                      return (
                        <tr key={u._id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div
                                style={{
                                  width: '36px',
                                  height: '36px',
                                  borderRadius: '50%',
                                  background: 'var(--amber-100)',
                                  color: 'var(--amber-800)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 700,
                                  fontSize: '14px',
                                  flexShrink: 0
                                }}
                              >
                                {u.name ? u.name.charAt(0).toUpperCase() : 'U'}
                              </div>
                              <div>
                                <div style={{ fontWeight: 700, color: 'var(--navy-900)', fontSize: '13px' }}>
                                  {u.name} {isSelf && <span style={{ fontSize: '10px', color: 'var(--amber-700)', fontWeight: 600 }}>(You)</span>}
                                </div>
                                <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                                  {u.email}
                                </div>
                                {u.phone && (
                                  <div style={{ fontSize: '11px', color: 'var(--navy-400)' }}>
                                    {u.phone}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          <td>{getRoleBadge(u.role)}</td>

                          <td>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-800)' }}>
                              {u.department || 'General Operations'}
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                              {u.designation || 'Staff Member'}
                            </div>
                          </td>

                          <td>
                            <span
                              className="erp-badge erp-badge-gray"
                              style={{ cursor: 'pointer' }}
                              onClick={() => setDetailsUser(u)}
                              title="Click to view full permission capability list"
                            >
                              {u.permissions?.length || 0} permissions
                            </span>
                          </td>

                          <td>{getStatusBadge(u.status)}</td>

                          <td>
                            <div style={{ fontSize: '12px', color: 'var(--navy-700)' }}>
                              {u.lastLogin ? new Date(u.lastLogin).toLocaleDateString() : 'Never logged in'}
                            </div>
                            <div style={{ fontSize: '10px', color: 'var(--navy-400)' }}>
                              Created {new Date(u.createdAt).toLocaleDateString()}
                            </div>
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                onClick={() => setDetailsUser(u)}
                                className="erp-btn erp-btn-secondary"
                                style={{ padding: '5px 8px', fontSize: '11px' }}
                                title="View User Details & Audit Trail"
                              >
                                <Eye size={13} />
                              </button>

                              <button
                                onClick={() => handleResetPassword(u)}
                                className="erp-btn erp-btn-secondary"
                                style={{ padding: '5px 8px', fontSize: '11px', color: 'var(--amber-700)' }}
                                title="Generate 24h Temporary Login Password"
                              >
                                <KeyRound size={13} />
                              </button>

                              {!isSelf && (!isSuper || currentUser?.role === 'SUPER_ADMIN') && (
                                <button
                                  onClick={() => {
                                    setStatusModalUser(u);
                                    setStatusChangeTarget(u.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE');
                                  }}
                                  className="erp-btn erp-btn-secondary"
                                  style={{
                                    padding: '5px 8px',
                                    fontSize: '11px',
                                    color: u.status === 'ACTIVE' ? 'var(--red-600)' : 'var(--green-700)'
                                  }}
                                  title={u.status === 'ACTIVE' ? 'Block Account' : 'Reactivate Account'}
                                >
                                  {u.status === 'ACTIVE' ? <Lock size={13} /> : <Unlock size={13} />}
                                </button>
                              )}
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
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: ONE-TIME TEMPORARY PASSWORD DISPLAY               */}
      {/* ========================================================= */}
      {tempPassModalData && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '480px', padding: '24px' }}>
            <div style={{ textAlign: 'center', marginBottom: '16px' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '50%',
                  background: 'var(--amber-100)',
                  color: 'var(--amber-800)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px'
                }}
              >
                <KeyRound size={28} />
              </div>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy-900)' }}>
                Temporary Login Credentials
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '4px' }}>
                One-time dispatch for <strong>{tempPassModalData.name}</strong> ({tempPassModalData.email})
              </p>
            </div>

            <div
              style={{
                background: 'var(--amber-50, #fefce8)',
                border: '1px dashed var(--amber-400)',
                borderRadius: '8px',
                padding: '16px',
                marginBottom: '16px',
                textAlign: 'center'
              }}
            >
              <div style={{ fontSize: '11px', color: 'var(--amber-800)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Temporary Password (24-Hour Expiry)
              </div>
              <div
                style={{
                  fontSize: '22px',
                  fontWeight: 800,
                  color: 'var(--navy-900)',
                  fontFamily: 'monospace',
                  letterSpacing: '0.1em',
                  margin: '10px 0'
                }}
              >
                {tempPassModalData.temporaryPassword}
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(tempPassModalData.temporaryPassword)}
                className="erp-btn erp-btn-secondary"
                style={{ fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                {copied ? 'Copied to Clipboard!' : 'Copy Temporary Password'}
              </button>
            </div>

            <div style={{ fontSize: '12px', color: 'var(--navy-600)', lineHeight: 1.5, marginBottom: '20px' }}>
              <strong>Important Security Policy:</strong> This plaintext temporary password will not be displayed again. Deliver it securely to the employee. They will be forced to choose a permanent password upon first logging into the Web Admin Panel.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setTempPassModalData(null)}
                className="erp-btn erp-btn-primary"
                style={{ width: '100%' }}
              >
                I Have Securely Copied / Dispatched This Password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: STATUS CHANGE CONFIRMATION                         */}
      {/* ========================================================= */}
      {statusModalUser && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '440px', padding: '24px' }}>
            <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy-900)', marginBottom: '8px' }}>
              Update Account Status
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginBottom: '16px' }}>
              Change account status for <strong>{statusModalUser.name}</strong> ({statusModalUser.email}).
            </p>

            <div style={{ marginBottom: '14px' }}>
              <label className="erp-form-label">New Status</label>
              <select
                className="erp-form-control"
                value={statusChangeTarget}
                onChange={(e) => setStatusChangeTarget(e.target.value)}
              >
                <option value="ACTIVE">ACTIVE (Authorize immediate login)</option>
                <option value="BLOCKED">BLOCKED (Prevent login & suspend session)</option>
                <option value="DEACTIVATED">DEACTIVATED (Account deactivated)</option>
              </select>
            </div>

            <div style={{ marginBottom: '20px' }}>
              <label className="erp-form-label">Reason for Status Change *</label>
              <textarea
                rows={3}
                required
                className="erp-form-control"
                placeholder="Enter audit trail reason for this action..."
                value={statusChangeReason}
                onChange={(e) => setStatusChangeReason(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setStatusModalUser(null)}
                className="erp-btn erp-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStatusSubmit}
                className="erp-btn erp-btn-primary"
                style={{
                  background: statusChangeTarget === 'ACTIVE' ? 'var(--green-700)' : 'var(--red-700)'
                }}
              >
                Confirm Status Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: USER DETAILS & AUDIT LOG                           */}
      {/* ========================================================= */}
      {detailsUser && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '640px', padding: '24px', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '50%',
                    background: 'var(--amber-100)',
                    color: 'var(--amber-800)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: '16px'
                  }}
                >
                  {detailsUser.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--navy-900)' }}>
                    {detailsUser.name}
                  </h3>
                  <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
                    {detailsUser.email}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setDetailsUser(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--navy-400)' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Profile Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', marginBottom: '20px', background: 'var(--bg-main, #f8fafc)', padding: '14px', borderRadius: '8px' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Role</div>
                <div style={{ marginTop: '2px' }}>{getRoleBadge(detailsUser.role)}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Account Status</div>
                <div style={{ marginTop: '2px' }}>{getStatusBadge(detailsUser.status)}</div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Department</div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-800)', marginTop: '2px' }}>
                  {detailsUser.department || 'General Operations'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Designation</div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-800)', marginTop: '2px' }}>
                  {detailsUser.designation || 'Staff'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Mobile Number</div>
                <div style={{ fontSize: '13px', color: 'var(--navy-700)', marginTop: '2px' }}>
                  {detailsUser.phone || 'Not recorded'}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--navy-400)', fontWeight: 600 }}>Created Date</div>
                <div style={{ fontSize: '13px', color: 'var(--navy-700)', marginTop: '2px' }}>
                  {new Date(detailsUser.createdAt).toLocaleString()}
                </div>
              </div>
            </div>

            {/* Permissions list */}
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy-800)', textTransform: 'uppercase', marginBottom: '8px' }}>
                Assigned Permissions ({detailsUser.permissions?.length || 0})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '140px', overflowY: 'auto', background: '#fff', border: '1px solid var(--border-color)', padding: '10px', borderRadius: '6px' }}>
                {detailsUser.permissions && detailsUser.permissions.length > 0 ? (
                  detailsUser.permissions.map((p) => (
                    <span
                      key={p}
                      style={{
                        fontSize: '11px',
                        background: 'var(--amber-50, #fefce8)',
                        border: '1px solid var(--amber-300)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        color: 'var(--amber-900)'
                      }}
                    >
                      {p}
                    </span>
                  ))
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--navy-400)' }}>No explicit permissions assigned.</div>
                )}
              </div>
            </div>

            {/* Audit History Timeline */}
            <div>
              <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy-800)', textTransform: 'uppercase', marginBottom: '8px' }}>
                Account History & Audit Trail
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '160px', overflowY: 'auto' }}>
                {detailsUser.history && detailsUser.history.length > 0 ? (
                  detailsUser.history.slice().reverse().map((h, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '8px 12px',
                        background: 'var(--bg-main, #f8fafc)',
                        borderLeft: '3px solid var(--amber-600)',
                        borderRadius: '4px',
                        fontSize: '12px'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--navy-500)', fontSize: '11px' }}>
                        <span style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{h.action}</span>
                        <span>{new Date(h.changedAt).toLocaleString()}</span>
                      </div>
                      <div style={{ color: 'var(--navy-700)', marginTop: '2px' }}>
                        {h.reason || 'Event recorded'}
                      </div>
                      {h.changedByName && (
                        <div style={{ fontSize: '10px', color: 'var(--navy-400)', marginTop: '2px' }}>
                          By: {h.changedByName}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: '12px', color: 'var(--navy-400)' }}>No audit events recorded.</div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button
                type="button"
                onClick={() => setDetailsUser(null)}
                className="erp-btn erp-btn-secondary"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
