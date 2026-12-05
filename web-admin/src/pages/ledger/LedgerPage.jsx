import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../../services/api';
import {
  BookOpen,
  Search,
  Printer,
  Calendar,
  Building2,
  Phone,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export default function LedgerPage() {
  const [searchParams] = useSearchParams();
  const initialPartyId = searchParams.get('partyId');

  const [parties, setParties] = useState([]);
  const [selectedPartyId, setSelectedPartyId] = useState(initialPartyId || '');
  const [ledgerData, setLedgerData] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  // Load parties list
  useEffect(() => {
    const loadParties = async () => {
      try {
        const res = await api.get('/parties');
        if (res.success && res.data.length > 0) {
          setParties(res.data);
          if (!selectedPartyId) {
            setSelectedPartyId(res.data[0]._id);
          }
        }
      } catch (err) {
        console.error('Failed to load parties for ledger:', err);
      }
    };
    loadParties();
  }, []);

  // Fetch ledger when selectedPartyId changes
  useEffect(() => {
    if (!selectedPartyId) return;

    const fetchLedger = async () => {
      setIsLoading(true);
      try {
        const res = await api.get(`/ledger/${selectedPartyId}`);
        if (res.success) {
          setLedgerData(res.data);
        }
      } catch (err) {
        console.error('Failed to load ledger statement:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchLedger();
  }, [selectedPartyId]);

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val || 0);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '20px',
          flexWrap: 'wrap',
          gap: '12px'
        }}
      >
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
            Party Account Statements & Ledger
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Complete audit trail of sales invoices, payments, purchases, and running outstanding balances
          </p>
        </div>

        <button onClick={handlePrint} className="erp-btn erp-btn-secondary">
          <Printer size={16} /> Print Account Statement
        </button>
      </div>

      {/* Party Selector Card */}
      <div className="erp-card" style={{ marginBottom: '20px', padding: '16px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
          <label className="erp-label" style={{ margin: 0, minWidth: '120px' }}>
            Select Account:
          </label>
          <select
            className="erp-select"
            value={selectedPartyId}
            onChange={(e) => setSelectedPartyId(e.target.value)}
            style={{ maxWidth: '400px' }}
          >
            {parties.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name} ({p.partyType}) • Outstanding: {formatINR(p.outstandingBalance)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Party Summary Card */}
      {ledgerData?.party && (
        <div
          className="erp-card"
          style={{
            marginBottom: '20px',
            backgroundColor: '#ffffff',
            borderLeft: '4px solid var(--primary)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px'
          }}
        >
          <div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', textTransform: 'uppercase', fontWeight: 600 }}>
              Account Name
            </div>
            <strong style={{ fontSize: '16px', color: 'var(--navy-900)' }}>
              {ledgerData.party.name}
            </strong>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
              Role: <strong>{ledgerData.party.partyType}</strong>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', textTransform: 'uppercase', fontWeight: 600 }}>
              Tax Details
            </div>
            <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
              GSTIN: {ledgerData.party.gstin || 'Unregistered'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
              State: {ledgerData.party.stateName}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', textTransform: 'uppercase', fontWeight: 600 }}>
              Credit Terms
            </div>
            <div>
              Limit: <strong>{formatINR(ledgerData.party.creditLimit)}</strong>
            </div>
            <div style={{ fontSize: '12px', color: 'var(--navy-500)' }}>
              Phone: {ledgerData.party.phone || 'N/A'}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)', textTransform: 'uppercase', fontWeight: 600 }}>
              Current Outstanding Balance
            </div>
            <div
              style={{
                fontSize: '20px',
                fontWeight: 800,
                color:
                  ledgerData.party.outstandingBalance > 0
                    ? 'var(--primary)'
                    : ledgerData.party.outstandingBalance < 0
                    ? 'var(--danger)'
                    : 'var(--success)'
              }}
            >
              {formatINR(ledgerData.party.outstandingBalance)}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>
              {ledgerData.party.outstandingBalance > 0
                ? 'Receivable (Customer owes)'
                : ledgerData.party.outstandingBalance < 0
                ? 'Payable (You owe supplier)'
                : 'Account fully settled'}
            </div>
          </div>
        </div>
      )}

      {/* Ledger Statement Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Voucher / Ref #</th>
              <th>Transaction Narration</th>
              <th style={{ textAlign: 'right' }}>Debit (₹)</th>
              <th style={{ textAlign: 'right' }}>Credit (₹)</th>
              <th style={{ textAlign: 'right' }}>Running Balance (₹)</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading statement records...
                </td>
              </tr>
            ) : !ledgerData?.entries || ledgerData.entries.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No ledger transactions recorded for this account.
                </td>
              </tr>
            ) : (
              ledgerData.entries.map((entry) => (
                <tr key={entry._id}>
                  <td>{new Date(entry.date).toLocaleDateString()}</td>
                  <td>
                    <span
                      className={`erp-badge ${
                        entry.entryType === 'INVOICE'
                          ? 'erp-badge-blue'
                          : entry.entryType === 'PAYMENT'
                          ? 'erp-badge-green'
                          : 'erp-badge-purple'
                      }`}
                    >
                      {entry.entryType}
                    </span>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                    {entry.referenceNumber}
                  </td>
                  <td>{entry.description}</td>
                  <td style={{ textAlign: 'right', fontWeight: entry.debit > 0 ? 600 : 400 }}>
                    {entry.debit > 0 ? formatINR(entry.debit) : '-'}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontWeight: entry.credit > 0 ? 600 : 400,
                      color: entry.credit > 0 ? 'var(--success)' : 'inherit'
                    }}
                  >
                    {entry.credit > 0 ? formatINR(entry.credit) : '-'}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>
                    {formatINR(entry.runningBalance)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
