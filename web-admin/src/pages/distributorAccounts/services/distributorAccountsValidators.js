/**
 * Nature Tree Paints — Distributor Accounts Validation Helpers
 * Client-side pre-flight validation for payments, allocations, credit terms, and cancellations.
 * Note: These client validations provide instant UX feedback without replacing authoritative backend guards.
 */

export const VALID_PAYMENT_MODES = [
  'UPI',
  'BANK_TRANSFER',
  'CASH',
  'CHEQUE',
  'NEFT',
  'RTGS'
];

export const VALID_CREDIT_STATUSES = ['ACTIVE', 'ON_HOLD', 'BLOCKED'];

/**
 * Validates a payment amount. Must be a finite number greater than 0.
 *
 * @param {any} amount
 * @returns {{ isValid: boolean, error: string | null, value: number }}
 */
export function validatePaymentAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      isValid: false,
      error: 'Payment amount must be greater than zero.',
      value: 0
    };
  }
  return {
    isValid: true,
    error: null,
    value: Math.round(num * 100) / 100
  };
}

/**
 * Validates payment mode. Must be one of the recognized payment modes.
 *
 * @param {string} mode
 * @returns {{ isValid: boolean, error: string | null, mode: string }}
 */
export function validatePaymentMode(mode) {
  const cleanMode = String(mode || '').trim().toUpperCase();
  if (!VALID_PAYMENT_MODES.includes(cleanMode)) {
    return {
      isValid: false,
      error: `Invalid payment mode. Supported modes: ${VALID_PAYMENT_MODES.join(', ')}.`,
      mode: cleanMode
    };
  }
  return {
    isValid: true,
    error: null,
    mode: cleanMode
  };
}

/**
 * Validates an individual allocation amount against an invoice's remaining dueAmount.
 *
 * @param {number|string} allocatedAmount
 * @param {number|string} dueAmount
 * @param {string} [invoiceNumber='']
 * @returns {{ isValid: boolean, error: string | null, amount: number }}
 */
export function validateAllocationAgainstDue(allocatedAmount, dueAmount, invoiceNumber = '') {
  const alloc = Math.round((Number(allocatedAmount) || 0) * 100) / 100;
  const due = Math.round((Number(dueAmount) || 0) * 100) / 100;
  const invRef = invoiceNumber ? ` for Invoice ${invoiceNumber}` : '';

  if (alloc <= 0) {
    return {
      isValid: false,
      error: `Allocated amount${invRef} must be greater than zero.`,
      amount: alloc
    };
  }

  if (alloc > due) {
    return {
      isValid: false,
      error: `Allocated amount (₹${alloc})${invRef} cannot exceed outstanding due (₹${due}).`,
      amount: alloc
    };
  }

  return {
    isValid: true,
    error: null,
    amount: alloc
  };
}

/**
 * Validates a list of manual invoice allocations against the total payment amount.
 *
 * @param {Array<{ invoiceId: string, allocatedAmount?: number, amount?: number, dueAmount?: number, invoiceNumber?: string }>} allocations
 * @param {number|string} totalPaymentAmount
 * @returns {{ isValid: boolean, error: string | null, totalAllocated: number, unallocatedAmount: number, cleanAllocations: Array<{ invoiceId: string, allocatedAmount: number }> }}
 */
export function validateManualAllocations(allocations, totalPaymentAmount) {
  const totalPay = Math.round((Number(totalPaymentAmount) || 0) * 100) / 100;

  if (totalPay <= 0) {
    return {
      isValid: false,
      error: 'Total payment amount must be greater than zero before allocating.',
      totalAllocated: 0,
      unallocatedAmount: 0,
      cleanAllocations: []
    };
  }

  if (!Array.isArray(allocations) || allocations.length === 0) {
    return {
      isValid: false,
      error: 'At least one invoice must be selected for manual allocation.',
      totalAllocated: 0,
      unallocatedAmount: totalPay,
      cleanAllocations: []
    };
  }

  let totalAllocated = 0;
  const cleanAllocations = [];

  for (let i = 0; i < allocations.length; i++) {
    const item = allocations[i];
    if (!item.invoiceId) {
      return {
        isValid: false,
        error: `Allocation at row ${i + 1} is missing a valid invoiceId.`,
        totalAllocated: 0,
        unallocatedAmount: totalPay,
        cleanAllocations: []
      };
    }

    const allocAmt = Math.round((Number(item.allocatedAmount ?? item.amount) || 0) * 100) / 100;
    if (allocAmt <= 0) {
      return {
        isValid: false,
        error: `Allocation amount for ${item.invoiceNumber || `invoice at row ${i + 1}`} must be greater than zero.`,
        totalAllocated: 0,
        unallocatedAmount: totalPay,
        cleanAllocations: []
      };
    }

    if (item.dueAmount !== undefined) {
      const checkDue = validateAllocationAgainstDue(allocAmt, item.dueAmount, item.invoiceNumber);
      if (!checkDue.isValid) {
        return {
          isValid: false,
          error: checkDue.error,
          totalAllocated: 0,
          unallocatedAmount: totalPay,
          cleanAllocations: []
        };
      }
    }

    totalAllocated = Math.round((totalAllocated + allocAmt) * 100) / 100;
    cleanAllocations.push({
      invoiceId: String(item.invoiceId),
      allocatedAmount: allocAmt
    });
  }

  if (totalAllocated > totalPay) {
    return {
      isValid: false,
      error: `Sum of allocated amounts (₹${totalAllocated}) cannot exceed the total payment amount (₹${totalPay}).`,
      totalAllocated,
      unallocatedAmount: 0,
      cleanAllocations: []
    };
  }

  const unallocatedAmount = Math.round(Math.max(0, totalPay - totalAllocated) * 100) / 100;

  return {
    isValid: true,
    error: null,
    totalAllocated,
    unallocatedAmount,
    cleanAllocations
  };
}

/**
 * Validates a payment cancellation reason. Mandatory non-empty string.
 *
 * @param {string} reason
 * @returns {{ isValid: boolean, error: string | null, cleanReason: string }}
 */
export function validateCancellationReason(reason) {
  const clean = String(reason || '').trim();
  if (!clean || clean.length < 3) {
    return {
      isValid: false,
      error: 'A mandatory cancellation reason (minimum 3 characters) is required.',
      cleanReason: ''
    };
  }
  return {
    isValid: true,
    error: null,
    cleanReason: clean
  };
}

/**
 * Validates a credit limit value. Must be a non-negative number.
 *
 * @param {any} limit
 * @returns {{ isValid: boolean, error: string | null, value: number }}
 */
export function validateCreditLimit(limit) {
  const num = Number(limit);
  if (!Number.isFinite(num) || num < 0) {
    return {
      isValid: false,
      error: 'Credit limit cannot be negative.',
      value: 0
    };
  }
  return {
    isValid: true,
    error: null,
    value: Math.round(num * 100) / 100
  };
}

/**
 * Validates credit period days. Must be an integer >= 0.
 *
 * @param {any} period
 * @returns {{ isValid: boolean, error: string | null, value: number }}
 */
export function validateCreditPeriod(period) {
  const num = Number(period);
  if (!Number.isInteger(num) || num < 0) {
    return {
      isValid: false,
      error: 'Credit period must be a non-negative integer count of days.',
      value: 0
    };
  }
  return {
    isValid: true,
    error: null,
    value: num
  };
}

/**
 * Validates credit change reason. Mandatory non-empty string.
 *
 * @param {string} reason
 * @returns {{ isValid: boolean, error: string | null, cleanReason: string }}
 */
export function validateCreditChangeReason(reason) {
  const clean = String(reason || '').trim();
  if (!clean || clean.length < 3) {
    return {
      isValid: false,
      error: 'A mandatory reason (minimum 3 characters) explaining this credit change is required.',
      cleanReason: ''
    };
  }
  return {
    isValid: true,
    error: null,
    cleanReason: clean
  };
}

/**
 * Validates an entire credit terms update payload.
 *
 * @param {Object} payload
 * @param {number|string} payload.creditLimit
 * @param {number|string} [payload.creditPeriodDays]
 * @param {string} [payload.creditStatus]
 * @param {string} payload.reason
 * @param {string} [payload.creditStatusReason]
 * @returns {{ isValid: boolean, errors: Record<string, string>, cleanPayload: Object }}
 */
export function validateCreditTermsUpdate(payload = {}) {
  const errors = {};

  const limitCheck = validateCreditLimit(payload.creditLimit);
  if (!limitCheck.isValid) {
    errors.creditLimit = limitCheck.error;
  }

  let cleanPeriod = 30;
  if (payload.creditPeriodDays !== undefined && payload.creditPeriodDays !== '') {
    const periodCheck = validateCreditPeriod(payload.creditPeriodDays);
    if (!periodCheck.isValid) {
      errors.creditPeriodDays = periodCheck.error;
    } else {
      cleanPeriod = periodCheck.value;
    }
  }

  let cleanStatus = 'ACTIVE';
  if (payload.creditStatus) {
    const st = String(payload.creditStatus).trim().toUpperCase();
    if (!VALID_CREDIT_STATUSES.includes(st)) {
      errors.creditStatus = `Credit status must be one of: ${VALID_CREDIT_STATUSES.join(', ')}.`;
    } else {
      cleanStatus = st;
    }
  }

  const reasonCheck = validateCreditChangeReason(payload.reason);
  if (!reasonCheck.isValid) {
    errors.reason = reasonCheck.error;
  }

  const isValid = Object.keys(errors).length === 0;

  return {
    isValid,
    errors,
    cleanPayload: isValid
      ? {
          creditLimit: limitCheck.value,
          creditPeriodDays: cleanPeriod,
          creditStatus: cleanStatus,
          reason: reasonCheck.cleanReason,
          creditStatusReason: payload.creditStatusReason ? String(payload.creditStatusReason).trim() : undefined
        }
      : {}
  };
}
