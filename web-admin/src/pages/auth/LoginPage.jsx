import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LogIn, ShieldAlert, Sparkles, CheckCircle2 } from 'lucide-react';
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
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        backgroundColor: 'var(--bg-app)'
      }}
    >
      {/* Left Brand Hero Panel (Full-Height Desktop Web) */}
      <div
        style={{
          background: 'linear-gradient(145deg, #0b0f19 0%, #0f172a 55%, #1e293b 100%)',
          color: '#ffffff',
          padding: '48px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          borderRight: '1px solid rgba(212, 175, 55, 0.25)'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '36px' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '14px',
                overflow: 'hidden',
                border: '2px solid var(--brand-gold)',
                backgroundColor: '#ffffff',
                flexShrink: 0
              }}
            >
              <img
                src={logo}
                alt="Nature Tree Paints"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div>
              <h1 style={{ fontSize: '24px', fontWeight: 800, margin: 0, letterSpacing: '0.4px' }}>
                NATURE TREE PAINTS PVT. LTD.
              </h1>
              <div style={{ fontSize: '13px', color: 'var(--brand-gold)', fontWeight: 600, marginTop: '4px' }}>
                For a Beautiful Tomorrow
              </div>
            </div>
          </div>

          <h2 style={{ fontSize: '34px', fontWeight: 800, lineHeight: 1.2, margin: '0 0 16px 0' }}>
            PaintERP Billing, Accounting &amp; GST Command Center
          </h2>
          <p style={{ fontSize: '15px', color: '#cbd5e1', lineHeight: 1.6, maxWidth: '520px', marginBottom: '32px' }}>
            Centralized Company Admin workspace for GST invoicing, Partner Orders (NTP), Distributor receivables &amp; aging, party ledgers, and GSTR-1/3B compliance.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: '480px' }}>
            {[
              'Real-time Partner Orders (NTP) & Synced Dealers/Distributors',
              'Distributor Accounts, Credit Limits, Aging & Payment Dues',
              'Complete GST Compliance (GSTR-1, GSTR-3B, E-Way Bill & Audit Logs)',
              'Double-Entry Accounting, Vouchers, Ledgers & Financial Statements'
            ].map((item) => (
              <div key={item} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '14px', color: '#e2e8f0' }}>
                <CheckCircle2 size={18} color="#d4af37" style={{ flexShrink: 0 }} />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontSize: '12px', color: '#94a3b8', paddingTop: '24px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          PaintERP Multi-Seller Distribution &amp; GST Billing System · Company Admin Portal
        </div>
      </div>

      {/* Right Full-Height Login Panel */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '40px 32px',
          backgroundColor: '#ffffff'
        }}
      >
        <div style={{ width: '100%', maxWidth: '460px' }}>
          <h2 style={{ fontSize: '26px', fontWeight: 800, color: 'var(--navy-900)', margin: '0 0 6px 0' }}>
            Admin Sign In
          </h2>
          <p style={{ fontSize: '14px', color: 'var(--navy-500)', margin: '0 0 24px 0' }}>
            Sign in to access Nature Tree Paints Company Administration
          </p>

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

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div>
              <label className="erp-label">Company Admin / Staff Email or Mobile</label>
              <input
                type="text"
                className="erp-input"
                placeholder="e.g. admin@painterp.com or mobile"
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
                padding: '13px',
                fontSize: '15px',
                fontWeight: 700,
                letterSpacing: '0.2px'
              }}
            >
              <LogIn size={17} />
              {isSubmitting ? 'Authenticating...' : 'Sign In as Company Admin'}
            </button>
          </form>

          {/* Authorized Company Admin Account */}
          <div style={{ marginTop: '28px', paddingTop: '20px', borderTop: '1px solid var(--border-color)' }}>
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

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <button
                type="button"
                onClick={() => handleQuickFill('admin@painterp.com', 'admin123')}
                className="erp-btn erp-btn-secondary"
                style={{ justifyContent: 'space-between', fontSize: '12.5px', padding: '11px 14px', textAlign: 'left' }}
              >
                <span><strong>NATURE TREE PAINTS PVT. LTD.</strong> (Click to Auto-Fill)</span>
                <span className="erp-badge erp-badge-purple">SUPER_ADMIN</span>
              </button>
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: '#F8FAFC',
                  border: '1px solid var(--border-color)',
                  fontSize: '12.5px',
                  color: 'var(--navy-700)',
                  lineHeight: 1.65
                }}
              >
                <div><strong>Portal URL:</strong> http://localhost:5173/login</div>
                <div><strong>Email:</strong> admin@painterp.com</div>
                <div><strong>Password:</strong> admin123</div>
                <div><strong>Role:</strong> SUPER_ADMIN / MANUFACTURER</div>
                <div><strong>Seller Org:</strong> NATURE TREE PAINTS PVT. LTD.</div>
                <div><strong>Status:</strong> ACTIVE</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
