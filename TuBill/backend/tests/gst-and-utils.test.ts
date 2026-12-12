import { describe, expect, it } from 'vitest';
import {
  amountInWordsINR,
  formatInvoiceNumber,
  getFinancialYear,
  toPaise,
  validateGstin
} from '@tubill/shared';
import { calculateGstInvoice } from '../src/services/gst.service';

describe('GSTIN Validator & Shared Utilities', () => {
  it('validates a valid GSTIN checksum and extracts state & PAN', () => {
    // 27AAPFU0939F1ZV is a well-known valid format+checksum test GSTIN
    const res = validateGstin('27AAPFU0939F1ZV');
    expect(res.valid).toBe(true);
    expect(res.stateCode).toBe('27');
    expect(res.pan).toBe('AAPFU0939F');
  });

  it('rejects GSTIN with invalid checksum or length', () => {
    expect(validateGstin('27AAPFU0939F1ZA').valid).toBe(false);
    expect(validateGstin('27AAPFU0939F1').valid).toBe(false);
  });

  it('computes Indian Financial Year and formats invoice number', () => {
    expect(getFinancialYear('2026-04-01')).toBe('2026-27');
    expect(getFinancialYear('2027-03-31')).toBe('2026-27');
    expect(formatInvoiceNumber('tub', '2026-27', 1)).toBe('TUB/2026-27/0001');
  });

  it('converts paise to Indian Rupee words', () => {
    expect(amountInWordsINR(118000)).toBe('One Thousand One Hundred Eighty Rupees Only');
    expect(amountInWordsINR(10050)).toBe('One Hundred Rupees and Fifty Paise Only');
  });
});

describe('GST Calculation Engine (Integer Paise)', () => {
  it('calculates intra-state CGST + SGST accurately (1000 @ 18% -> 90 + 90 = 1180)', () => {
    const res = calculateGstInvoice({
      isGstRegistered: true,
      invoiceType: 'tax_invoice',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      taxInclusive: false,
      items: [
        {
          productName: 'LED Bulb',
          unit: 'PCS',
          quantity: 1,
          ratePaise: toPaise(1000),
          gstRate: 18
        }
      ]
    });

    expect(res.isInterState).toBe(false);
    expect(res.taxableTotalPaise).toBe(100000);
    expect(res.cgstTotalPaise).toBe(9000);
    expect(res.sgstTotalPaise).toBe(9000);
    expect(res.igstTotalPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(118000);
  });

  it('calculates inter-state IGST accurately (1000 @ 18% -> 180 = 1180)', () => {
    const res = calculateGstInvoice({
      isGstRegistered: true,
      invoiceType: 'tax_invoice',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '29',
      taxInclusive: false,
      items: [
        {
          productName: 'LED Bulb',
          unit: 'PCS',
          quantity: 1,
          ratePaise: toPaise(1000),
          gstRate: 18
        }
      ]
    });

    expect(res.isInterState).toBe(true);
    expect(res.cgstTotalPaise).toBe(0);
    expect(res.sgstTotalPaise).toBe(0);
    expect(res.igstTotalPaise).toBe(18000);
    expect(res.grandTotalPaise).toBe(118000);
  });

  it('handles tax-inclusive pricing and cess accurately', () => {
    const res = calculateGstInvoice({
      isGstRegistered: true,
      invoiceType: 'tax_invoice',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      taxInclusive: true,
      items: [
        {
          productName: 'Beverage',
          unit: 'PCS',
          quantity: 1,
          ratePaise: toPaise(118),
          gstRate: 18,
          cessRate: 0
        }
      ]
    });

    expect(res.taxableTotalPaise).toBe(10000);
    expect(res.cgstTotalPaise).toBe(900);
    expect(res.sgstTotalPaise).toBe(900);
    expect(res.grandTotalPaise).toBe(11800);
  });

  it('applies item-level and invoice-level discounts and strips GST for non-GST business', () => {
    const res = calculateGstInvoice({
      isGstRegistered: false,
      invoiceType: 'non_gst',
      sellerStateCode: '27',
      placeOfSupplyStateCode: '27',
      taxInclusive: false,
      invoiceDiscountPaise: toPaise(50),
      items: [
        {
          productName: 'Notebook',
          unit: 'PCS',
          quantity: 2,
          ratePaise: toPaise(100),
          discountPaise: toPaise(20),
          gstRate: 12
        }
      ]
    });

    expect(res.taxableTotalPaise).toBe(13000);
    expect(res.cgstTotalPaise).toBe(0);
    expect(res.sgstTotalPaise).toBe(0);
    expect(res.grandTotalPaise).toBe(13000);
  });
});
