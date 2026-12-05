import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import {
  CreditCard,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  User
} from 'lucide-react';

export default function PaymentsPage() {
  const [payments, setPayments] = useState([]);
  const [parties, setParties] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    partyId: '',
    paymentType: 'RECEIPT',
    amount: '',
    paymentMode: 'UPI',
    referenceNumber: '',
    notes: ''
  });

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [payRes, partyRes] = await Promise.all([
        api.get('/payments'),
        api.get('/parties')
      ]);

      if (payRes.success) setPayments(payRes.data);
      if (partyRes.success) {
        setParties(partyRes.data);
        if (partyRes.data.length > 0 && !formData.partyId) {
          setFormData((prev) => ({ ...prev, partyId: partyRes.data[0]._id }));
        }
      }
    } catch (err) {
      console.error('Failed to load payments data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!formData.partyId || !formData.amount || Number(formData.amount) <= 0) {
      setError('Please select a party and enter a valid positive payment amount');
      return;
    }

    setMessage('');
    setError('');
    setIsSubmitting(true);

    try {
      const res = await api.post('/payments', {
        ...formData,
        amount: Number(formData.amount)
      });

      if (res.success) {
        setMessage(`Payment voucher ${res.data.voucherNumber} recorded successfully!`);
        setIsModalOpen(false);
        setFormData({
          partyId: parties[0]?._id || '',
          paymentType: 'RECEIPT',
          amount: '',
          paymentMode: 'UPI',
          referenceNumber: '',
          notes: ''
        });
        fetchData();
      }
    } catch (err) {
      setError(err.message || 'Failed to record payment');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatINR = (val) =>
    new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val || 0);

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
            Payments & Collections
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--navy-500)', marginTop: '4px' }}>
            Record customer payment receipts, supplier disbursements, and maintain account balances
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="erp-btn erp-btn-primary"
        >
          <Plus size={16} /> Record Payment / Receipt
        </button>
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

      {/* Payments Table */}
      <div className="erp-table-container">
        <table className="erp-table">
          <thead>
            <tr>
              <th>Voucher #</th>
              <th>Party Name</th>
              <th>Type</th>
              <th>Payment Mode</th>
              <th>Ref / UTR #</th>
              <th>Date</th>
              <th>Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: 'var(--navy-500)' }}>
                  Loading payments...
                </td>
              </tr>
            ) : payments.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: 'var(--navy-500)' }}>
                  No payment vouchers recorded yet.
                </td>
              </tr>
            ) : (
              payments.map((p) => (
                <tr key={p._id}>
                  <td>
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)' }}>
                      {p.voucherNumber}
                    </strong>
                  </td>
                  <td>
                    <strong>{p.partyName}</strong>
                  </td>
                  <td>
                    <span
                      className={`erp-badge ${
                        p.paymentType === 'RECEIPT' ? 'erp-badge-green' : 'erp-badge-purple'
                      }`}
                    >
                      {p.paymentType === 'RECEIPT' ? (
                        <>
                          <ArrowDownLeft size={12} /> Receipt (Inward)
                        </>
                      ) : (
                        <>
                          <ArrowUpRight size={12} /> Payment (Outward)
                        </>
                      )}
                    </span>
                  </td>
                  <td>
                    <span className="erp-badge erp-badge-blue">{p.paymentMode}</span>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '12px' }}>
                    {p.referenceNumber || 'N/A'}
                  </td>
                  <td>{new Date(p.paymentDate).toLocaleDateString()}</td>
                  <td>
                    <strong
                      style={{
                        fontSize: '14px',
                        color: p.paymentType === 'RECEIPT' ? 'var(--success)' : 'var(--navy-900)'
                      }}
                    >
                      {formatINR(p.amount)}
                    </strong>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Record Payment Modal */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '20px'
          }}
        >
          <div className="erp-card" style={{ width: '100%', maxWidth: '520px', backgroundColor: '#ffffff' }}>
            <div className="erp-card-header">
              <div className="erp-card-title">Record Payment / Collection Voucher</div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '18px' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="erp-label">Payment Direction / Type *</label>
                <div style={{ display: 'flex', gap: '12px' }}>
                  <label
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md)',
                      cursor: 'pointer',
                      backgroundColor: formData.paymentType === 'RECEIPT' ? 'var(--primary-light)' : '#ffffff'
                    }}
                  >
                    <input
                      type="radio"
                      name="paymentType"
                      checked={formData.paymentType === 'RECEIPT'}
                      onChange={() => setFormData({ ...formData, paymentType: 'RECEIPT' })}
                    />
                    <div>
                      <strong style={{ fontSize: '13px' }}>Payment Receipt</strong>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>From Customer/Dealer</div>
                    </div>
                  </label>

                  <label
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-md)',
                      cursor: 'pointer',
                      backgroundColor: formData.paymentType === 'PAYMENT' ? 'var(--primary-light)' : '#ffffff'
                    }}
                  >
                    <input
                      type="radio"
                      name="paymentType"
                      checked={formData.paymentType === 'PAYMENT'}
                      onChange={() => setFormData({ ...formData, paymentType: 'PAYMENT' })}
                    />
                    <div>
                      <strong style={{ fontSize: '13px' }}>Payout / Payment</strong>
                      <div style={{ fontSize: '11px', color: 'var(--navy-500)' }}>To Supplier/Vendor</div>
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <label className="erp-label">Select Party *</label>
                <select
                  className="erp-select"
                  value={formData.partyId}
                  onChange={(e) => setFormData({ ...formData, partyId: e.target.value })}
                  required
                >
                  {parties.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.partyType}) • Outstanding: {formatINR(p.outstandingBalance)}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label className="erp-label">Payment Amount (₹) *</label>
                  <input
                    type="number"
                    className="erp-input"
                    placeholder="e.g. 25000"
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                    required
                    min={1}
                  />
                </div>

                <div>
                  <label className="erp-label">Payment Mode *</label>
                  <select
                    className="erp-select"
                    value={formData.paymentMode}
                    onChange={(e) => setFormData({ ...formData, paymentMode: e.target.value })}
                  >
                    <option value="UPI">UPI (GPay / PhonePe / QR)</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT / RTGS)</option>
                    <option value="CASH">Cash Counter</option>
                    <option value="CHEQUE">Cheque / Demand Draft</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="erp-label">Reference / UTR / Cheque Number</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. UPI/2026/894129"
                  value={formData.referenceNumber}
                  onChange={(e) => setFormData({ ...formData, referenceNumber: e.target.value })}
                />
              </div>

              <div>
                <label className="erp-label">Notes / Narration</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. Part payment for order"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                <button
                  type="submit"
                  className="erp-btn erp-btn-primary"
                  disabled={isSubmitting || parties.length === 0}
                >
                  {isSubmitting ? 'Recording...' : 'Generate Payment Voucher'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="erp-btn erp-btn-secondary"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
