import React from 'react';
import { formatINR } from '../services/distributorAccountsFormatters.js';

/**
 * CreditUtilizationBar Component
 * Renders an informative visual credit limit utilization gauge.
 *
 * @param {Object} props
 * @param {number} props.creditLimit Sanctioned credit limit in INR
 * @param {number} props.outstandingBalance Current running balance
 * @param {number} props.creditLimitRemaining Available credit headroom
 */
export default function CreditUtilizationBar({
  creditLimit = 0,
  outstandingBalance = 0,
  creditLimitRemaining = 0
}) {
  const limit = Math.max(0, Number(creditLimit) || 0);
  const outstanding = Math.max(0, Number(outstandingBalance) || 0);
  const remaining = Math.max(0, Number(creditLimitRemaining) || 0);

  if (limit === 0) {
    return (
      <div
        style={{
          padding: '12px 16px',
          backgroundColor: '#f8fafc',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border-color)',
          fontSize: '12px',
          color: 'var(--navy-600)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <span>
          <strong>No Credit Limit Assigned:</strong> Transactions operate on Advance / Immediate settlement terms.
        </span>
        <span style={{ fontWeight: 600, color: 'var(--navy-900)' }}>
          Outstanding: {formatINR(outstandingBalance)}
        </span>
      </div>
    );
  }

  const utilizationRatio = limit > 0 ? (outstanding / limit) * 100 : 0;
  const clampedPct = Math.min(100, Math.max(0, Math.round(utilizationRatio * 10) / 10));

  let barColor = '#16a34a'; // Green
  let statusText = 'Normal utilization';
  if (clampedPct >= 90) {
    barColor = '#dc2626'; // Red
    statusText = 'Critical credit exposure';
  } else if (clampedPct >= 70) {
    barColor = '#d97706'; // Amber
    statusText = 'Elevated credit exposure';
  }

  return (
    <div
      style={{
        padding: '14px 18px',
        backgroundColor: '#ffffff',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-color)',
        marginBottom: '16px'
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '12.5px',
          marginBottom: '8px'
        }}
      >
        <div>
          <strong style={{ color: 'var(--navy-900)' }}>Credit Utilization:</strong>{' '}
          <span style={{ fontWeight: 700, color: barColor }}>{clampedPct}% utilized</span>{' '}
          <span style={{ fontSize: '11px', color: 'var(--navy-500)' }}>({statusText})</span>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--navy-600)' }}>
          Available: <strong style={{ color: '#16a34a' }}>{formatINR(remaining)}</strong> of {formatINR(limit)}
        </div>
      </div>

      {/* Progress Bar Container */}
      <div
        style={{
          width: '100%',
          height: '8px',
          backgroundColor: '#f1f5f9',
          borderRadius: '9999px',
          overflow: 'hidden'
        }}
      >
        <div
          style={{
            width: `${clampedPct}%`,
            height: '100%',
            backgroundColor: barColor,
            borderRadius: '9999px',
            transition: 'width 0.4s ease'
          }}
          title={`${clampedPct}% utilized`}
        />
      </div>
    </div>
  );
}
