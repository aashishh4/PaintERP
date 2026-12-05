import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  FileText,
  Plus,
  Search,
  Filter,
  CheckCircle,
  AlertCircle,
  Clock,
  ArrowRight,
  Trash2,
  Calendar,
  RefreshCw,
  Loader2
} from 'lucide-react';

export default function VouchersPage() {
  const [vouchers, setVouchers] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [selectedType, setSelectedType] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // New Voucher Modal
  const [showModal, setShowModal] = useState(false);
  const [voucherType, setVoucherType] = useState('JOURNAL');
  const [voucherDate, setVoucherDate] = useState(new Date().toISOString().split('T')[0]);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [narration, setNarration] = useState('');
  const [entries, setEntries] = useState([
    { ledgerId: '', entryType: 'DR', amount: '' },
    { ledgerId: '', entryType: 'CR', amount: '' }
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchVouchers();
    fetchLedgers();
  }, [selectedType]);

  const fetchVouchers = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const params = {};
      if (selectedType !== 'ALL') params.voucherType = selectedType;

      const res = await axios.get('/api/v1/accounting/vouchers', {
        params,
        headers: { Authorization: `Bearer ${token}` }
      });
      setVouchers(res.data.data?.vouchers || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load vouchers');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLedgers = async () => {
    try {
      const token = localStorage.getItem('erp_token');
      const res = await axios.get('/api/v1/accounting/ledgers', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setLedgers(res.data.data || []);
    } catch (err) {
      console.error('Failed to load ledgers:', err);
    }
  };

  const handleAddEntryRow = () => {
    setEntries([...entries, { ledgerId: '', entryType: 'DR', amount: '' }]);
  };

  const handleRemoveEntryRow = (index) => {
    if (entries.length <= 2) return;
    setEntries(entries.filter((_, i) => i !== index));
  };

  const handleEntryChange = (index, field, value) => {
    const updated = [...entries];
    updated[index][field] = value;
    setEntries(updated);
  };

  // Calculate live totals
  const totalDebit = entries
    .filter((e) => e.entryType === 'DR')
    .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  const totalCredit = entries
    .filter((e) => e.entryType === 'CR')
    .reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.05 && totalDebit > 0;

  const handleCreateVoucher = async (e) => {
    e.preventDefault();
    if (!isBalanced) {
      setError('Debit and Credit entries must be completely equal before posting');
      return;
    }

    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = localStorage.getItem('erp_token');
      const payload = {
        voucherType,
        voucherDate,
        referenceNumber,
        narration,
        entries: entries.map((en) => ({
          ledgerId: en.ledgerId,
          entryType: en.entryType,
          amount: parseFloat(en.amount)
        }))
      };

      await axios.post('/api/v1/accounting/vouchers', payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setSuccess(`Voucher posted successfully`);
      setShowModal(false);
      fetchVouchers();
      // Reset form
      setEntries([
        { ledgerId: '', entryType: 'DR', amount: '' },
        { ledgerId: '', entryType: 'CR', amount: '' }
      ]);
      setNarration('');
      setReferenceNumber('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to post voucher');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredVouchers = vouchers.filter((v) => {
    const q = searchQuery.toLowerCase();
    return (
      v.voucherNumber?.toLowerCase().includes(q) ||
      v.referenceNumber?.toLowerCase().includes(q) ||
      v.narration?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Double-Entry Accounting Vouchers</h1>
          <p className="erp-page-subtitle">
            Post and audit balanced financial transactions (Journal, Contra, Payment, Receipt, Sales, Purchases)
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn erp-btn-secondary" onClick={fetchVouchers}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="erp-btn erp-btn-primary" onClick={() => setShowModal(true)}>
            <Plus size={16} /> New Voucher (Tally Hotkeys)
          </button>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--red-50)', color: 'var(--red-700)', borderRadius: '8px', marginBottom: '16px' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '12px 16px', backgroundColor: 'var(--green-50)', color: 'var(--green-700)', borderRadius: '8px', marginBottom: '16px' }}>
          {success}
        </div>
      )}

      {/* Type Filter Buttons (Tally-Style) */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {[
          { label: 'All Vouchers', value: 'ALL' },
          { label: 'F4 · Contra', value: 'CONTRA' },
          { label: 'F5 · Payment', value: 'PAYMENT' },
          { label: 'F6 · Receipt', value: 'RECEIPT' },
          { label: 'F7 · Journal', value: 'JOURNAL' },
          { label: 'F8 · Sales', value: 'SALES' },
          { label: 'F9 · Purchase', value: 'PURCHASE' },
          { label: 'Credit Note', value: 'CREDIT_NOTE' },
          { label: 'Debit Note', value: 'DEBIT_NOTE' }
        ].map((btn) => (
          <button
            key={btn.value}
            className={`erp-btn ${selectedType === btn.value ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
            style={{ fontSize: '12px', padding: '6px 14px' }}
            onClick={() => setSelectedType(btn.value)}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="erp-card" style={{ padding: '12px 16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Search size={18} style={{ color: 'var(--navy-400)' }} />
          <input
            type="text"
            className="erp-input"
            placeholder="Search vouchers by number, reference, narration..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ border: 'none', padding: '6px', width: '100%' }}
          />
        </div>
      </div>

      {/* Vouchers Table */}
      <div className="erp-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
            Loading vouchers...
          </div>
        ) : filteredVouchers.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <FileText size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No vouchers recorded</div>
            <div style={{ fontSize: '13px', marginTop: '4px' }}>Click "New Voucher" to record double-entry transactions</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Voucher No</th>
                <th>Type</th>
                <th>Date</th>
                <th>Reference</th>
                <th>Narration</th>
                <th style={{ textAlign: 'right' }}>Total Debit (Dr)</th>
                <th style={{ textAlign: 'right' }}>Total Credit (Cr)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredVouchers.map((v) => (
                <tr key={v._id}>
                  <td>
                    <span style={{ fontWeight: 800, fontFamily: 'monospace', color: 'var(--navy-900)' }}>
                      {v.voucherNumber}
                    </span>
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-blue">{v.voucherType}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-900)' }}>
                      {new Date(v.voucherDate).toLocaleDateString()}
                    </div>
                  </td>
                  <td>
                    <span style={{ fontSize: '12px', color: 'var(--navy-600)' }}>{v.referenceNumber || '—'}</span>
                  </td>
                  <td>
                    <div style={{ fontSize: '13px', color: 'var(--navy-900)', maxWidth: '320px', lineHeight: 1.3 }}>
                      {v.narration || 'General voucher posting'}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: '14px', color: 'var(--blue-700)' }}>
                    ₹{v.totalDebit?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', fontSize: '14px', color: 'var(--purple-700)' }}>
                    ₹{v.totalCredit?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </td>
                  <td>
                    <span className={`erp-badge ${v.status === 'POSTED' ? 'erp-badge-green' : 'erp-badge-red'}`}>
                      {v.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* New Voucher Modal */}
      {showModal && (
        <div className="erp-modal-overlay">
          <div className="erp-modal-card" style={{ maxWidth: '780px' }}>
            <div className="erp-modal-header">
              <h2 className="erp-modal-title">Post Double-Entry Voucher</h2>
              <button className="erp-modal-close" onClick={() => setShowModal(false)}>
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateVoucher} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '14px' }}>
                <div>
                  <label className="erp-form-label">Voucher Type *</label>
                  <select
                    className="erp-input"
                    value={voucherType}
                    onChange={(e) => setVoucherType(e.target.value)}
                  >
                    <option value="JOURNAL">Journal (F7)</option>
                    <option value="CONTRA">Contra - Cash/Bank (F4)</option>
                    <option value="PAYMENT">Payment (F5)</option>
                    <option value="RECEIPT">Receipt (F6)</option>
                    <option value="DEBIT_NOTE">Debit Note</option>
                    <option value="CREDIT_NOTE">Credit Note</option>
                  </select>
                </div>

                <div>
                  <label className="erp-form-label">Voucher Date *</label>
                  <input
                    type="date"
                    required
                    className="erp-input"
                    value={voucherDate}
                    onChange={(e) => setVoucherDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="erp-form-label">Reference / Bill No</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. CHQ-9948, INV-12"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                  />
                </div>
              </div>

              {/* Entries Table */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--navy-900)' }}>
                    Accounting Debit & Credit Entries
                  </span>
                  <button type="button" className="erp-btn erp-btn-secondary" style={{ fontSize: '11px', padding: '4px 8px' }} onClick={handleAddEntryRow}>
                    <Plus size={12} /> Add Row
                  </button>
                </div>

                <div style={{ border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden' }}>
                  <table className="erp-table" style={{ margin: 0 }}>
                    <thead>
                      <tr style={{ backgroundColor: 'var(--navy-50)' }}>
                        <th style={{ width: '90px' }}>Dr / Cr</th>
                        <th>Account Ledger Head</th>
                        <th style={{ width: '150px' }}>Amount (₹)</th>
                        <th style={{ width: '40px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {entries.map((en, idx) => (
                        <tr key={idx}>
                          <td>
                            <select
                              className="erp-input"
                              style={{ padding: '6px', fontWeight: 700 }}
                              value={en.entryType}
                              onChange={(e) => handleEntryChange(idx, 'entryType', e.target.value)}
                            >
                              <option value="DR">Dr</option>
                              <option value="CR">Cr</option>
                            </select>
                          </td>
                          <td>
                            <select
                              required
                              className="erp-input"
                              value={en.ledgerId}
                              onChange={(e) => handleEntryChange(idx, 'ledgerId', e.target.value)}
                            >
                              <option value="">Select Ledger...</option>
                              {ledgers.map((l) => (
                                <option key={l._id} value={l._id}>
                                  {l.name} ({l.groupId?.name || 'General'})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              required
                              step="0.01"
                              min="0.01"
                              className="erp-input"
                              placeholder="0.00"
                              value={en.amount}
                              onChange={(e) => handleEntryChange(idx, 'amount', e.target.value)}
                            />
                          </td>
                          <td>
                            {entries.length > 2 && (
                              <button
                                type="button"
                                style={{ background: 'none', border: 'none', color: 'var(--red-500)', cursor: 'pointer' }}
                                onClick={() => handleRemoveEntryRow(idx)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Balancing Verification Bar */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', padding: '10px 14px', borderRadius: '8px', backgroundColor: isBalanced ? 'var(--green-50)' : 'var(--red-50)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isBalanced ? (
                      <>
                        <CheckCircle size={16} color="var(--green-700)" />
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--green-800)' }}>
                          Voucher is Balanced (Dr == Cr)
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertCircle size={16} color="var(--red-700)" />
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--red-800)' }}>
                          Unbalanced! Difference: ₹{Math.abs(totalDebit - totalCredit).toFixed(2)}
                        </span>
                      </>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '16px', fontSize: '13px', fontFamily: 'monospace', fontWeight: 700 }}>
                    <span style={{ color: 'var(--blue-700)' }}>Total Dr: ₹{totalDebit.toFixed(2)}</span>
                    <span style={{ color: 'var(--purple-700)' }}>Total Cr: ₹{totalCredit.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="erp-form-label">Narration / Description</label>
                <textarea
                  className="erp-input"
                  rows={2}
                  placeholder="Enter transaction narration..."
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                />
              </div>

              <div className="erp-modal-footer">
                <button type="button" className="erp-btn erp-btn-secondary" onClick={() => setShowModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn-primary" disabled={isSubmitting || !isBalanced}>
                  {isSubmitting ? 'Posting...' : 'Post Voucher'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
