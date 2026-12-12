import {
  InvoiceItemInput,
  InvoiceItemSnapshot,
  InvoiceType
} from '@tubill/shared';

export interface GstCalculationInput {
  isGstRegistered: boolean;
  invoiceType: InvoiceType;
  sellerStateCode: string;
  placeOfSupplyStateCode: string;
  taxInclusive: boolean;
  invoiceDiscountPaise?: number;
  items: InvoiceItemInput[];
}

export interface GstCalculationResult {
  isInterState: boolean;
  items: InvoiceItemSnapshot[];
  subtotalPaise: number;
  itemDiscountTotalPaise: number;
  invoiceDiscountPaise: number;
  taxableTotalPaise: number;
  cgstTotalPaise: number;
  sgstTotalPaise: number;
  igstTotalPaise: number;
  cessTotalPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

/**
 * Pure integer-paise GST Calculation Engine.
 * Never uses floating-point arithmetic as the source of truth for money totals.
 */
export function calculateGstInvoice(input: GstCalculationInput): GstCalculationResult {
  const applyGst =
    input.isGstRegistered &&
    input.invoiceType !== 'bill_of_supply' &&
    input.invoiceType !== 'non_gst';

  const isInterState = input.sellerStateCode !== input.placeOfSupplyStateCode;
  const invoiceDiscountPaise = Math.max(0, Math.round(input.invoiceDiscountPaise || 0));

  let subtotalPaise = 0;
  let itemDiscountTotalPaise = 0;

  // First pass: compute line base amounts and item discounts
  const preliminary = input.items.map((item) => {
    const qty = Math.max(0, item.quantity);
    const ratePaise = Math.max(0, Math.round(item.ratePaise));
    const lineGrossPaise = Math.round(qty * ratePaise);
    const discountPaise = Math.min(lineGrossPaise, Math.max(0, Math.round(item.discountPaise || 0)));
    const netLinePaise = lineGrossPaise - discountPaise;

    subtotalPaise += lineGrossPaise;
    itemDiscountTotalPaise += discountPaise;

    return {
      item,
      discountPaise,
      netLinePaise,
      gstRate: applyGst ? Math.max(0, item.gstRate) : 0,
      cessRate: applyGst ? Math.max(0, item.cessRate || 0) : 0
    };
  });

  const netBeforeInvoiceDiscount = preliminary.reduce((sum, p) => sum + p.netLinePaise, 0);
  const clampedInvoiceDiscount = Math.min(invoiceDiscountPaise, netBeforeInvoiceDiscount);

  let taxableTotalPaise = 0;
  let cgstTotalPaise = 0;
  let sgstTotalPaise = 0;
  let igstTotalPaise = 0;
  let cessTotalPaise = 0;
  let remainingDiscount = clampedInvoiceDiscount;

  const items: InvoiceItemSnapshot[] = preliminary.map((p, idx) => {
    // Proportionally allocate invoice-level discount across items so GST is accurate per tax slab
    let allocatedInvDiscount = 0;
    if (clampedInvoiceDiscount > 0 && netBeforeInvoiceDiscount > 0) {
      if (idx === preliminary.length - 1) {
        allocatedInvDiscount = remainingDiscount;
      } else {
        allocatedInvDiscount = Math.round(
          (clampedInvoiceDiscount * p.netLinePaise) / netBeforeInvoiceDiscount
        );
        remainingDiscount -= allocatedInvDiscount;
      }
    }

    const effectiveAmountPaise = Math.max(0, p.netLinePaise - allocatedInvDiscount);
    const totalTaxRate = p.gstRate + p.cessRate;

    let taxableValuePaise = effectiveAmountPaise;
    if (input.taxInclusive && totalTaxRate > 0) {
      // Back-calculate taxable value from tax-inclusive price using integer rounding
      taxableValuePaise = Math.round((effectiveAmountPaise * 100) / (100 + totalTaxRate));
    }

    const totalGstPaise = Math.round((taxableValuePaise * p.gstRate) / 100);
    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (isInterState) {
      igstPaise = totalGstPaise;
    } else {
      // Split GST evenly into CGST and SGST; if odd paise, keep exact sum
      cgstPaise = Math.floor(totalGstPaise / 2);
      sgstPaise = totalGstPaise - cgstPaise;
    }

    const cessPaise = Math.round((taxableValuePaise * p.cessRate) / 100);
    const totalPaise = taxableValuePaise + cgstPaise + sgstPaise + igstPaise + cessPaise;

    taxableTotalPaise += taxableValuePaise;
    cgstTotalPaise += cgstPaise;
    sgstTotalPaise += sgstPaise;
    igstTotalPaise += igstPaise;
    cessTotalPaise += cessPaise;

    return {
      ...p.item,
      discountPaise: p.discountPaise,
      taxableValuePaise,
      gstRate: p.gstRate,
      cgstPaise,
      sgstPaise,
      igstPaise,
      cessRate: p.cessRate,
      cessPaise,
      totalPaise
    };
  });

  const rawGrandTotalPaise =
    taxableTotalPaise + cgstTotalPaise + sgstTotalPaise + igstTotalPaise + cessTotalPaise;

  // Standard Indian invoice rounding to nearest Rupee (multiple of 100 paise)
  const roundedGrandTotalPaise = Math.round(rawGrandTotalPaise / 100) * 100;
  const roundOffPaise = roundedGrandTotalPaise - rawGrandTotalPaise;

  return {
    isInterState,
    items,
    subtotalPaise,
    itemDiscountTotalPaise,
    invoiceDiscountPaise: clampedInvoiceDiscount,
    taxableTotalPaise,
    cgstTotalPaise,
    sgstTotalPaise,
    igstTotalPaise,
    cessTotalPaise,
    roundOffPaise,
    grandTotalPaise: roundedGrandTotalPaise
  };
}
