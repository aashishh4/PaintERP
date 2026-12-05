import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  Building2,
  Plus,
  Search,
  CheckCircle,
  XCircle,
  MapPin,
  Phone,
  Mail,
  Store,
  ShieldAlert,
  Loader2,
  Edit2
} from 'lucide-react';

export default function BranchesPage() {
  const [branches, setBranches] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    isHeadOffice: false,
    gstin: '',
    stateCode: '27',
    stateName: 'Maharashtra',
    street: '',
    city: '',
    district: '',
    pincode: '',
    phone: '',
    email: '',
    managerName: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchBranches();
  }, []);

  const fetchBranches = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/branches', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setBranches(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch branches');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenAddModal = () => {
    setEditingBranch(null);
    setFormData({
      name: '',
      code: `BR0${branches.length + 1}`,
      isHeadOffice: branches.length === 0,
      gstin: '',
      stateCode: '27',
      stateName: 'Maharashtra',
      street: '',
      city: '',
      district: '',
      pincode: '',
      phone: '',
      email: '',
      managerName: ''
    });
    setShowModal(true);
  };

  const handleOpenEditModal = (branch) => {
    setEditingBranch(branch);
    setFormData({
      name: branch.name || '',
      code: branch.code || '',
      isHeadOffice: Boolean(branch.isHeadOffice),
      gstin: branch.gstin || '',
      stateCode: branch.stateCode || '27',
      stateName: branch.stateName || 'Maharashtra',
      street: branch.address?.street || '',
      city: branch.address?.city || '',
      district: branch.address?.district || '',
      pincode: branch.address?.pincode || '',
      phone: branch.contact?.phone || '',
      email: branch.contact?.email || '',
      managerName: branch.contact?.managerName || ''
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = localStorage.getItem('erp_token');
      const payload = {
        name: formData.name,
        code: formData.code,
        isHeadOffice: formData.isHeadOffice,
        gstin: formData.gstin,
        stateCode: formData.stateCode,
        stateName: formData.stateName,
        address: {
          street: formData.street,
          city: formData.city,
          district: formData.district,
          state: formData.stateName,
          pincode: formData.pincode
        },
        contact: {
          phone: formData.phone,
          email: formData.email,
          managerName: formData.managerName
        }
      };

      if (editingBranch) {
        await axios.put(`/api/v1/branches/${editingBranch._id}`, payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setSuccess(`Branch "${formData.name}" updated successfully`);
      } else {
        await axios.post('/api/v1/branches', payload, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setSuccess(`Branch "${formData.name}" created successfully`);
      }

      setShowModal(false);
      fetchBranches();
    } catch (err) {
      setError(err.response?.data?.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (branchId) => {
    try {
      const token = localStorage.getItem('erp_token');
      await axios.patch(`/api/v1/branches/${branchId}/toggle-status`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchBranches();
    } catch (err) {
      setError(err.response?.data?.message || 'Status toggle failed');
    }
  };

  const filteredBranches = branches.filter((b) => {
    const q = searchQuery.toLowerCase();
    return (
      b.name?.toLowerCase().includes(q) ||
      b.code?.toLowerCase().includes(q) ||
      b.address?.city?.toLowerCase().includes(q) ||
      b.contact?.managerName?.toLowerCase().includes(q)
    );
  });

  const headOfficeBranch = branches.find((b) => b.isHeadOffice);
  const activeCount = branches.filter((b) => b.status === 'ACTIVE').length;

  return (
    <div className="erp-page-container">
      {/* Page Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Company Branches</h1>
          <p className="erp-page-subtitle">
            Manage multi-branch locations, depot centers, and warehouse points under your company
          </p>
        </div>
        <button className="erp-btn erp-btn-primary" onClick={handleOpenAddModal}>
          <Plus size={16} /> Add New Branch
        </button>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div className="erp-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--blue-50)', color: 'var(--blue-600)' }}>
            <Store size={24} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>TOTAL BRANCHES</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)' }}>{branches.length}</div>
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--green-50)', color: 'var(--green-600)' }}>
            <CheckCircle size={24} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>ACTIVE OPERATIONAL</div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)' }}>{activeCount}</div>
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px', display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: 'var(--purple-50)', color: 'var(--purple-600)' }}>
            <Building2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>HEAD OFFICE</div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--navy-900)' }}>
              {headOfficeBranch ? headOfficeBranch.name : 'Not Assigned'}
            </div>
          </div>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--red-50)', color: 'var(--red-700)', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldAlert size={16} /> {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--green-50)', color: 'var(--green-700)', borderRadius: '8px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <CheckCircle size={16} /> {success}
        </div>
      )}

      {/* Search Bar */}
      <div className="erp-card" style={{ padding: '14px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Search size={18} style={{ color: 'var(--navy-400)' }} />
          <input
            type="text"
            className="erp-input"
            placeholder="Search branches by name, code, city, manager..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ maxWidth: '420px', border: 'none', padding: '6px' }}
          />
        </div>
      </div>

      {/* Branches Table */}
      <div className="erp-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
            Loading company branches...
          </div>
        ) : filteredBranches.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Store size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No branches found</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>Click "Add New Branch" to create additional business locations</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Branch / Location</th>
                <th>Code</th>
                <th>Type</th>
                <th>Address</th>
                <th>Manager & Contact</th>
                <th>GSTIN</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBranches.map((b) => (
                <tr key={b._id}>
                  <td>
                    <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{b.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>{b.stateName || 'Maharashtra'}</div>
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-blue" style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {b.code}
                    </span>
                  </td>
                  <td>
                    {b.isHeadOffice ? (
                      <span className="erp-badge erp-badge-purple">Head Office</span>
                    ) : (
                      <span className="erp-badge" style={{ backgroundColor: 'var(--slate-100)', color: 'var(--slate-700)' }}>
                        Branch Depot
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: '12px', color: 'var(--navy-700)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={12} color="var(--navy-400)" />
                      {b.address?.city || 'City'}, {b.address?.state || ''} {b.address?.pincode ? `(${b.address.pincode})` : ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>{b.contact?.managerName || '—'}</div>
                    {b.contact?.phone && (
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Phone size={10} /> {b.contact.phone}
                      </div>
                    )}
                  </td>
                  <td>
                    <span style={{ fontSize: '12px', fontFamily: 'monospace' }}>{b.gstin || 'Same as Company'}</span>
                  </td>
                  <td>
                    <span className={`erp-badge ${b.status === 'ACTIVE' ? 'erp-badge-green' : 'erp-badge-red'}`}>
                      {b.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button
                        className="erp-btn erp-btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '12px' }}
                        onClick={() => handleOpenEditModal(b)}
                        title="Edit Branch"
                      >
                        <Edit2 size={13} /> Edit
                      </button>
                      {!b.isHeadOffice && (
                        <button
                          className="erp-btn"
                          style={{
                            padding: '4px 8px',
                            fontSize: '12px',
                            color: b.status === 'ACTIVE' ? 'var(--red-600)' : 'var(--green-600)',
                            backgroundColor: 'transparent'
                          }}
                          onClick={() => handleToggleStatus(b._id)}
                        >
                          {b.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add / Edit Branch Modal */}
      {showModal && (
        <div className="erp-modal-overlay">
          <div className="erp-modal-card" style={{ maxWidth: '640px' }}>
            <div className="erp-modal-header">
              <h2 className="erp-modal-title">{editingBranch ? 'Edit Branch' : 'Add New Branch Location'}</h2>
              <button className="erp-modal-close" onClick={() => setShowModal(false)}>
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">Branch Name *</label>
                  <input
                    type="text"
                    required
                    className="erp-input"
                    placeholder="e.g. Pune Central Depot"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-form-label">Branch Code *</label>
                  <input
                    type="text"
                    required
                    className="erp-input"
                    placeholder="e.g. PUN01"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 14px', backgroundColor: 'var(--navy-50)', borderRadius: '8px' }}>
                <input
                  type="checkbox"
                  id="isHeadOfficeCheck"
                  checked={formData.isHeadOffice}
                  onChange={(e) => setFormData({ ...formData, isHeadOffice: e.target.checked })}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                <label htmlFor="isHeadOfficeCheck" style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-900)', cursor: 'pointer' }}>
                  Mark as Primary Head Office
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">GSTIN (Optional, if distinct)</label>
                  <input
                    type="text"
                    maxLength={15}
                    className="erp-input"
                    placeholder="15-character GSTIN"
                    value={formData.gstin}
                    onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="erp-form-label">Branch Manager Name</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="Manager full name"
                    value={formData.managerName}
                    onChange={(e) => setFormData({ ...formData, managerName: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">Contact Phone</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="Phone number"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-form-label">Contact Email</label>
                  <input
                    type="email"
                    className="erp-input"
                    placeholder="branch@company.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="erp-form-label">Street Address</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="Shop/Depot/Plot number, Road"
                  value={formData.street}
                  onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">City</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="City"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-form-label">State</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="State"
                    value={formData.stateName}
                    onChange={(e) => setFormData({ ...formData, stateName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="erp-form-label">PIN Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    className="erp-input"
                    placeholder="6-digit PIN"
                    value={formData.pincode}
                    onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                  />
                </div>
              </div>

              <div className="erp-modal-footer">
                <button type="button" className="erp-btn erp-btn-secondary" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving...' : editingBranch ? 'Update Branch' : 'Create Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
