import { GST_STATE_CODES } from '../constants/gstConstants.js';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export const validateGSTIN = (gstin) => {
  if (!gstin) return { isValid: false, message: 'GSTIN is required' };
  
  const cleanGSTIN = gstin.trim().toUpperCase();
  if (cleanGSTIN.length !== 15) {
    return { isValid: false, message: 'GSTIN must be exactly 15 characters long' };
  }

  if (!GSTIN_REGEX.test(cleanGSTIN)) {
    return { isValid: false, message: 'Invalid GSTIN format' };
  }

  const stateCode = cleanGSTIN.substring(0, 2);
  const stateName = GST_STATE_CODES[stateCode];

  if (!stateName) {
    return { isValid: false, message: `Invalid GST state code: ${stateCode}` };
  }

  const pan = cleanGSTIN.substring(2, 12);

  return {
    isValid: true,
    gstin: cleanGSTIN,
    stateCode,
    stateName,
    pan
  };
};

export const getStateNameFromCode = (code) => {
  const padded = String(code).padStart(2, '0');
  return GST_STATE_CODES[padded] || 'Unknown State';
};
