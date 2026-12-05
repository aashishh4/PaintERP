import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Building2, ShieldAlert, CheckCircle, ArrowLeft } from 'lucide-react';

export default function RegisterSellerPage() {
  const [formData, setFormData] = useState({
    businessName: '',
    tradeName: '',
    sellerType: 'DEALER',
    gstin: '',
    stateCode: '27',
    city: '',
    street: '',
    pincode: '',
    adminName: '',
    adminEmail: '',
    adminPhone: '',
    password: ''
  });

  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { registerSeller } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    const payload = {
      businessName: formData.businessName,
      tradeName: formData.tradeName || formData.businessName,
      sellerType: formData.sellerType,
      gstin: formData.gstin ? formData.gstin.trim() : undefined,
      stateCode: formData.stateCode,
      address: {
        street: formData.street,
        city: formData.city,
        pincode: formData.pincode
      },
      adminName: formData.adminName,
      adminEmail: formData.adminEmail,
      adminPhone: formData.adminPhone,
      password: formData.password
    };

    const result = await registerSeller(payload);
    setIsSubmitting(false);

    if (result.success) {
      navigate('/dashboard');
    } else {
      setError(result.message || 'Onboarding failed');
    }
  };

  return (
    <div className="auth-wrapper" style={{ padding: '40px 20px' }}>
      <div className="auth-card" style={{ maxWidth: '640px' }}>
        <Link
          to="/login"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '13px',
            marginBottom: '16px',
            color: 'var(--navy-600)'
          }}
        >
          <ArrowLeft size={14} /> Back to Sign In
        </Link>

        <div className="auth-logo-row">
          <div className="erp-logo-icon">P</div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--navy-900)' }}>PaintERP</div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>Business Seller Onboarding</div>
          </div>
        </div>

        <h1 className="auth-title" style={{ fontSize: '22px' }}>Register Your Business</h1>
        <p className="auth-subtitle">Set up an independent seller workspace with full GST compliance</p>

        {error && (
          <div
            style={{
              padding: '12px 14px',
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger)',
              borderRadius: 'var(--radius-md)',
              fontSize: '13px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginBottom: '20px'
            }}
          >
            <ShieldAlert size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label className="erp-label">Seller Type *</label>
              <select
                name="sellerType"
                className="erp-select"
                value={formData.sellerType}
                onChange={handleChange}
                required
              >
                <option value="DEALER">Authorized Dealer / Paint Store</option>
                <option value="DISTRIBUTOR">Regional Distributor</option>
                <option value="MANUFACTURER">Paint Manufacturing Company</option>
              </select>
            </div>

            <div>
              <label className="erp-label">State Code *</label>
              <select
                name="stateCode"
                className="erp-select"
                value={formData.stateCode}
                onChange={handleChange}
                required
              >
                <option value="27">27 - Maharashtra</option>
                <option value="24">24 - Gujarat</option>
                <option value="07">07 - Delhi</option>
                <option value="09">09 - Uttar Pradesh</option>
                <option value="29">29 - Karnataka</option>
                <option value="33">33 - Tamil Nadu</option>
                <option value="19">19 - West Bengal</option>
                <option value="08">08 - Rajasthan</option>
                <option value="36">36 - Telangana</option>
                <option value="32">32 - Kerala</option>
                <option value="03">03 - Punjab</option>
                <option value="10">10 - Bihar</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label className="erp-label">Legal Business Name *</label>
              <input
                type="text"
                name="businessName"
                className="erp-input"
                placeholder="e.g. Royal Paints & Hardware"
                value={formData.businessName}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="erp-label">Trade / Shop Name</label>
              <input
                type="text"
                name="tradeName"
                className="erp-input"
                placeholder="e.g. Royal Paints"
                value={formData.tradeName}
                onChange={handleChange}
              />
            </div>
          </div>

          <div>
            <label className="erp-label">GSTIN (Optional if unregistered)</label>
            <input
              type="text"
              name="gstin"
              className="erp-input"
              placeholder="e.g. 27ABCDE1234F1Z5"
              value={formData.gstin}
              onChange={handleChange}
              maxLength={15}
            />
            <span style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px', display: 'block' }}>
              If provided, GST state code will be automatically validated.
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '14px' }}>
            <div>
              <label className="erp-label">City</label>
              <input
                type="text"
                name="city"
                className="erp-input"
                placeholder="e.g. Mumbai"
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
                placeholder="400001"
                value={formData.pincode}
                onChange={handleChange}
              />
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-color)', margin: '8px 0' }} />
          <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Primary Administrator Account
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label className="erp-label">Owner / Manager Name *</label>
              <input
                type="text"
                name="adminName"
                className="erp-input"
                placeholder="e.g. Amit Patel"
                value={formData.adminName}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="erp-label">Contact Phone</label>
              <input
                type="text"
                name="adminPhone"
                className="erp-input"
                placeholder="9876543210"
                value={formData.adminPhone}
                onChange={handleChange}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label className="erp-label">Login Email *</label>
              <input
                type="email"
                name="adminEmail"
                className="erp-input"
                placeholder="amit@royalpaints.com"
                value={formData.adminEmail}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="erp-label">Password *</label>
              <input
                type="password"
                name="password"
                className="erp-input"
                placeholder="••••••••••••"
                value={formData.password}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className="erp-btn erp-btn-primary"
            disabled={isSubmitting}
            style={{ padding: '12px', marginTop: '10px' }}
          >
            {isSubmitting ? 'Registering Workspace...' : 'Complete Onboarding & Enter ERP'}
          </button>
        </form>
      </div>
    </div>
  );
}
