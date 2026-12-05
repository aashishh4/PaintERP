import React, { useState, useEffect } from 'react';
import {
  X,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  FileText,
  Download,
  Eye,
  ArrowRight,
  Info,
  Calendar,
  Hash,
  Layers,
  Sparkles
} from 'lucide-react';

import {
  collectDistributorPayment,
  downloadDistributorPaymentReceipt,
  previewDistributorPaymentReceipt
} from '../services/distributorAccountsApi.js';
import {
  formatINR,
  formatDate
} from '../services/distributorAccountsFormatters.js';
import {
  VALID_PAYMENT_MODES,
  validatePaymentAmount,
  validatePaymentMode,
  validateManualAllocations
} from '../services/distributorAccountsValidators.js';

/**
 * PaymentCollectionModal Component
 * Interactive modal to record a multi-invoice payment collection from a Distributor.
 * Supports FIFO (automated aging clearance) and MANUAL allocation across open invoices,
 * calculates on-account advance surpluses, and provides immediate PDF receipt actions.
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {Function} props.onClose
 * @param {string} props.partyId Distributor Party ID
 * @param {string} [props.distributorName] Distributor Business Legal Name
 * @param {Array} [props.openInvoices=[]] Array of unsettled invoices
 * @param {Function} [props.onSuccess] Callback on successful collection
 */
export default function PaymentCollectionModal({
  isOpen,
  onClose,
  partyId,
  distributorName = 'Distributor',
  openInvoices = [],
  onSuccess
}) {
  // Form fields
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [allocationMode, setAllocationMode] = useState('FIFO'); // 'FIFO' | 'MANUAL'

  // Manual allocations map: { [invoiceId]: allocatedAmount }
  const [manualAllocations, setManualAllocations] = useState({});

  // Submission & UI status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successData, setSuccessData] = useState(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isPreviewingPdf, setIsPreviewingPdf] = useState(false);

  // Reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setPaymentDate(new Date().toISOString().split('T')[0]);
      setPaymentMode('UPI');
      setReferenceNumber('');
      setNotes('');
      setAllocationMode('FIFO');
      setManualAllocations({});
      setErrorMessage(null);
      setSuccessData(null);
      setIsSubmitting(false);
      setIsDownloadingPdf(false);
      setIsPreviewingPdf(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Numerical payment amount
  const parsedAmount = Math.max(0, Number(amount) || 0);

  // Manual allocation calculations
  const totalManualAllocated = openInvoices.reduce((sum, inv) => {
    const val = Number(manualAllocations[inv.invoiceId]) || 0;
    return sum + val;
  }, 0);

  const roundedAllocated = Math.round(totalManualAllocated * 100) / 100;
  const unallocatedAdvance = Math.round(Math.max(0, parsedAmount - roundedAllocated) * 100) / 100;
  const isOverAllocated = allocationMode === 'MANUAL' && roundedAllocated > parsedAmount;

  // Handler for manual invoice input
  const handleAllocationChange = (invoiceId, val, maxDue) => {
    const numericVal = Math.max(0, Math.min(Number(val) || 0, maxDue));
    setManualAllocations((prev) => ({
      ...prev,
      [invoiceId]: val === '' ? '' : numericVal
    }));
  };

  // Helper: auto-fill invoice to full dueAmount
  const handleFillMax = (invoiceId, maxDue) => {
    setManualAllocations((prev) => ({
      ...prev,
      [invoiceId]: maxDue
    }));
  };

  // Clear all manual allocations
  const handleClearAllocations = () => {
    setManualAllocations({});
  };

  // Auto distribute current amount across invoices in manual mode
  const handleAutoDistributeManual = () => {
    let remainingToDistribute = parsedAmount;
    const newAllocations = {};

    for (const inv of openInvoices) {
      if (remainingToDistribute <= 0) break;
      const due = Number(inv.dueAmount) || 0;
      const alloc = Math.min(remainingToDistribute, due);
      newAllocations[inv.invoiceId] = Math.round(alloc * 100) / 100;
      remainingToDistribute = Math.round((remainingToDistribute - alloc) * 100) / 100;
    }

    setManualAllocations(newAllocations);
  };

  // Submit payment collection
  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage(null);

    // Amount validation
    const amtCheck = validatePaymentAmount(amount);
    if (!amtCheck.isValid) {
      setErrorMessage(amtCheck.error);
      return;
    }

    // Mode validation
    const modeCheck = validatePaymentMode(paymentMode);
    if (!modeCheck.isValid) {
      setErrorMessage(modeCheck.error);
      return;
    }

    // Manual allocation validations
    let cleanedAllocations;
    if (allocationMode === 'MANUAL') {
      const selected = openInvoices
        .filter((inv) => Number(manualAllocations[inv.invoiceId]) > 0)
        .map((inv) => ({
          invoiceId: inv.invoiceId,
          allocatedAmount: Number(manualAllocations[inv.invoiceId]),
          dueAmount: inv.dueAmount,
          invoiceNumber: inv.invoiceNumber
        }));

      if (selected.length === 0 && openInvoices.length > 0) {
        setErrorMessage('Please allocate an amount to at least one open invoice, or switch to FIFO mode.');
        return;
      }

      if (selected.length > 0) {
        const allocCheck = validateManualAllocations(selected, amtCheck.value);
        if (!allocCheck.isValid) {
          setErrorMessage(allocCheck.error);
          return;
        }
        cleanedAllocations = allocCheck.cleanAllocations;
      }
    }

    // Generate unique idempotency client request id
    const clientRequestId = `req_pay_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const payload = {
      amount: amtCheck.value,
      allocationMode,
      allocations: allocationMode === 'MANUAL' ? cleanedAllocations : undefined,
      paymentMode: modeCheck.mode,
      paymentDate: paymentDate || undefined,
      referenceNumber: referenceNumber.trim() || undefined,
      notes: notes.trim() || undefined,
      clientRequestId
    };

    setIsSubmitting(true);
    try {
      const res = await collectDistributorPayment(partyId, payload);
      setSuccessData(res?.data || res);
      if (onSuccess) {
        onSuccess(res?.data || res);
      }
    } catch (err) {
      console.error('Failed to collect distributor payment:', err);
      setErrorMessage(err.message || 'Payment collection failed. Please check inputs and retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // PDF Download Handler
  const handleDownloadPdf = async () => {
    if (!successData?.payment?._id) return;
    setIsDownloadingPdf(true);
    try {
      await downloadDistributorPaymentReceipt(
        partyId,
        successData.payment._id,
        successData.payment.voucherNumber
      );
    } catch (err) {
      alert(`Failed to download receipt PDF: ${err.message}`);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // PDF Preview Handler
  const handlePreviewPdf = async () => {
    if (!successData?.payment?._id) return;
    setIsPreviewingPdf(true);
    try {
      await previewDistributorPaymentReceipt(partyId, successData.payment._id);
    } catch (err) {
      alert(`Failed to preview receipt PDF: ${err.message}`);
    } finally {
      setIsPreviewingPdf(false);
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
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
        if (e.target === e.currentTarget && !successData) handleClose();
      }}
    >
      <div
        className="erp-card"
        style={{
          width: '100%',
          maxWidth: allocationMode === 'MANUAL' && !successData ? '780px' : '580px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          border: '1px solid var(--border-color)',
          transition: 'max-width 0.2s ease'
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
                backgroundColor: 'var(--brand-gold-badge)',
                color: 'var(--brand-gold-dark)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <CreditCard size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--navy-900)', margin: 0 }}>
                {successData ? 'Payment Receipt Recorded' : 'Collect Distributor Payment'}
              </h2>
              <div style={{ fontSize: '12px', color: 'var(--navy-500)', marginTop: '2px' }}>
                {distributorName}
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
              padding: '6px',
              borderRadius: 'var(--radius-sm)'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '22px 24px', overflowY: 'auto', flex: 1 }}>
          {/* SUCCESS SCREEN */}
          {successData ? (
            <div style={{ textAlign: 'center', padding: '12px 6px' }}>
              <div
                style={{
                  width: '64px',
                  height: '64px',
                  borderRadius: '50%',
                  backgroundColor: '#dcfce7',
                  color: '#16a34a',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px'
                }}
              >
                <CheckCircle2 size={36} />
              </div>

              <h3 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--navy-900)', margin: '0 0 6px' }}>
                Receipt Successfully Recorded!
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--navy-600)', margin: '0 0 20px' }}>
                Accounting entries have been posted to Company double-entry books and invoice balances updated.
              </p>

              {/* Receipt Summary Card */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-lg)',
                  padding: '16px 20px',
                  textAlign: 'left',
                  marginBottom: '24px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12.5px', color: 'var(--navy-500)' }}>Voucher Number:</span>
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--navy-900)', fontSize: '13px' }}>
                    {successData.payment?.voucherNumber || successData.voucher?.voucherNumber || '—'}
                  </strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12.5px', color: 'var(--navy-500)' }}>Total Collected:</span>
                  <strong style={{ color: '#16a34a', fontSize: '14px' }}>
                    {formatINR(successData.payment?.amount || parsedAmount)}
                  </strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12.5px', color: 'var(--navy-500)' }}>Payment Mode:</span>
                  <span className="erp-badge erp-badge-blue">
                    {successData.payment?.paymentMode || paymentMode}
                  </span>
                </div>

                {successData.allocatedCount !== undefined && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12.5px', color: 'var(--navy-500)' }}>Invoices Settled:</span>
                    <strong style={{ color: 'var(--navy-800)' }}>
                      {successData.allocatedCount} invoice{successData.allocatedCount === 1 ? '' : 's'}
                    </strong>
                  </div>
                )}

                {(Number(successData.unallocatedAmount) > 0 || Number(successData.payment?.unallocatedAmount) > 0) && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '10px 12px',
                      backgroundColor: 'var(--brand-gold-badge)',
                      border: '1px solid var(--brand-gold-border)',
                      borderRadius: 'var(--radius-sm)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--brand-gold-dark)' }}>
                      On-Account Advance Balance:
                    </span>
                    <strong style={{ color: 'var(--brand-gold-dark)', fontSize: '13px' }}>
                      {formatINR(successData.unallocatedAmount || successData.payment?.unallocatedAmount)}
                    </strong>
                  </div>
                )}
              </div>

              {/* PDF Actions */}
              <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  className="erp-btn erp-btn-gold"
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  <Download size={15} />
                  <span>{isDownloadingPdf ? 'Downloading...' : 'Download Receipt PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePreviewPdf}
                  disabled={isPreviewingPdf}
                  className="erp-btn erp-btn-secondary"
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  <Eye size={15} />
                  <span>{isPreviewingPdf ? 'Opening...' : 'Preview Receipt PDF'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleClose}
                  className="erp-btn erp-btn-primary"
                  style={{ padding: '9px 24px', fontSize: '13px' }}
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* PAYMENT FORM */
            <form onSubmit={handleSubmit}>
              {errorMessage && (
                <div
                  style={{
                    padding: '12px 14px',
                    backgroundColor: 'var(--danger-bg)',
                    color: 'var(--danger)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid #fecaca',
                    marginBottom: '18px',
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

              {/* Amount & Date row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Payment Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="erp-input"
                    placeholder="e.g. 50000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    style={{ fontWeight: 700, fontSize: '15px' }}
                  />
                </div>

                <div>
                  <label className="erp-label">Payment Receipt Date *</label>
                  <input
                    type="date"
                    required
                    className="erp-input"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                  />
                </div>
              </div>

              {/* Payment Mode & Reference # */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', marginBottom: '14px' }}>
                <div>
                  <label className="erp-label">Payment Mode *</label>
                  <select
                    className="erp-select"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                  >
                    {VALID_PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="erp-label">Ref # / Cheque / UTR</label>
                  <input
                    type="text"
                    className="erp-input"
                    placeholder="e.g. UTR-982341203"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                  />
                </div>
              </div>

              {/* Allocation Strategy Selector */}
              <div style={{ marginBottom: '16px' }}>
                <label className="erp-label">Allocation Strategy</label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setAllocationMode('FIFO')}
                    className={`erp-btn ${allocationMode === 'FIFO' ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
                    style={{ flex: 1, padding: '8px 12px', fontSize: '12.5px' }}
                  >
                    <Layers size={14} />
                    <span>FIFO (Oldest Due First)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAllocationMode('MANUAL')}
                    className={`erp-btn ${allocationMode === 'MANUAL' ? 'erp-btn-primary' : 'erp-btn-secondary'}`}
                    style={{ flex: 1, padding: '8px 12px', fontSize: '12.5px' }}
                  >
                    <FileText size={14} />
                    <span>Manual Invoice Allocation</span>
                  </button>
                </div>
              </div>

              {/* FIFO Info Callout */}
              {allocationMode === 'FIFO' && (
                <div
                  style={{
                    backgroundColor: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px 14px',
                    fontSize: '12.5px',
                    color: '#1d4ed8',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    marginBottom: '16px'
                  }}
                >
                  <Info size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
                  <div>
                    <strong>Automated FIFO Allocation:</strong> Payment will automatically settle the oldest unsettled invoices first. Any surplus amount beyond open dues will remain on-account as advance credit for future orders.
                  </div>
                </div>
              )}

              {/* MANUAL ALLOCATION TABLE */}
              {allocationMode === 'MANUAL' && (
                <div
                  style={{
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px',
                    backgroundColor: '#fafbfc',
                    marginBottom: '16px'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '10px',
                      flexWrap: 'wrap',
                      gap: '8px'
                    }}
                  >
                    <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--navy-700)' }}>
                      Select Invoices to Settle ({openInvoices.length} open)
                    </span>

                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={handleAutoDistributeManual}
                        disabled={parsedAmount <= 0}
                        className="erp-btn erp-btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '11px' }}
                      >
                        Auto-Fill Amount
                      </button>
                      <button
                        type="button"
                        onClick={handleClearAllocations}
                        className="erp-btn erp-btn-secondary"
                        style={{ padding: '4px 8px', fontSize: '11px' }}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  {openInvoices.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '18px', color: 'var(--navy-500)', fontSize: '12px' }}>
                      No open invoices found. The full amount will be received as an on-account advance.
                    </div>
                  ) : (
                    <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
                      <table className="erp-table" style={{ fontSize: '12px' }}>
                        <thead>
                          <tr>
                            <th>Invoice #</th>
                            <th>Due Date</th>
                            <th style={{ textAlign: 'right' }}>Outstanding</th>
                            <th style={{ textAlign: 'right', width: '130px' }}>Allocate (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {openInvoices.map((inv) => {
                            const due = Number(inv.dueAmount) || 0;
                            const curAlloc = manualAllocations[inv.invoiceId] ?? '';

                            return (
                              <tr key={inv.invoiceId}>
                                <td>
                                  <strong style={{ fontFamily: 'var(--font-mono)' }}>{inv.invoiceNumber}</strong>
                                </td>
                                <td>{formatDate(inv.dueDate)}</td>
                                <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatINR(due)}</td>
                                <td style={{ textAlign: 'right' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end' }}>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      max={due}
                                      className="erp-input"
                                      style={{ width: '85px', padding: '4px 6px', fontSize: '12px', textAlign: 'right' }}
                                      placeholder="0.00"
                                      value={curAlloc}
                                      onChange={(e) => handleAllocationChange(inv.invoiceId, e.target.value, due)}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleFillMax(inv.invoiceId, due)}
                                      title="Allocate Full Due"
                                      style={{
                                        border: '1px solid var(--border-color)',
                                        background: '#ffffff',
                                        borderRadius: 'var(--radius-sm)',
                                        padding: '4px 6px',
                                        fontSize: '10px',
                                        cursor: 'pointer',
                                        fontWeight: 600,
                                        color: 'var(--primary)'
                                      }}
                                    >
                                      Max
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Manual Allocation Balance Recap */}
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: '10px',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--border-color)',
                      fontSize: '12px'
                    }}
                  >
                    <div>
                      Allocated: <strong style={{ color: isOverAllocated ? 'var(--danger)' : 'var(--navy-900)' }}>
                        {formatINR(roundedAllocated)}
                      </strong> / {formatINR(parsedAmount)}
                    </div>

                    <div>
                      Advance Credit:{' '}
                      <strong style={{ color: unallocatedAdvance > 0 ? 'var(--brand-gold-dark)' : 'var(--navy-600)' }}>
                        {formatINR(unallocatedAdvance)}
                      </strong>
                    </div>
                  </div>

                  {isOverAllocated && (
                    <div style={{ color: 'var(--danger)', fontSize: '11px', marginTop: '6px', fontWeight: 600 }}>
                      ⚠️ Sum of allocated amounts cannot exceed the payment amount.
                    </div>
                  )}
                </div>
              )}

              {/* Notes / Narration */}
              <div style={{ marginBottom: '20px' }}>
                <label className="erp-label">Narration / Internal Remarks</label>
                <input
                  type="text"
                  className="erp-input"
                  placeholder="e.g. Received via Bank Transfer, confirmed in HDFC Current A/c"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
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
                  disabled={isSubmitting || parsedAmount <= 0 || isOverAllocated}
                  className="erp-btn erp-btn-gold"
                  style={{ padding: '8px 22px', fontSize: '13px' }}
                >
                  {isSubmitting ? 'Recording...' : `Collect ${formatINR(parsedAmount)}`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
