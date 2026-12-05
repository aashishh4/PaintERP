import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  RotateCcw,
  CheckSquare,
  Square,
  AlertCircle,
  FileText
} from 'lucide-react';

import { cancelDistributorPayment } from '../services/distributorAccountsApi.js';
import { formatINR, formatDate } from '../services/distributorAccountsFormatters.js';
import { validateCancellationReason } from '../services/distributorAccountsValidators.js';

/**
 * PaymentCancelModal Component
 * Interactive modal to reverse and cancel a previously recorded Distributor payment receipt.
 * Enforces mandatory audit reason, prominent double-entry reversal warnings,
 * explicit confirmation checkboxes, and triggers backend compensating reversal vouchers.
 * Strictly restricted to Company Administrators.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {string} props.partyId Distributor Party ID
 * @param {Object} props.payment Payment document to cancel
 * @param {Function} [props.onSuccess] Callback on successful reversal
 */
export default function PaymentCancelModal({
  isOpen,
  onClose,
  partyId,
  payment,
  onSuccess
}) {
  const [reason, setReason] = useState('');
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setIsConfirmed(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen || !payment) return null;

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);

    const check = validateCancellationReason(reason);
    if (!check.isValid) {
      setErrorMessage(check.error);
      return;
    }

    if (!isConfirmed) {
      setErrorMessage('Please confirm that you understand the double-entry accounting reversal effects.');
      return;
    }

    // Defensive party ownership verification
    const paymentPartyId = payment.partyId?._id ? String(payment.partyId._id) : String(payment.partyId || '');
    if (paymentPartyId && paymentPartyId !== String(partyId)) {
      setErrorMessage('Security Alert: This payment voucher does not belong to the selected Distributor.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await cancelDistributorPayment(partyId, payment._id, check.cleanReason);
      if (onSuccess) {
        onSuccess(res?.data || res);
      }
      onClose();
    } catch (err) {
      console.error('Failed to cancel payment receipt:', err);
      setErrorMessage(err.message || 'Payment reversal failed. Please retry.');
      setIsSubmitting(false);
    }
  };

  const isFormValid = reason.trim().length >= 3 && isConfirmed && !isSubmitting;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="erp-card"
        style={{
          width: '100%',
          maxWidth: '540px',
          padding: 0,
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          border: '1px solid #fecaca'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-color)',
            backgroundColor: 'var(--danger-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--danger)' }}>
            <RotateCcw size={20} />
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                Cancel & Reverse Payment Receipt
              </h2>
              <div style={{ fontSize: '12px', color: '#991b1b', marginTop: '2px' }}>
                Double-Entry Accounting Reversal
              </div>
            </div>
          </div>

          <button
            onClick={handleClose}
            disabled={isSubmitting}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--navy-400)',
              cursor: 'pointer',
              padding: '6px'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '22px 24px' }}>
          <form onSubmit={handleSubmit}>
            {errorMessage && (
              <div
                style={{
                  padding: '12px 14px',
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid #fecaca',
                  marginBottom: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '13px'
                }}
              >
                <AlertCircle size={16} />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Warning Banner */}
            <div
              style={{
                backgroundColor: '#fffbeb',
                border: '1px solid #fde68a',
                borderRadius: 'var(--radius-md)',
                padding: '14px 16px',
                marginBottom: '18px',
                display: 'flex',
                gap: '12px',
                alignItems: 'flex-start'
              }}
            >
              <AlertTriangle size={20} color="#b45309" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ fontSize: '12.5px', color: '#92400e', lineHeight: 1.5 }}>
                <strong>Critical Accounting Impact:</strong> Cancelling receipt{' '}
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                  {payment.voucherNumber}
                </span>{' '}
                will permanently post a compensating double-entry reversal voucher in the General Ledger. All previously settled invoice dues will be restored, and the Distributor's outstanding balance will increase by{' '}
                <strong>{formatINR(payment.amount)}</strong>.
              </div>
            </div>

            {/* Payment Details Snapshot */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                padding: '14px 16px',
                marginBottom: '18px'
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12.5px' }}>
                <div>
                  <span style={{ color: 'var(--navy-500)' }}>Receipt Voucher:</span>
                  <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: 'var(--navy-900)' }}>
                    {payment.voucherNumber}
                  </div>
                </div>

                <div>
                  <span style={{ color: 'var(--navy-500)' }}>Receipt Amount:</span>
                  <div style={{ fontWeight: 700, color: 'var(--danger)' }}>
                    {formatINR(payment.amount)}
                  </div>
                </div>

                <div>
                  <span style={{ color: 'var(--navy-500)' }}>Payment Date:</span>
                  <div style={{ fontWeight: 600, color: 'var(--navy-800)' }}>
                    {formatDate(payment.paymentDate)}
                  </div>
                </div>

                <div>
                  <span style={{ color: 'var(--navy-500)' }}>Mode / Ref #:</span>
                  <div style={{ fontWeight: 600, color: 'var(--navy-800)' }}>
                    {payment.paymentMode} {payment.referenceNumber ? `(${payment.referenceNumber})` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Mandatory Cancellation Reason */}
            <div style={{ marginBottom: '18px' }}>
              <label className="erp-label">
                Cancellation Reason (Mandatory Audit Trail) *
              </label>
              <textarea
                required
                rows={3}
                className="erp-input"
                placeholder="e.g. Cheque returned unpaid / Dishonoured by bank or recorded against incorrect party"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                style={{ resize: 'vertical', fontSize: '13px' }}
              />
              <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '4px' }}>
                Minimum 3 characters required. This note will be recorded permanently in the audit log.
              </div>
            </div>

            {/* Confirmation Checkbox */}
            <div style={{ marginBottom: '22px' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  cursor: 'pointer',
                  fontSize: '12.5px',
                  color: 'var(--navy-800)',
                  userSelect: 'none'
                }}
              >
                <input
                  type="checkbox"
                  checked={isConfirmed}
                  onChange={(e) => setIsConfirmed(e.target.checked)}
                  style={{ marginTop: '3px', cursor: 'pointer' }}
                />
                <span>
                  I understand that this action is irreversible and creates a permanent compensating accounting voucher.
                </span>
              </label>
            </div>

            {/* Footer Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '10px',
                borderTop: '1px solid var(--border-color)',
                paddingTop: '16px'
              }}
            >
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="erp-btn erp-btn-secondary"
                style={{ padding: '8px 18px', fontSize: '13px' }}
              >
                Keep Receipt
              </button>

              <button
                type="submit"
                disabled={!isFormValid}
                className="erp-btn erp-btn-danger"
                style={{ padding: '8px 22px', fontSize: '13px' }}
              >
                {isSubmitting ? 'Reversing...' : 'Confirm Reversal'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
