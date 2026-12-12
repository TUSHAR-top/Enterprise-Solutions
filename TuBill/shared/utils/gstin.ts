import { INDIAN_STATES } from '../constants/india';

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export interface GstinValidationResult {
  valid: boolean;
  error?: string;
  stateCode?: string;
  pan?: string;
}

/**
 * Validates Indian GSTIN format and weighted Mod-36 checksum.
 * Note: Format + checksum validation does not verify active GST portal registration.
 */
export function validateGstin(rawGstin: string): GstinValidationResult {
  const gstin = rawGstin.trim().toUpperCase();
  if (!gstin) {
    return { valid: false, error: 'GSTIN is required' };
  }
  if (gstin.length !== 15) {
    return { valid: false, error: 'GSTIN must be 15 characters' };
  }
  if (!GSTIN_REGEX.test(gstin)) {
    return { valid: false, error: 'Invalid GSTIN format' };
  }

  const stateCode = gstin.slice(0, 2);
  if (!INDIAN_STATES.some((s) => s.code === stateCode)) {
    return { valid: false, error: `Invalid GST state code: ${stateCode}` };
  }

  const expectedCheckChar = computeGstinCheckDigit(gstin.slice(0, 14));
  if (expectedCheckChar !== gstin[14]) {
    return { valid: false, error: 'Invalid GSTIN checksum' };
  }

  return {
    valid: true,
    stateCode,
    pan: gstin.slice(2, 12)
  };
}

export function computeGstinCheckDigit(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARS.indexOf(first14[i]);
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkCodePoint];
}

export function validatePan(rawPan: string): boolean {
  return PAN_REGEX.test(rawPan.trim().toUpperCase());
}
