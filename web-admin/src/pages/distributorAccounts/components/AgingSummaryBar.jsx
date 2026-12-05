import React from 'react';
import { formatINR, formatAgingBucket } from '../services/distributorAccountsFormatters.js';

/**
 * AgingSummaryBar Component
 * Renders a visual segmented progress bar and metric cards for the 5 backend aging buckets.
 *
 * @param {Object} props
 * @param {Object} props.aging Aging summary object from backend
 * @param {Array<{ key: string, label: string, amount: number, count: number }>} [props.aging.buckets]
 * @param {number} props.aging.totalDue
 * @param {number} props.aging.totalOverdue
 */
export default function AgingSummaryBar({ aging }) {
  if (!aging) return null;

  const buckets = aging.buckets || [
    { key: 'CURRENT', label: 'Current / Not Due', amount: aging.current || 0, count: 0 },
    { key: '1_30', label: '1–30 Days Overdue', amount: aging.overdue1_30 || 0, count: 0 },
    { key: '31_60', label: '31–60 Days Overdue', amount: aging.overdue31_60 || 0, count: 0 },
    { key: '61_90', label: '61–90 Days Overdue', amount: aging.overdue61_90 || 0, count: 0 },
    { key: 'ABOVE_90', label: 'Above 90 Days Overdue', amount: aging.overdueAbove90 || 0, count: 0 }
  ];

  const totalDue = Number(aging.totalDue) || 0;

  return (
    <div>
      {/* Visual Segmented Progress Bar */}
      <div
        style={{
          width: '100%',
          height: '10px',
          backgroundColor: '#e2e8f0',
          borderRadius: '9999px',
          overflow: 'hidden',
          display: 'flex',
          marginBottom: '16px'
        }}
        title={`Total Receivables: ${formatINR(totalDue)}`}
      >
        {totalDue > 0 ? (
          buckets.map((b) => {
            const meta = formatAgingBucket(b.key);
            const pct = Math.max(0, Math.min(100, ((Number(b.amount) || 0) / totalDue) * 100));
            if (pct <= 0) return null;
            return (
              <div
                key={b.key}
                style={{
                  width: `${pct}%`,
                  backgroundColor: meta.color,
                  transition: 'width 0.3s ease'
                }}
                title={`${b.label}: ${formatINR(b.amount)} (${pct.toFixed(1)}%)`}
              />
            );
          })
        ) : (
          <div
            style={{
              width: '100%',
              backgroundColor: '#16a34a'
            }}
            title="All accounts settled / No receivables due"
          />
        )}
      </div>

      {/* 5-Bucket Card Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px'
        }}
      >
        {buckets.map((b) => {
          const meta = formatAgingBucket(b.key);
          const amt = Number(b.amount) || 0;
          const count = b.count || 0;
          const pct = totalDue > 0 ? ((amt / totalDue) * 100).toFixed(1) : '0.0';

          return (
            <div
              key={b.key}
              style={{
                backgroundColor: meta.bg,
                border: `1px solid ${meta.color}33`,
                borderRadius: 'var(--radius-md)',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: meta.color,
                    textTransform: 'uppercase',
                    letterSpacing: '0.4px',
                    marginBottom: '4px'
                  }}
                >
                  {meta.label}
                </div>
                <div
                  style={{
                    fontSize: '16px',
                    fontWeight: 800,
                    color: 'var(--navy-900)'
                  }}
                >
                  {formatINR(amt)}
                </div>
              </div>

              <div
                style={{
                  marginTop: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '11px',
                  color: 'var(--navy-600)'
                }}
              >
                <span>{count} invoice{count === 1 ? '' : 's'}</span>
                {totalDue > 0 && <span style={{ fontWeight: 600 }}>{pct}%</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
