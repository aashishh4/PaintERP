import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  CreditCard,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Building2,
  ExternalLink,
  Layers,
  ArrowRight
} from 'lucide-react';
import { Link } from 'react-router-dom';

export default function BankAccountsPage() {
  const [accounts, setAccounts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    accountName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    branchName: '',
    accountType: 'CURRENT',
    openingBalance: 0,
    openingBalanceType: 'DR',
    upiId: ''
  });

  const fetchAccounts = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/banking/accounts');
      if (res.success && Array.isArray(res.data)) {
        setAccounts(res.data);
      }
    } catch (err) {
      console.error('Failed to load bank accounts:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/banking/accounts', formData);
      if (res.success) {
        setMessage(`Bank Account ${res.data?.accountName} linked and ledger created!`);
        setIsModalOpen(false);
        setFormData({
          accountName: '',
          bankName: '',
          accountNumber: '',
          ifscCode: '',
          branchName: '',
          accountType: 'CURRENT',
          openingBalance: 0,
          openingBalanceType: 'DR',
          upiId: ''
        });
        fetchAccounts();
      } else {
        setError(res.message || 'Failed to create bank account');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredAccounts = accounts.filter(
    (a) =>
      a.accountName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.bankName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      a.accountNumber?.includes(searchTerm)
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
            Bank Accounts & Cash
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Corporate bank accounts, overdraft facilities, UPI handles and auto-linked chart of accounts ledgers
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <Link
            to="/bank-reconciliation"
            className="erp-btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '6px', textDecoration: 'none' }}
          >
            <Layers size={15} /> BRS Statement
          </Link>
          <button
            onClick={() => setIsModalOpen(true)}
            className="erp-btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <Plus size={16} /> Link New Bank Account
          </button>
        </div>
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

      {/* Main Grid: Bank Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px',
          marginBottom: '24px'
        }}
      >
        {isLoading ? (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading bank accounts...
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <CreditCard size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No corporate bank accounts linked yet. Click "Link New Bank Account" to add one.</p>
          </div>
        ) : (
          filteredAccounts.map((acc) => (
            <div
              key={acc._id}
              className="erp-card"
              style={{
                padding: '20px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                borderTop: '4px solid var(--primary)'
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '8px' }}>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)' }}>
                      {acc.accountName}
                    </h3>
                    <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>{acc.bankName}</div>
                  </div>
                  <span className="erp-badge erp-badge-blue">{acc.accountType}</span>
                </div>

                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    padding: '10px 14px',
                    borderRadius: '6px',
                    margin: '12px 0',
                    fontSize: '12px',
                    color: 'var(--navy-700)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px'
                  }}
                >
                  <div>A/C: <strong>•••• •••• {acc.accountNumber?.slice(-4)}</strong></div>
                  <div>IFSC: <strong>{acc.ifscCode}</strong></div>
                  {acc.upiId && <div>UPI: <strong>{acc.upiId}</strong></div>}
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>CURRENT BOOK BALANCE</span>
                  <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--navy-900)' }}>
                    ₹{(acc.ledgerId?.currentBalance ?? acc.currentBalance ?? 0).toLocaleString('en-IN', {
                      minimumFractionDigits: 2
                    })}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '8px' }}>
                  <Link
                    to={`/bank-reconciliation?accountId=${acc._id}`}
                    className="erp-btn-secondary"
                    style={{
                      flex: 1,
                      textAlign: 'center',
                      fontSize: '12px',
                      textDecoration: 'none',
                      padding: '6px 10px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px'
                    }}
                  >
                    Reconcile (BRS) <ArrowRight size={13} />
                  </Link>
                  <Link
                    to={`/cheques?bankAccountId=${acc._id}`}
                    className="erp-btn-secondary"
                    style={{
                      textAlign: 'center',
                      fontSize: '12px',
                      textDecoration: 'none',
                      padding: '6px 10px'
                    }}
                  >
                    Cheques
                  </Link>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Modal: Link Bank Account */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '550px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Link Corporate Bank Account</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateAccount} className="erp-modal-body">
              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Account Nickname *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. HDFC Main Operating Account"
                  value={formData.accountName}
                  onChange={(e) => setFormData({ ...formData, accountName: e.target.value })}
                  className="erp-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Bank Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. HDFC Bank"
                    value={formData.bankName}
                    onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Account Type *</label>
                  <select
                    value={formData.accountType}
                    onChange={(e) => setFormData({ ...formData, accountType: e.target.value })}
                    className="erp-input"
                  >
                    <option value="CURRENT">Current Account</option>
                    <option value="SAVINGS">Savings Account</option>
                    <option value="OD">Overdraft (OD)</option>
                    <option value="CC">Cash Credit (CC)</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Account Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="Full Account Number"
                    value={formData.accountNumber}
                    onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">IFSC Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="HDFC0001234"
                    value={formData.ifscCode}
                    onChange={(e) => setFormData({ ...formData, ifscCode: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Branch Name</label>
                  <input
                    type="text"
                    placeholder="Nariman Point Branch"
                    value={formData.branchName}
                    onChange={(e) => setFormData({ ...formData, branchName: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">UPI ID (Optional)</label>
                  <input
                    type="text"
                    placeholder="business@hdfcbank"
                    value={formData.upiId}
                    onChange={(e) => setFormData({ ...formData, upiId: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '20px' }}>
                <div>
                  <label className="erp-label">Opening Balance (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.openingBalance}
                    onChange={(e) => setFormData({ ...formData, openingBalance: Number(e.target.value) })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Dr / Cr</label>
                  <select
                    value={formData.openingBalanceType}
                    onChange={(e) => setFormData({ ...formData, openingBalanceType: e.target.value })}
                    className="erp-input"
                  >
                    <option value="DR">DR (Positive Balance)</option>
                    <option value="CR">CR (Overdraft / Loan)</option>
                  </select>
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
                  {isSubmitting ? 'Linking...' : 'Link Bank Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}