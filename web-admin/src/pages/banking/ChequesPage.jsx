import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import {
  FileText,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  XCircle,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight
} from 'lucide-react';

export default function ChequesPage() {
  const [searchParams] = useSearchParams();
  const initialBankId = searchParams.get('bankAccountId') || '';

  const [cheques, setCheques] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [parties, setParties] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [directionFilter, setDirectionFilter] = useState('');
  const [bankFilter, setBankFilter] = useState(initialBankId);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    chequeNumber: '',
    bankAccountId: initialBankId,
    partyId: '',
    partyName: '',
    chequeDate: new Date().toISOString().slice(0, 10),
    amount: '',
    direction: 'RECEIVED',
    remarks: ''
  });

  const fetchCheques = async () => {
    setIsLoading(true);
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (directionFilter) params.direction = directionFilter;
      if (bankFilter) params.bankAccountId = bankFilter;

      const res = await api.get('/banking/cheques', { params });
      if (res.success && Array.isArray(res.data)) {
        setCheques(res.data);
      }
    } catch (err) {
      console.error('Failed to load cheques:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchDependencies = async () => {
    try {
      const [banksRes, partiesRes] = await Promise.all([
        api.get('/banking/accounts'),
        api.get('/parties')
      ]);

      if (banksRes.success && Array.isArray(banksRes.data)) {
        setBankAccounts(banksRes.data);
        if (!formData.bankAccountId && banksRes.data.length > 0) {
          setFormData((prev) => ({ ...prev, bankAccountId: banksRes.data[0]._id }));
        }
      }
      if (partiesRes.success && Array.isArray(partiesRes.data)) {
        setParties(partiesRes.data);
      }
    } catch (err) {
      console.error('Failed to load dependencies:', err);
    }
  };

  useEffect(() => {
    fetchDependencies();
  }, []);

  useEffect(() => {
    fetchCheques();
  }, [statusFilter, directionFilter, bankFilter]);

  const handleCreateCheque = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setMessage('');
    setError('');

    try {
      const res = await api.post('/banking/cheques', formData);
      if (res.success) {
        setMessage(`Cheque #${res.data?.chequeNumber} recorded successfully!`);
        setIsModalOpen(false);
        setFormData({
          chequeNumber: '',
          bankAccountId: bankAccounts[0]?._id || '',
          partyId: '',
          partyName: '',
          chequeDate: new Date().toISOString().slice(0, 10),
          amount: '',
          direction: 'RECEIVED',
          remarks: ''
        });
        fetchCheques();
      } else {
        setError(res.message || 'Failed to record cheque');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Network error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (chequeId, status) => {
    let bounceReason = '';
    if (status === 'BOUNCED') {
      const input = prompt('Enter bounce reason:', 'Insufficient Funds');
      if (input === null) return;
      bounceReason = input || 'Insufficient Funds';
    }

    try {
      const res = await api.patch(`/banking/cheques/${chequeId}/status`, {
        status,
        clearingDate: new Date(),
        bounceReason
      });
      if (res.success) {
        setMessage(`Cheque updated to ${status}`);
        fetchCheques();
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Status update error');
    }
  };

  const filteredCheques = cheques.filter(
    (c) =>
      c.chequeNumber?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.partyName?.toLowerCase().includes(searchTerm.toLowerCase())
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
            Cheque Register & Clearance
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Inward & outward post-dated cheques, clearance lifecycle, bouncing and real-time passbook tracking
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <Plus size={16} /> Record New Cheque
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

      {/* Filter Toolbar */}
      <div className="erp-card" style={{ padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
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
              placeholder="Search cheque # or party..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="erp-input"
              style={{ paddingLeft: '36px', width: '100%' }}
            />
          </div>

          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value)}
            className="erp-input"
            style={{ width: '160px' }}
          >
            <option value="">All Flows</option>
            <option value="RECEIVED">Inward (Received)</option>
            <option value="ISSUED">Outward (Issued)</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="erp-input"
            style={{ width: '160px' }}
          >
            <option value="">All Statuses</option>
            <option value="PENDING">Pending Clearance</option>
            <option value="CLEARED">Cleared</option>
            <option value="BOUNCED">Bounced</option>
            <option value="CANCELLED">Cancelled</option>
          </select>

          <select
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="erp-input"
            style={{ width: '200px' }}
          >
            <option value="">All Bank Accounts</option>
            {bankAccounts.map((b) => (
              <option key={b._id} value={b._id}>
                {b.accountName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Table */}
      <div className="erp-card" style={{ padding: '20px' }}>
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            Loading cheques...
          </div>
        ) : filteredCheques.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
            <FileText size={36} style={{ margin: '0 auto 12px', opacity: 0.4 }} />
            <p>No cheques match the current filter criteria.</p>
          </div>
        ) : (
          <div className="erp-table-container">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Cheque #</th>
                  <th>Date</th>
                  <th>Flow</th>
                  <th>Party Name</th>
                  <th>Bank Account</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCheques.map((c) => {
                  const isReceived = c.direction === 'RECEIVED';
                  const isPending = c.status === 'PENDING';

                  let statusBadgeClass = 'erp-badge-amber';
                  if (c.status === 'CLEARED') statusBadgeClass = 'erp-badge-green';
                  if (c.status === 'BOUNCED') statusBadgeClass = 'erp-badge-red';

                  return (
                    <tr key={c._id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{c.chequeNumber}</td>
                      <td>{new Date(c.chequeDate).toLocaleDateString('en-IN')}</td>
                      <td>
                        {isReceived ? (
                          <span
                            className="erp-badge erp-badge-green"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <ArrowDownLeft size={12} /> INWARD
                          </span>
                        ) : (
                          <span
                            className="erp-badge erp-badge-blue"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                          >
                            <ArrowUpRight size={12} /> OUTWARD
                          </span>
                        )}
                      </td>
                      <td style={{ fontWeight: 500 }}>{c.partyName || c.partyId?.name}</td>
                      <td>{c.bankAccountId?.accountName || 'Bank'}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--navy-900)' }}>
                        ₹{c.amount?.toFixed(2)}
                      </td>
                      <td>
                        <span className={`erp-badge ${statusBadgeClass}`}>
                          {c.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        {isPending && (
                          <div style={{ display: 'inline-flex', gap: '6px' }}>
                            <button
                              onClick={() => handleUpdateStatus(c._id, 'CLEARED')}
                              className="erp-btn-primary"
                              style={{ padding: '3px 8px', fontSize: '11px' }}
                            >
                              Clear
                            </button>
                            <button
                              onClick={() => handleUpdateStatus(c._id, 'BOUNCED')}
                              className="erp-btn-secondary"
                              style={{ padding: '3px 8px', fontSize: '11px', color: '#dc2626' }}
                            >
                              Bounce
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Record Cheque */}
      {isModalOpen && (
        <div className="erp-modal-overlay">
          <div className="erp-modal" style={{ maxWidth: '550px' }}>
            <div className="erp-modal-header">
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>Record Cheque Transaction</h3>
              <button onClick={() => setIsModalOpen(false)} className="erp-modal-close">
                &times;
              </button>
            </div>
            <form onSubmit={handleCreateCheque} className="erp-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Direction (Flow) *</label>
                  <select
                    value={formData.direction}
                    onChange={(e) => setFormData({ ...formData, direction: e.target.value })}
                    className="erp-input"
                  >
                    <option value="RECEIVED">Received (from Customer)</option>
                    <option value="ISSUED">Issued (to Supplier)</option>
                  </select>
                </div>
                <div>
                  <label className="erp-label">Cheque Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="6-digit Cheque #"
                    value={formData.chequeNumber}
                    onChange={(e) => setFormData({ ...formData, chequeNumber: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label className="erp-label">Bank Account *</label>
                <select
                  required
                  value={formData.bankAccountId}
                  onChange={(e) => setFormData({ ...formData, bankAccountId: e.target.value })}
                  className="erp-input"
                >
                  {bankAccounts.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.accountName} ({b.bankName} - A/C •••• {b.accountNumber?.slice(-4)})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px', marginBottom: '12px' }}>
                <div>
                  <label className="erp-label">Party (Customer / Supplier)</label>
                  <select
                    value={formData.partyId}
                    onChange={(e) => {
                      const p = parties.find((part) => part._id === e.target.value);
                      setFormData({
                        ...formData,
                        partyId: e.target.value,
                        partyName: p ? p.name : formData.partyName
                      });
                    }}
                    className="erp-input"
                  >
                    <option value="">-- Select Party or Type Name --</option>
                    {parties.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.partyType})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="erp-label">Party Name (if non-party)</label>
                  <input
                    type="text"
                    placeholder="Party Name"
                    value={formData.partyName}
                    onChange={(e) => setFormData({ ...formData, partyName: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label className="erp-label">Cheque Date *</label>
                  <input
                    type="date"
                    required
                    value={formData.chequeDate}
                    onChange={(e) => setFormData({ ...formData, chequeDate: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="erp-label">Cheque Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="50000.00"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </div>

              <div style={{ marginBottom: '18px' }}>
                <label className="erp-label">Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. Against Invoice #INV-1002"
                  value={formData.remarks}
                  onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                  className="erp-input"
                />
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
                  {isSubmitting ? 'Saving...' : 'Record Cheque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}