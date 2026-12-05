import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LogIn, Building, ShieldAlert, Sparkles, CheckCircle2 } from 'lucide-react';
import logo from '../../assets/logo.jpg';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    const result = await login(email, password);
    setIsSubmitting(false);

    if (result.success) {
      navigate('/dashboard');
    } else {
      setError(result.message || 'Invalid email or password');
    }
  };

  const handleQuickFill = (demoEmail, demoPassword) => {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        {/* Nature Tree Official Logo Emblem */}
        <div className="auth-logo-badge">
          <img src={logo} alt="Nature Tree Paints" />
        </div>

        <h1 className="auth-title">NATURE TREE PAINTS PVT. LTD.</h1>
        <div className="auth-tagline">For a Beautiful Tomorrow</div>
        <p className="auth-subtitle">Nature Tree Paints · GST & Multi-Seller Distribution Portal</p>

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
          <div>
            <label className="erp-label">Company Admin / Staff Email or Mobile</label>
            <input
              type="text"
              className="erp-input"
              placeholder="e.g. admin@naturetreepaints.com or mobile"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="erp-label">Password</label>
            <input
              type="password"
              className="erp-input"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button
            type="submit"
            className="erp-btn erp-btn-primary"
            disabled={isSubmitting}
            style={{
              width: '100%',
              marginTop: '6px',
              padding: '12px',
              fontSize: '14.5px',
              fontWeight: 700,
              letterSpacing: '0.2px'
            }}
          >
            <LogIn size={17} />
            {isSubmitting ? 'Authenticating...' : 'Sign In as Company Admin'}
          </button>
        </form>

        {/* Verified Company Admin Demo Account */}
        <div style={{ marginTop: '28px', paddingTop: '18px', borderTop: '1px solid var(--border-color)' }}>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--navy-500)',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              marginBottom: '10px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <Sparkles size={13} color="var(--brand-gold-dark)" />
            Authorized Company Admin Account
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              type="button"
              onClick={() => handleQuickFill('admin@alphapaints.com', 'SecurePassword123')}
              className="erp-btn erp-btn-secondary"
              style={{ justifyContent: 'space-between', fontSize: '12px', padding: '10px 14px' }}
            >
              <span><strong>NATURE TREE PAINTS PVT. LTD.</strong> (Manufacturer / Company Admin)</span>
              <span className="erp-badge erp-badge-purple">Company Admin</span>
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: '22px',
            padding: '12px 14px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: '#F8FAFC',
            border: '1px solid var(--border-color)',
            fontSize: '12px',
            color: 'var(--navy-600)',
            lineHeight: 1.5,
            textAlign: 'center'
          }}
        >
          <strong style={{ color: 'var(--navy-800)', display: 'block', marginBottom: '4px' }}>
            📱 Mobile App Notice for Distributors & Dealers:
          </strong>
          Distributors and Dealers register, manage inventory, and conduct GST billing exclusively through the{' '}
          <strong>PaintERP Mobile App</strong>. This Web Admin portal is restricted exclusively to Nature Tree Paints Company Administrators and Staff.
        </div>
      </div>
    </div>
  );
}
