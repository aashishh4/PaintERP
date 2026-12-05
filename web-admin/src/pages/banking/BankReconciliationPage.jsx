import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import {
  Layers,
  Search,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Plus,
  Minus,
  CheckCheck
} from 'lucide-react';

export default function BankReconciliationPage() {
  const [searchParams] = useSearchParams();
  const initialAccountId = searchParams.get('accountId') || '';

  const [accounts, setAccounts] = useState([]);
  const [selectedAccountId, setSelectedAccountId] = useState(initialAccountId);
  const [brsData, setBrsData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [reconcilingId, setReconcilingId] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchAccounts = async () => {
    try {
      const res = await api.get('/banking/accounts');
      if (res.success && Array.isArray(res.data)) {
        setAccounts(res.data);
        if (!selectedAccountId && res.data.length > 0) {
          setSelectedAccountId(res.data[0]._id);
        }
      }
    } catch (err) {
      console.error('Failed to load bank accounts:', err);
    }
  };

  const fetchBrs = async (accId) => {
    if (!accId) return;
    setIsLoading(true);
    try {
      const res = await api.get(`/banking/reconciliation/${accId}`);
      if (res.success) {
        setBrsData(res.data);
      }
    } catch (err) {
      console.error('Failed to load BRS:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  useEffect(() => {
    if (selectedAccountId) {
      fetchBrs(selectedAccountId);
    }
  }, [selectedAccountId]);

  const handleClearCheque = async (chequeId) => {
    setReconcilingId(chequeId);
    setMessage('');
    setError('');

    try {
      const res = await api.patch(`/banking/cheques/${chequeId}/status`, {
        status: 'CLEARED',
        clearingDate: new Date()
      });
      if (res.success) {
        setMessage('Cheque successfully cleared and bank balance reconciled!');
        fetchBrs(selectedAccountId);
      } else {
        setError(res.message || 'Failed to reconcile cheque');
      }
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Reconciliation error');
    } finally {
      setReconcilingId(null);
    }
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)' }}>
            Bank Reconciliation Statement (BRS)
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-600)', marginTop: '4px' }}>
            Reconcile company book ledger balance with actual bank passbook statement
          </p>
        </div>

        {/* Bank selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-700)' }}>
            Reconcile Account:
          </label>
          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="erp-input"
            style={{ width: '260px' }}
          >
            {accounts.map((a) => (
              <option key={a._id} value={a._id}>
                {a.accountName} ({a.bankName})
              </option>
            ))}
          </select>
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

      {/* KPI Cards: Book Balance -> Additions -> Deductions -> Passbook Balance */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
          marginBottom: '24px'
        }}
      >
        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: 'var(--navy-500)', fontWeight: 600 }}>
            ERP BOOK BALANCE
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
            ₹{brsData?.bookBalance?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Current balance in General Ledger
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: '#059669', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Plus size={14} /> ADD: UNPRESENTED CHEQUES
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#059669', marginTop: '4px' }}>
            +₹{brsData?.additions?.total?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            {brsData?.additions?.items?.length || 0} cheques issued but pending clearance
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px' }}>
          <div style={{ fontSize: '12px', color: '#dc2626', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
            <Minus size={14} /> LESS: UNCLEARED DEPOSITS
          </div>
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#dc2626', marginTop: '4px' }}>
            -₹{brsData?.deductions?.total?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            {brsData?.deductions?.items?.length || 0} cheques deposited but pending bank credit
          </div>
        </div>

        <div className="erp-card" style={{ padding: '16px', border: '2px solid var(--primary)' }}>
          <div style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 700 }}>
            ESTIMATED PASSBOOK BALANCE
          </div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--navy-900)', marginTop: '4px' }}>
            ₹{brsData?.estimatedPassbookBalance?.toLocaleString('en-IN', { minimumFractionDigits: 2 }) || '0.00'}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Matches Bank Passbook as of today
          </div>
        </div>
      </div>

      {/* Unreconciled Cheques Lists */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        {/* Left: Issued but not cleared */}
        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--navy-900)' }}>
              Cheques Issued (Pending Presentation)
            </h3>
            <span className="erp-badge erp-badge-amber">
              {brsData?.additions?.items?.length || 0} Pending
            </span>
          </div>

          {brsData?.additions?.items?.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
              <CheckCheck size={32} style={{ color: '#059669', margin: '0 auto 8px' }} />
              <p>All issued cheques have been presented and cleared!</p>
            </div>
          ) : (
            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Cheque #</th>
                    <th>Date</th>
                    <th>Payee (Supplier)</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {brsData?.additions?.items?.map((c) => (
                    <tr key={c._id}>
                      <td style={{ fontWeight: 600 }}>{c.chequeNumber}</td>
                      <td>{new Date(c.chequeDate).toLocaleDateString('en-IN')}</td>
                      <td>{c.partyName || c.partyId?.name}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>₹{c.amount?.toFixed(2)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          onClick={() => handleClearCheque(c._id)}
                          disabled={reconcilingId === c._id}
                          className="erp-btn-primary"
                          style={{ padding: '4px 8px', fontSize: '11px' }}
                        >
                          {reconcilingId === c._id ? 'Clearing...' : 'Clear'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Received/Deposited but not credited */}
        <div className="erp-card" style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--navy-900)' }}>
              Cheques Deposited (Pending Clearance)
            </h3>
            <span className="erp-badge erp-badge-purple">
              {brsData?.deductions?.items?.length || 0} Pending
            </span>
          </div>

          {brsData?.deductions?.items?.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
              <CheckCheck size={32} style={{ color: '#059669', margin: '0 auto 8px' }} />
              <p>All deposited cheques have been credited to bank!</p>
            </div>
          ) : (
            <div className="erp-table-container">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Cheque #</th>
                    <th>Date</th>
                    <th>Drawer (Customer)</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {brsData?.deductions?.items?.map((c) => (
                    <tr key={c._id}>
                      <td style={{ fontWeight: 600 }}>{c.chequeNumber}</td>
                      <td>{new Date(c.chequeDate).toLocaleDateString('en-IN')}</td>
                      <td>{c.partyName || c.partyId?.name}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600 }}>₹{c.amount?.toFixed(2)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          onClick={() => handleClearCheque(c._id)}
                          disabled={reconcilingId === c._id}
                          className="erp-btn-primary"
                          style={{ padding: '4px 8px', fontSize: '11px' }}
                        >
                          {reconcilingId === c._id ? 'Clearing...' : 'Clear'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}