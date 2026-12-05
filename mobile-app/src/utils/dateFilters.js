/**
 * IST (Asia/Kolkata) date filter presets and formatters for PaintERP Ledger & Reports.
 */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const DATE_PRESETS = [
  { key: 'ALL', label: 'All Time' },
  { key: 'TODAY', label: 'Today' },
  { key: 'THIS_MONTH', label: 'This Month' },
  { key: 'PREVIOUS_MONTH', label: 'Prev Month' },
  { key: 'FINANCIAL_YEAR', label: 'Financial Year' },
  { key: 'CUSTOM', label: 'Custom' },
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(year, monthIndex, day) {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function getIstNowParts(referenceDate = new Date()) {
  const shifted = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-11
    day: shifted.getUTCDate(),
  };
}

export function computeDateRangeForPreset(presetKey, referenceDate = new Date()) {
  const { year, month, day } = getIstNowParts(referenceDate);

  switch (presetKey) {
    case 'TODAY': {
      const today = formatIsoDate(year, month, day);
      return { fromDate: today, toDate: today };
    }
    case 'THIS_MONTH': {
      return {
        fromDate: formatIsoDate(year, month, 1),
        toDate: formatIsoDate(year, month, day),
      };
    }
    case 'PREVIOUS_MONTH': {
      const prevMonthYear = month === 0 ? year - 1 : year;
      const prevMonthIdx = month === 0 ? 11 : month - 1;
      const lastDay = new Date(Date.UTC(prevMonthYear, prevMonthIdx + 1, 0)).getUTCDate();
      return {
        fromDate: formatIsoDate(prevMonthYear, prevMonthIdx, 1),
        toDate: formatIsoDate(prevMonthYear, prevMonthIdx, lastDay),
      };
    }
    case 'FINANCIAL_YEAR': {
      // Indian Financial Year: 1 April to 31 March
      const fyStartYear = month >= 3 ? year : year - 1;
      return {
        fromDate: formatIsoDate(fyStartYear, 3, 1),
        toDate: formatIsoDate(fyStartYear + 1, 2, 31),
      };
    }
    case 'ALL':
    default:
      return { fromDate: null, toDate: null };
  }
}

export function isValidIsoDate(str) {
  if (!str || typeof str !== 'string') {
    return false;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function formatDateIN(dateValue) {
  if (!dateValue) {
    return '—';
  }
  try {
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) {
      return String(dateValue);
    }
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return String(dateValue);
  }
}

export function formatBalanceLabel(amount) {
  const num = Number(amount) || 0;
  const absFormatted = `₹${Math.abs(Math.round(num)).toLocaleString('en-IN')}`;
  if (num > 0) return `${absFormatted} Dr`;
  if (num < 0) return `${absFormatted} Cr`;
  return '₹0';
}
