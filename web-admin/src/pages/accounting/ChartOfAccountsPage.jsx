import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  CheckCircle,
  Folder,
  FolderOpen,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Building,
  Loader2,
  RefreshCw
} from 'lucide-react';

export default function ChartOfAccountsPage() {
  const [groups, setGroups] = useState([]);
  const [ledgers, setLedgers] = useState([]);
  const [selectedNature, setSelectedNature] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Modal State
  const [showAddLedgerModal, setShowAddLedgerModal] = useState(false);
  const [newLedgerName, setNewLedgerName] = useState('');
  const [newLedgerGroupId, setNewLedgerGroupId] = useState('');
  const [newLedgerOpening, setNewLedgerOpening] = useState('0');
  const [newLedgerOpeningType, setNewLedgerOpeningType] = useState('DR');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchChartOfAccounts();
  }, []);

  const fetchChartOfAccounts = async () => {
    setIsLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('erp_token');
      const [groupsRes, ledgersRes] = await Promise.all([
        axios.get('/api/v1/accounting/groups', { headers: { Authorization: `Bearer ${token}` } }),
        axios.get('/api/v1/accounting/ledgers', { headers: { Authorization: `Bearer ${token}` } })
      ]);

      setGroups(groupsRes.data.data || []);
      setLedgers(ledgersRes.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load Chart of Accounts');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateLedger = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const token = localStorage.getItem('erp_token');
      await axios.post(
        '/api/v1/accounting/ledgers',
        {
          name: newLedgerName,
          groupId: newLedgerGroupId,
          openingBalance: parseFloat(newLedgerOpening) || 0,
          openingBalanceType: newLedgerOpeningType
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      setSuccess(`Account ledger "${newLedgerName}" created successfully`);
      setShowAddLedgerModal(false);
      setNewLedgerName('');
      setNewLedgerOpening('0');
      fetchChartOfAccounts();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create ledger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredLedgers = ledgers.filter((l) => {
    const matchesSearch =
      l.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      l.groupId?.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesNature = selectedNature === 'ALL' || l.groupId?.nature === selectedNature;
    return matchesSearch && matchesNature;
  });

  const getNatureBadge = (nature) => {
    switch (nature) {
      case 'ASSET':
        return <span className="erp-badge erp-badge-blue">ASSET</span>;
      case 'LIABILITY':
        return <span className="erp-badge erp-badge-purple">LIABILITY</span>;
      case 'EQUITY':
        return <span className="erp-badge erp-badge-amber">EQUITY</span>;
      case 'INCOME':
        return <span className="erp-badge erp-badge-green">INCOME</span>;
      case 'EXPENSE':
        return <span className="erp-badge erp-badge-red">EXPENSE</span>;
      default:
        return <span className="erp-badge">{nature}</span>;
    }
  };

  return (
    <div className="erp-page-container">
      {/* Header */}
      <div className="erp-page-header">
        <div>
          <h1 className="erp-page-title">Chart of Accounts & Ledgers</h1>
          <p className="erp-page-subtitle">
            Hierarchical double-entry account heads (Tally Prime taxonomy) maintaining real-time debit and credit balances
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="erp-btn erp-btn-secondary" onClick={fetchChartOfAccounts}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button className="erp-btn erp-btn-primary" onClick={() => setShowAddLedgerModal(true)}>
            <Plus size={16} /> New Account Ledger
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

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {['ALL', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].map((nat) => (
          <button
            key={nat}
            className={`erp-btn ${selectedNature === nat ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
            style={{ fontSize: '12px', padding: '6px 14px' }}
            onClick={() => setSelectedNature(nat)}
          >
            {nat === 'ALL' ? 'All Account Types' : nat}
          </button>
        ))}
      </div>

      {/* Search Input */}
      <div className="erp-card" style={{ padding: '12px 16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Search size={18} style={{ color: 'var(--navy-400)' }} />
          <input
            type="text"
            className="erp-input"
            placeholder="Search account ledgers or groups (e.g. Bank, Sales, CGST, Cash)..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ border: 'none', padding: '6px', width: '100%' }}
          />
        </div>
      </div>

      {/* Ledgers Table */}
      <div className="erp-card" style={{ overflow: 'hidden' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <Loader2 className="erp-spinner" size={32} style={{ margin: '0 auto 12px' }} />
            Loading Chart of Accounts...
          </div>
        ) : filteredLedgers.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--navy-500)' }}>
            <BookOpen size={44} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div style={{ fontSize: '16px', fontWeight: 600 }}>No matching accounts found</div>
          </div>
        ) : (
          <table className="erp-table">
            <thead>
              <tr>
                <th>Account Ledger</th>
                <th>Classification Group</th>
                <th>Nature</th>
                <th style={{ textAlign: 'right' }}>Opening Balance</th>
                <th style={{ textAlign: 'right' }}>Current Balance</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {filteredLedgers.map((l) => {
                const bal = l.currentBalance || 0;
                const isDebit = bal >= 0;
                return (
                  <tr key={l._id}>
                    <td>
                      <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>{l.name}</div>
                      {l.code && <span style={{ fontSize: '11px', color: 'var(--navy-500)', fontFamily: 'monospace' }}>Code: {l.code}</span>}
                    </td>
                    <td>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--navy-700)' }}>
                        {l.groupId?.name || 'General'}
                      </div>
                    </td>
                    <td>{getNatureBadge(l.groupId?.nature || 'ASSET')}</td>
                    <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '13px' }}>
                      ₹{Math.abs(l.openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {l.openingBalanceType}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: 'monospace', fontSize: '14px', color: isDebit ? 'var(--blue-700)' : 'var(--purple-700)' }}>
                      ₹{Math.abs(bal).toLocaleString('en-IN', { minimumFractionDigits: 2 })} {isDebit ? 'Dr' : 'Cr'}
                    </td>
                    <td>
                      {l.isDefault ? (
                        <span className="erp-badge" style={{ backgroundColor: 'var(--slate-100)', color: 'var(--slate-700)', fontSize: '10px' }}>
                          Standard
                        </span>
                      ) : (
                        <span className="erp-badge erp-badge-green" style={{ fontSize: '10px' }}>
                          Custom
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* New Ledger Modal */}
      {showAddLedgerModal && (
        <div className="erp-modal-overlay">
          <div className="erp-modal-card" style={{ maxWidth: '520px' }}>
            <div className="erp-modal-header">
              <h2 className="erp-modal-title">Create Account Ledger</h2>
              <button className="erp-modal-close" onClick={() => setShowAddLedgerModal(false)}>
                &times;
              </button>
            </div>

            <form onSubmit={handleCreateLedger} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label className="erp-form-label">Ledger Name *</label>
                <input
                  type="text"
                  required
                  className="erp-input"
                  placeholder="e.g. HDFC Bank Current A/c, Warehouse Rent"
                  value={newLedgerName}
                  onChange={(e) => setNewLedgerName(e.target.value)}
                />
              </div>

              <div>
                <label className="erp-form-label">Account Group (Under) *</label>
                <select
                  required
                  className="erp-input"
                  value={newLedgerGroupId}
                  onChange={(e) => setNewLedgerGroupId(e.target.value)}
                >
                  <option value="">Select Account Group...</option>
                  {groups.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name} ({g.nature})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 100px', gap: '12px' }}>
                <div>
                  <label className="erp-form-label">Opening Balance</label>
                  <input
                    type="number"
                    step="0.01"
                    className="erp-input"
                    value={newLedgerOpening}
                    onChange={(e) => setNewLedgerOpening(e.target.value)}
                  />
                </div>
                <div>
                  <label className="erp-form-label">Type</label>
                  <select
                    className="erp-input"
                    value={newLedgerOpeningType}
                    onChange={(e) => setNewLedgerOpeningType(e.target.value)}
                  >
                    <option value="DR">Dr (Debit)</option>
                    <option value="CR">Cr (Credit)</option>
                  </select>
                </div>
              </div>

              <div className="erp-modal-footer">
                <button type="button" className="erp-btn erp-btn-secondary" onClick={() => setShowAddLedgerModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="erp-btn erp-btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Creating...' : 'Create Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
