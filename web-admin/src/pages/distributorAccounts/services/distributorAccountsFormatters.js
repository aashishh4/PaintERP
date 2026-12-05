/**
 * Nature Tree Paints — Distributor Accounts Formatting Helpers
 * Strictly handles currency, dates, numbers, and badge styles.
 * Note: Overdue days and overdue status are always consumed from backend (never calculated client-side).
 */

/**
 * Formats a numeric value into Indian Rupee representation (en-IN).
 * E.g., 55000 -> "₹55,000.00" or "₹55,000" if decimals=0.
 *
 * @param {number|string|null} amount
 * @param {Object} options
 * @param {number} [options.decimals=2]
 * @param {boolean} [options.showCrDr=false] If true, appends CR/DR instead of negative sign
 * @returns {string}
 */
export function formatINR(amount, options = {}) {
  const { decimals = 2, showCrDr = false } = options;
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    return decimals === 0 ? '₹0' : '₹0.00';
  }

  const isNegative = num < 0;
  const absNum = Math.abs(num);

  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(absNum);

  if (showCrDr) {
    if (num === 0) return formatted;
    return isNegative ? `${formatted} (CR)` : `${formatted} (DR)`;
  }

  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Formats an ISO date string or Date object into DD-MM-YYYY format.
 *
 * @param {Date|string|null} date
 * @param {Object} options
 * @param {boolean} [options.includeTime=false] If true, appends HH:mm
 * @returns {string}
 */
export function formatDate(date, options = {}) {
  if (!date) return '—';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '—';

  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  let result = `${day}-${month}-${year}`;

  if (options.includeTime) {
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    result += ` ${hours}:${minutes}`;
  }

  return result;
}

/**
 * Safely converts an arbitrary input into a finite 2-decimal rounded number.
 *
 * @param {any} val
 * @param {number} [fallback=0]
 * @returns {number}
 */
export function safeNumber(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(num * 100) / 100;
}

/**
 * Returns human-readable label, badge class, and color for a Credit Status.
 *
 * @param {'ACTIVE'|'ON_HOLD'|'BLOCKED'|string} status
 * @returns {{ label: string, badgeClass: string, color: string, description: string }}
 */
export function formatCreditStatus(status) {
  const normalized = String(status || '').toUpperCase();
  switch (normalized) {
    case 'ACTIVE':
      return {
        label: 'Active',
        badgeClass: 'erp-badge-green',
        color: 'var(--success)',
        description: 'Account in good standing with active credit'
      };
    case 'ON_HOLD':
      return {
        label: 'On Hold',
        badgeClass: 'erp-badge-amber',
        color: 'var(--warning)',
        description: 'New orders on hold pending payment clearance'
      };
    case 'BLOCKED':
      return {
        label: 'Blocked',
        badgeClass: 'erp-badge-red',
        color: 'var(--danger)',
        description: 'Credit privileges suspended by credit management'
      };
    default:
      return {
        label: status || 'Unknown',
        badgeClass: 'erp-badge-amber',
        color: 'var(--navy-500)',
        description: 'Status not specified'
      };
  }
}

/**
 * Returns human-readable label and badge class for Invoice/Payment Status.
 *
 * @param {'PAID'|'PARTIAL'|'UNPAID'|'CANCELLED'|string} status
 * @returns {{ label: string, badgeClass: string }}
 */
export function formatPaymentStatus(status) {
  const normalized = String(status || '').toUpperCase();
  switch (normalized) {
    case 'PAID':
      return { label: 'Paid in Full', badgeClass: 'erp-badge-green' };
    case 'PARTIAL':
      return { label: 'Partially Paid', badgeClass: 'erp-badge-amber' };
    case 'UNPAID':
      return { label: 'Unpaid', badgeClass: 'erp-badge-red' };
    case 'CANCELLED':
      return { label: 'Cancelled / Void', badgeClass: 'erp-badge-purple' };
    default:
      return { label: status || 'Unknown', badgeClass: 'erp-badge-amber' };
  }
}

/**
 * Returns label, badge class, and accent color for an Aging Bucket key.
 *
 * @param {'CURRENT'|'1_30'|'31_60'|'61_90'|'ABOVE_90'|string} bucketKey
 * @returns {{ key: string, label: string, badgeClass: string, color: string, bg: string }}
 */
export function formatAgingBucket(bucketKey) {
  const key = String(bucketKey || '').toUpperCase();
  switch (key) {
    case 'CURRENT':
      return {
        key: 'CURRENT',
        label: 'Current / Not Due',
        badgeClass: 'erp-badge-green',
        color: '#16a34a',
        bg: '#dcfce7'
      };
    case '1_30':
      return {
        key: '1_30',
        label: '1–30 Days Overdue',
        badgeClass: 'erp-badge-blue',
        color: '#2563eb',
        bg: '#eff6ff'
      };
    case '31_60':
      return {
        key: '31_60',
        label: '31–60 Days Overdue',
        badgeClass: 'erp-badge-amber',
        color: '#d97706',
        bg: '#fef3c7'
      };
    case '61_90':
      return {
        key: '61_90',
        label: '61–90 Days Overdue',
        badgeClass: 'erp-badge-purple',
        color: '#9333ea',
        bg: '#f3e8ff'
      };
    case 'ABOVE_90':
      return {
        key: 'ABOVE_90',
        label: 'Above 90 Days Overdue',
        badgeClass: 'erp-badge-red',
        color: '#dc2626',
        bg: '#fee2e2'
      };
    default:
      return {
        key: bucketKey,
        label: bucketKey || 'Other',
        badgeClass: 'erp-badge-amber',
        color: '#64748b',
        bg: '#f1f5f9'
      };
  }
}
