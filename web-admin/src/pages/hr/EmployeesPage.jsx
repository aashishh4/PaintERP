import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  Users,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Phone,
  Mail,
  Building2,
  CreditCard,
  Briefcase
} from 'lucide-react';

export default function EmployeesPage() {
  const [employees, setEmployees] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    employeeCode: '',
    name: '',
    phone: '',
    email: '',
    department: 'MANUFACTURING',
    designation: '',
    baseSalary: 25000,
    dailyRate: 0,
    bankDetails: {
      accountNumber: '',
      ifsc: '',
      bankName: ''
    }
  });

  const fetchEmployees = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (deptFilter) params.department = deptFilter;
      if (searchTerm) params.search = searchTerm;

      const res = await api.get('/payroll/employees', { params });
      if (res.success && Array.isArray(res.data)) {
        setEmployees(res.data);
      }
    } catch (err) {
      console.error('Failed to load employees:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, [deptFilter]);

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/payroll/employees', formData);
      if (res.success) {
        setMessage(`Employee ${res.data?.name} registered successfully!`);
        setIsModalOpen(false);
        setFormData({
          employeeCode: '',
          name: '',
          phone: '',
          email: '',
          department: 'MANUFACTURING',
          designation: '',
          baseSalary: 25000,
          dailyRate: 0,
          bankDetails: { accountNumber: '', ifsc: '', bankName: '' }
        });
        fetchEmployees();
      } else {
        setError(res.message || 'Failed to register employee');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredEmployees = employees.filter(
    (e) =>
      e.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.employeeCode?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.phone?.includes(searchTerm)
  );

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '24px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Employee Directory & Staff
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Workforce records, plant operators, sales force, designations and salary structures
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> Register Employee
        </button>
      </div>

      {message && (
        <div className="erp-alert erp-alert-success" style={{ marginBottom: '16px' }}>
          <CheckCircle2 size={16} /> {message}
        </div>
      )}
      {error && (
        <div className="erp-alert erp-alert-error" style={{ marginBottom: '16px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {/* Toolbar */}
      <div className="erp-card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--navy-400)'
              }}
            />
            <input
              type="text"
              placeholder="Search by employee code, name, phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="erp-input"
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="erp-input"
            style={{ width: '180px' }}
          >
            <option value="">All Departments</option>
            <option value="MANUFACTURING">Manufacturing</option>
            <option value="SALES">Sales & Marketing</option>
            <option value="LOGISTICS">Logistics & Drivers</option>
            <option value="ACCOUNTS">Accounts & Billing</option>
            <option value="WAREHOUSE">Warehouse Depot</option>
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading employees...
          </div>
        ) : filteredEmployees.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <Users size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No employees registered yet. Click "Register Employee" to add your staff.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Employee Name</th>
                  <th>Department</th>
                  <th>Designation</th>
                  <th>Contact</th>
                  <th style={{ textAlign: 'right' }}>Base Salary</th>
                  <th style={{ textAlign: 'right' }}>Daily Rate</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => (
                  <tr key={emp._id}>
                    <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{emp.employeeCode}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{emp.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
                        Joined: {new Date(emp.joiningDate).toLocaleDateString('en-IN')}
                      </div>
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-blue">{emp.department}</span>
                    </td>
                    <td style={{ fontWeight: 500 }}>{emp.designation}</td>
                    <td>
                      <div style={{ fontSize: '12px' }}>
                        <div>{emp.phone}</div>
                        {emp.email && <div style={{ color: 'var(--navy-500)' }}>{emp.email}</div>}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--navy-900)' }}>
                      ₹{emp.baseSalary?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                    <td style={{ textAlign: 'right', color: 'var(--navy-600)' }}>
                      ₹{emp.dailyRate?.toFixed(2)}
                    </td>
                    <td>
                      <span className="erp-badge erp-badge-green">{emp.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Register Employee */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '600px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Register New Staff / Employee</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateEmployee} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Employee Code</label>
                  <input
                    type="text"
                    placeholder="Auto (EMP-001)"
                    value={formData.employeeCode}
                    onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Anand Kulkarni"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Phone Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="98XXXXXXXX"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Email Address</label>
                  <input
                    type="email"
                    placeholder="staff@painterp.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Department *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="erp-input"
                  >
                    <option value="MANUFACTURING">Manufacturing (Plant)</option>
                    <option value="SALES">Sales & Marketing</option>
                    <option value="LOGISTICS">Logistics & Transportation</option>
                    <option value="ACCOUNTS">Accounts & Billing</option>
                    <option value="WAREHOUSE">Warehouse Depot</option>
                    <option value="MANAGEMENT">Executive Management</option>
                  </select>
                </div>
                <div>
                  <label className="erp-label">Designation *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Senior Machine Operator"
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Monthly Base Salary (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formData.baseSalary}
                    onChange={(e) => setFormData({ ...formData, baseSalary: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Daily Wage Rate (₹)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Auto-calculated (Base / 26)"
                    value={formData.dailyRate}
                    onChange={(e) => setFormData({ ...formData, dailyRate: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
              </div>

              {/* Bank Details */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginBottom: '18px' }}>
                <div>
                  <label className="erp-label">Bank A/C #</label>
                  <input
                    type="text"
                    placeholder="Account Number"
                    value={formData.bankDetails.accountNumber}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, accountNumber: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Bank IFSC</label>
                  <input
                    type="text"
                    placeholder="HDFC0001234"
                    value={formData.bankDetails.ifsc}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, ifsc: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Bank Name</label>
                  <input
                    type="text"
                    placeholder="HDFC Bank"
                    value={formData.bankDetails.bankName}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        bankDetails: { ...formData.bankDetails, bankName: e.target.value }
                      })
                    }
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="erp-btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="erp-btn-primary"
                >
                  {isSubmitting ? 'Registering...' : 'Register Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}