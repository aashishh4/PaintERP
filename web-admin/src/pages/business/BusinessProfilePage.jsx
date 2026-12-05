import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import { Building2, Landmark, Receipt, Save, CheckCircle2, AlertCircle, Calendar, Plus } from 'lucide-react';
import axios from 'axios';

export default function BusinessProfilePage() {
  const { seller } = useAuth();

  const [formData, setFormData] = useState({
    tradeName: seller?.tradeName || '',
    street: seller?.address?.street || '',
    city: seller?.address?.city || '',
    pincode: seller?.address?.pincode || '',
    phone: seller?.contact?.phone || '',
    accountName: seller?.bankDetails?.accountName || '',
    accountNumber: seller?.bankDetails?.accountNumber || '',
    ifsc: seller?.bankDetails?.ifsc || '',
    bankName: seller?.bankDetails?.bankName || '',
    branch: seller?.bankDetails?.branch || '',
    upiId: seller?.bankDetails?.upiId || '',
    prefix: seller?.invoiceSettings?.prefix || 'INV',
    termsAndConditions: seller?.invoiceSettings?.termsAndConditions || ''
  });

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [financialYears, setFinancialYears] = useState([]);
  const [activeFy, setActiveFy] = useState('');
  const [showAddFy, setShowAddFy] = useState(false);
  const [newFyYear, setNewFyYear] = useState('27-28');
  const [newFyStart, setNewFyStart] = useState('2027-04-01');
  const [newFyEnd, setNewFyEnd] = useState('2028-03-31');

  React.useEffect(() => {
    fetchCompanyDetails();
  }, []);

  const fetchCompanyDetails = async () => {
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/company/details', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.data?.company) {
        setFinancialYears(res.data.data.company.financialYears || []);
        setActiveFy(res.data.data.company.activeFinancialYear || '26-27');
      }
    } catch (err) {
      console.error('Failed to fetch financial years:', err);
    }
  };

  const handleSetActiveFy = async (year) => {
    try {
      const token = localStorage.getItem('erp_token');
      await axios.put(
        '/api/v1/company/financial-years/active',
        { year },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setActiveFy(year);
      setMessage(`Active financial year switched to ${year}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to switch financial year');
    }
  };

  const handleAddFy = async (e) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem('erp_token');
      await axios.post(
        '/api/v1/company/financial-years',
        {
          year: newFyYear,
          startDate: newFyStart,
          endDate: newFyEnd,
          setAsActive: false
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowAddFy(false);
      setMessage(`Financial year ${newFyYear} added successfully`);
      fetchCompanyDetails();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add financial year');
    }
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setIsSaving(true);

    try {
      const payload = {
        tradeName: formData.tradeName,
        address: {
          street: formData.street,
          city: formData.city,
          pincode: formData.pincode
        },
        contact: {
          phone: formData.phone
        },
        bankDetails: {
          accountName: formData.accountName,
          accountNumber: formData.accountNumber,
          ifsc: formData.ifsc,
          bankName: formData.bankName,
          branch: formData.branch,
          upiId: formData.upiId
        },
        invoiceSettings: {
          prefix: formData.prefix,
          termsAndConditions: formData.termsAndConditions
        }
      };

      const res = await api.put('/auth/seller-profile', payload);
      if (res.success) {
        setMessage('Business profile and invoice settings updated successfully!');
      }
    } catch (err) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
          Business Profile & GST Configuration
        </h1>
        <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
          Configure your seller identity, bank account details, and invoice series settings
        </p>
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

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* Business Identity */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Building2 size={18} color="var(--primary)" />
              <span>Business Entity Details</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            <div>
              <label className="erp-label">Legal Entity Name (Locked)</label>
              <input
                type="text"
                className="erp-input"
                value={seller?.sellerType === 'MANUFACTURER' || !seller?.businessName || seller.businessName.includes('Alpha Paints') ? 'NATURE TREE PAINTS PVT. LTD.' : (seller?.businessName || '')}
                disabled
                style={{ backgroundColor: '#f8fafc', color: 'var(--navy-600)' }}
              />
            </div>

            <div>
              <label className="erp-label">Trade / Brand Name</label>
              <input
                type="text"
                name="tradeName"
                className="erp-input"
                value={formData.tradeName}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">GSTIN (Validated)</label>
              <input
                type="text"
                className="erp-input"
                value={seller?.gstin || 'Not Registered'}
                disabled
                style={{ backgroundColor: '#f8fafc', fontFamily: 'var(--font-mono)' }}
              />
            </div>

            <div>
              <label className="erp-label">State Jurisdiction</label>
              <input
                type="text"
                className="erp-input"
                value={`${seller?.stateCode} - ${seller?.stateName}`}
                disabled
                style={{ backgroundColor: '#f8fafc' }}
              />
            </div>

            <div>
              <label className="erp-label">Street / Premises</label>
              <input
                type="text"
                name="street"
                className="erp-input"
                value={formData.street}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">City / Town</label>
              <input
                type="text"
                name="city"
                className="erp-input"
                value={formData.city}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">Pincode</label>
              <input
                type="text"
                name="pincode"
                className="erp-input"
                value={formData.pincode}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">Business Contact Phone</label>
              <input
                type="text"
                name="phone"
                className="erp-input"
                value={formData.phone}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        {/* Bank & Settlement Details */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Landmark size={18} color="var(--primary)" />
              <span>Settlement Bank Account Details (Printed on Invoices)</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
            <div>
              <label className="erp-label">Beneficiary Account Name</label>
              <input
                type="text"
                name="accountName"
                className="erp-input"
                placeholder="e.g. NATURE TREE PAINTS PVT. LTD."
                value={formData.accountName}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">Bank Account Number</label>
              <input
                type="text"
                name="accountNumber"
                className="erp-input"
                placeholder="e.g. 50200012345678"
                value={formData.accountNumber}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">IFSC Code</label>
              <input
                type="text"
                name="ifsc"
                className="erp-input"
                placeholder="e.g. HDFC0001234"
                value={formData.ifsc}
                onChange={handleChange}
                style={{ textTransform: 'uppercase' }}
              />
            </div>

            <div>
              <label className="erp-label">Bank Name & Branch</label>
              <input
                type="text"
                name="bankName"
                className="erp-input"
                placeholder="e.g. HDFC Bank, Pune Branch"
                value={formData.bankName}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="erp-label">UPI ID / VPA</label>
              <input
                type="text"
                name="upiId"
                className="erp-input"
                placeholder="e.g. naturetreepaints@okhdfcbank"
                value={formData.upiId}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        {/* Invoice Settings */}
        <div className="erp-card">
          <div className="erp-card-header">
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Receipt size={18} color="var(--primary)" />
              <span>Tax Invoice Series & Footer Terms</span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
            <div style={{ maxWidth: '320px' }}>
              <label className="erp-label">Invoice Prefix</label>
              <input
                type="text"
                name="prefix"
                className="erp-input"
                value={formData.prefix}
                onChange={handleChange}
                style={{ textTransform: 'uppercase' }}
              />
              <span style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px', display: 'block' }}>
                Preview: {formData.prefix || 'INV'}-26-27-0001
              </span>
            </div>

            <div>
              <label className="erp-label">Terms and Conditions (Printed at Bottom of Invoices)</label>
              <textarea
                name="termsAndConditions"
                className="erp-input"
                rows={4}
                value={formData.termsAndConditions}
                onChange={handleChange}
              />
            </div>
          </div>
        </div>

        {/* Financial Year Management */}
        <div className="erp-card">
          <div className="erp-card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="erp-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={18} color="var(--primary)" />
              <span>Financial Year Boundaries & Active Period</span>
            </div>
            <button
              type="button"
              className="erp-btn erp-btn-secondary"
              style={{ fontSize: '12px', padding: '5px 10px' }}
              onClick={() => setShowAddFy(!showAddFy)}
            >
              <Plus size={14} /> Add Fiscal Year
            </button>
          </div>

          {showAddFy && (
            <div style={{ padding: '16px', backgroundColor: 'var(--navy-50)', borderRadius: '8px', marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px' }}>Create Financial Year</div>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 1fr auto', gap: '10px', alignItems: 'flex-end' }}>
                <div>
                  <label className="erp-label">Code</label>
                  <input
                    type="text"
                    className="erp-input"
                    value={newFyYear}
                    onChange={(e) => setNewFyYear(e.target.value)}
                    placeholder="27-28"
                  />
                </div>
                <div>
                  <label className="erp-label">Start Date</label>
                  <input
                    type="date"
                    className="erp-input"
                    value={newFyStart}
                    onChange={(e) => setNewFyStart(e.target.value)}
                  />
                </div>
                <div>
                  <label className="erp-label">End Date</label>
                  <input
                    type="date"
                    className="erp-input"
                    value={newFyEnd}
                    onChange={(e) => setNewFyEnd(e.target.value)}
                  />
                </div>
                <button type="button" className="erp-btn erp-btn-primary" onClick={handleAddFy}>
                  Save FY
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
            {financialYears.map((fy) => {
              const isActive = fy.year === activeFy;
              return (
                <div
                  key={fy.year}
                  style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    border: `1.5px solid ${isActive ? 'var(--primary)' : 'var(--border)'}`,
                    backgroundColor: isActive ? 'var(--primary-light)' : 'var(--card-bg)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '15px', color: 'var(--navy-900)' }}>
                      FY {fy.year}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '2px' }}>
                      {new Date(fy.startDate).toLocaleDateString()} — {new Date(fy.endDate).toLocaleDateString()}
                    </div>
                  </div>
                  {isActive ? (
                    <span className="erp-badge erp-badge-green" style={{ fontSize: '10px' }}>
                      Active Year
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="erp-btn erp-btn-secondary"
                      style={{ fontSize: '11px', padding: '3px 8px' }}
                      onClick={() => handleSetActiveFy(fy.year)}
                    >
                      Set Active
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <button
            type="submit"
            className="erp-btn erp-btn-primary"
            disabled={isSaving}
            style={{ padding: '12px 24px' }}
          >
            <Save size={16} />
            {isSaving ? 'Saving Changes...' : 'Save Business Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
