import React, { useState, useEffect } from 'react';
import {
  X,
  Scale,
  AlertTriangle,
  AlertCircle,
  ShieldCheck,
  CheckCircle2
} from 'lucide-react';

import { updateDistributorCreditTerms } from '../services/distributorAccountsApi.js';
import { formatINR } from '../services/distributorAccountsFormatters.js';
import {
  VALID_CREDIT_STATUSES,
  validateCreditTermsUpdate
} from '../services/distributorAccountsValidators.js';

/**
 * CreditTermsModal Component
 * Interactive modal to update credit limit, sanctioned credit period, and credit control status.
 * Displays real-time warnings for ON_HOLD and BLOCKED credit statuses.
 * Strictly restricted to Company Administrators.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {string} props.partyId Distributor Party ID
 * @param {Object} props.distributor Distributor profile object
 * @param {Function} [props.onSuccess] Callback on successful update
 */
export default function CreditTermsModal({
  isOpen,
  onClose,
  partyId,
  distributor,
  onSuccess
}) {
  const [creditLimit, setCreditLimit] = useState('');
  const [creditPeriodDays, setCreditPeriodDays] = useState(30);
  const [creditStatus, setCreditStatus] = useState('ACTIVE');
  const [reason, setReason] = useState('');
  const [creditStatusReason, setCreditStatusReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (isOpen && distributor) {
      setCreditLimit(distributor.creditLimit !== undefined ? distributor.creditLimit : 0);
      setCreditPeriodDays(distributor.creditPeriodDays !== undefined ? distributor.creditPeriodDays : 30);
      setCreditStatus(distributor.creditStatus || 'ACTIVE');
      setReason('');
      setCreditStatusReason(distributor.creditStatusReason || '');
      setErrorMessage(null);
      setFieldErrors({});
      setIsSubmitting(false);
    }
  }, [isOpen, distributor]);

  if (!isOpen || !distributor) return null;

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const payload = {
      creditLimit,
      creditPeriodDays,
      creditStatus,
      reason,
      creditStatusReason
    };

    const validation = validateCreditTermsUpdate(payload);
    if (!validation.isValid) {
      setFieldErrors(validation.errors);
      const firstErr = Object.values(validation.errors)[0];
      setErrorMessage(firstErr || 'Please correct errors before saving.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await updateDistributorCreditTerms(partyId, validation.cleanPayload);
      if (onSuccess) {
        onSuccess(res?.data || res);
      }
      onClose();
    } catch (err) {
      console.error('Failed to update credit terms:', err);
      setErrorMessage(err.message || 'Failed to update credit terms. Please retry.');
      setIsSubmitting(false);
    }
  };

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
          maxWidth: '560px',
          padding: 0,
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          border: '1px solid var(--border-color)'
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-color)',
            background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Scale size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
                Manage Credit Terms & Policy
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                {distributor.name}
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

            {/* Status Change Warnings */}
            {creditStatus === 'ON_HOLD' && (
              <div
                style={{
                  backgroundColor: 'var(--warning-bg)',
                  border: '1px solid #fde68a',
                  borderRadius: 'var(--radius-md)',
                  padding: '12px 14px',
                  marginBottom: '16px',
                  display: 'flex',
                  gap: '10px',
                  alignItems: 'flex-start',
                  fontSize: '12.5px',
                  color: '#92400e'
                }}
              >
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>Status Warning: ON HOLD.</strong> The distributor will be placed under credit watch. New sales orders and dispatches will trigger policy warnings.
                </div>
              </div>
            )}

            {creditStatus === 'BLOCKED' && (
              <div
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  border: '1px solid #fecaca',
                  borderRadius: 'var(--radius-md)',
                  padding: '12px 14px',
                  marginBottom: '16px',
                  display: 'flex',
                  gap: '10px',
                  alignItems: 'flex-start',
                  fontSize: '12.5px',
                  color: '#991b1b'
                }}
              >
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>Status Warning: BLOCKED.</strong> All invoicing, dispatch processing, and credit order creation for this distributor will be strictly stopped.
                </div>
              </div>
            )}

            {/* Current Values Reference */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 14px',
                marginBottom: '16px',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '12px',
                color: 'var(--navy-600)'
              }}
            >
              <div>
                Current Limit: <strong>{formatINR(distributor.creditLimit)}</strong>
              </div>
              <div>
                Current Period: <strong>{distributor.creditPeriodDays} days</strong>
              </div>
              <div>
                Current Status: <strong>{distributor.creditStatus}</strong>
              </div>
            </div>

            {/* Credit Limit & Period Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
              <div>
                <label className="erp-label">Sanctioned Credit Limit (₹) *</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  className="erp-input"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  style={{
                    fontWeight: 700,
                    borderColor: fieldErrors.creditLimit ? 'var(--danger)' : undefined
                  }}
                />
                {fieldErrors.creditLimit && (
                  <div style={{ fontSize: '11px', color: 'var(--danger)', marginTop: '3px' }}>
                    {fieldErrors.creditLimit}
                  </div>
                )}
              </div>

              <div>
                <label className="erp-label">Credit Period (Days) *</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  required
                  className="erp-input"
                  value={creditPeriodDays}
                  onChange={(e) => setCreditPeriodDays(e.target.value)}
                  style={{
                    borderColor: fieldErrors.creditPeriodDays ? 'var(--danger)' : undefined
                  }}
                />
                {fieldErrors.creditPeriodDays && (
                  <div style={{ fontSize: '11px', color: 'var(--danger)', marginTop: '3px' }}>
                    {fieldErrors.creditPeriodDays}
                  </div>
                )}
              </div>
            </div>

            {/* Credit Status */}
            <div style={{ marginBottom: '14px' }}>
              <label className="erp-label">Credit Status *</label>
              <select
                className="erp-select"
                value={creditStatus}
                onChange={(e) => setCreditStatus(e.target.value)}
              >
                {VALID_CREDIT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st === 'ACTIVE'
                      ? 'ACTIVE — Standard Operations'
                      : st === 'ON_HOLD'
                      ? 'ON_HOLD — Warning / Under Review'
                      : 'BLOCKED — Invoicing Suspended'}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Change Reason */}
            {creditStatus !== 'ACTIVE' && (
              <div style={{ marginBottom: '14px' }}>
                <label className="erp-label">Status Condition Notes</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. Overdue payment pending beyond 60 days"
                  value={creditStatusReason}
                  onChange={(e) => setCreditStatusReason(e.target.value)}
                />
              </div>
            )}

            {/* Mandatory Reason for Change */}
            <div style={{ marginBottom: '20px' }}>
              <label className="erp-label">
                Audit Reason for Terms Revision *
              </label>
              <textarea
                required
                rows={3}
                className="erp-input"
                placeholder="e.g. Annual credit review; revised based on payment track record and sales growth"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                style={{
                  resize: 'vertical',
                  fontSize: '13px',
                  borderColor: fieldErrors.reason ? 'var(--danger)' : undefined
                }}
              />
              {fieldErrors.reason ? (
                <div style={{ fontSize: '11px', color: 'var(--danger)', marginTop: '3px' }}>
                  {fieldErrors.reason}
                </div>
              ) : (
                <div style={{ fontSize: '11px', color: 'var(--navy-500)', marginTop: '3px' }}>
                  Minimum 3 characters. This will be recorded permanently in the credit audit trail.
                </div>
              )}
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
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || reason.trim().length < 3}
                className="erp-btn erp-btn-primary"
                style={{ padding: '8px 22px', fontSize: '13px' }}
              >
                {isSubmitting ? 'Updating...' : 'Save Terms'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
