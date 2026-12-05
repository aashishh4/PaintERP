import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { Users, UserPlus, CheckCircle2, AlertCircle, Shield, Loader2 } from 'lucide-react';

export default function UsersStaffPage() {
  const { user } = useAuth();

  const [staffList, setStaffList] = useState([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(true);
  const [isAdding, setIsAdding] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    permissions: ['billing:create', 'billing:view', 'inventory:view']
  });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchStaff = async () => {
    setIsLoadingStaff(true);
    try {
      const res = await api.get('/auth/staff');
      if (res.success && Array.isArray(res.data)) {
        setStaffList(res.data);
      }
    } catch (err) {
      console.error('Failed to load staff list:', err);
    } finally {
      setIsLoadingStaff(false);
    }
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  const availablePermissions = [
    { key: 'billing:create', label: 'Create GST Invoices & Bills' },
    { key: 'billing:view', label: 'View Sales History & Invoices' },
    { key: 'billing:cancel', label: 'Cancel Invoices & Issue Credit Notes' },
    { key: 'inventory:view', label: 'View Stock & Batches' },
    { key: 'inventory:manage', label: 'Adjust Stock & Transfer' },
    { key: 'purchase:manage', label: 'Record Inward Material (GRN)' },
    { key: 'party:manage', label: 'Manage Customers & Suppliers' },
    { key: 'payment:record', label: 'Record Cash / Bank Receipts' },
    { key: 'report:view', label: 'View GST & Financial Reports' }
  ];

  const handleTogglePermission = (permKey) => {
    setFormData((prev) => {
      const exists = prev.permissions.includes(permKey);
      return {
        ...prev,
        permissions: exists
          ? prev.permissions.filter((p) => p !== permKey)
          : [...prev.permissions, permKey]
      };
    });
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const res = await api.post('/auth/staff', formData);
      if (res.success) {
        setMessage(`Staff member ${formData.name} created successfully!`);
        setIsAdding(false);
        setFormData({
          name: '',
          email: '',
          phone: '',
          password: '',
          permissions: ['billing:create', 'billing:view', 'inventory:view']
        });
        await fetchStaff();
      }
    } catch (err) {
      setError(err.message || 'Failed to create staff member');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            Employee & Staff Access Control
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Manage operators, cashiers, salesmen and their specific operational permissions
          </p>
        </div>

        <button
          onClick={() => setIsAdding(!isAdding)}
          className="erp-btn erp-btn-primary"
        >
          <UserPlus size={16} /> {isAdding ? 'Cancel' : 'Add Staff Member'}
        </button>
      </div>

      {message && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <CheckCircle2 size={16} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '12px 16px',
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger)',
            borderRadius: 'var(--radius-md)',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px'
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Add Staff Form Modal / Inline Box */}
      {isAdding && (
        <div className="erp-card" style={{ marginBottom: '24px', borderColor: 'var(--primary-border)' }}>
          <div className="erp-card-header">
            <div className="erp-card-title">New Staff Onboarding</div>
          </div>

          <form onSubmit={handleCreateStaff} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
              <div>
                <label className="erp-label">Staff Member Name *</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. Ramesh Kulkarni"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="erp-label">Email Address *</label>
                <input
                  type="email"
                  className="erp-input"
                  placeholder="ramesh@naturetreepaints.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="erp-label">Contact Phone</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="9876543210"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>

              <div>
                <label className="erp-label">Initial Password *</label>
                <input
                  type="password"
                  className="erp-input"
                  placeholder="••••••••••••"
                  value={formData.password}
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                  required
                />
              </div>
            </div>

            <div>
              <label className="erp-label" style={{ marginBottom: '8px' }}>
                Operational Permissions
              </label>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: '8px',
                  backgroundColor: '#f8fafc',
                  padding: '16px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-color)'
                }}
              >
                {availablePermissions.map((perm) => (
                  <label
                    key={perm.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      fontSize: '13px',
                      color: 'var(--navy-800)',
                      cursor: 'pointer'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={formData.permissions.includes(perm.key)}
                      onChange={() => handleTogglePermission(perm.key)}
                    />
                    {perm.label}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
              <button
                type="submit"
                className="erp-btn erp-btn-primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating Staff...' : 'Create Staff Member'}
              </button>
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="erp-btn erp-btn-secondary"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Staff Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Employee Name</th>
              <th>Role</th>
              <th>Email</th>
              <th>Status</th>
              <th>Permissions</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>{user?.name} (You)</strong>
                <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>Owner / Primary Admin</div>
              </td>
              <td>
                <span className="erp-badge erp-badge-purple">{user?.role}</span>
              </td>
              <td>{user?.email}</td>
              <td>
                <span className="erp-badge erp-badge-green">Active</span>
              </td>
              <td>
                <span className="erp-badge erp-badge-blue">Full Organization Admin Access</span>
              </td>
            </tr>
            {staffList.map((staff) => (
              <tr key={staff._id}>
                <td>
                  <strong>{staff.name}</strong>
                  <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{staff.phone || 'Staff User'}</div>
                </td>
                <td>
                  <span className="erp-badge erp-badge-blue">STAFF</span>
                </td>
                <td>{staff.email}</td>
                <td>
                  <span className={`erp-badge ${staff.isActive ? 'erp-badge-green' : 'erp-badge-red'}`}>
                    {staff.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                    {staff.permissions && staff.permissions.length > 0 ? (
                      staff.permissions.map((p) => (
                        <span key={p} className="erp-badge erp-badge-blue" style={{ fontSize: '10px' }}>
                          {p.replace(':', ' ')}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: '12px', color: 'var(--navy-500)' }}>No special permissions</span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {staffList.length === 0 && !isLoadingStaff && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--navy-500)', padding: '24px' }}>
                  No additional staff members added yet. Click &quot;Add Staff Member&quot; to invite operators or billing cashiers.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
