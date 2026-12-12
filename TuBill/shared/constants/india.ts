export interface IndianState {
  code: string;
  name: string;
  tin: string;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu & Kashmir', tin: '01' },
  { code: '02', name: 'Himachal Pradesh', tin: '02' },
  { code: '03', name: 'Punjab', tin: '03' },
  { code: '04', name: 'Chandigarh', tin: '04' },
  { code: '05', name: 'Uttarakhand', tin: '05' },
  { code: '06', name: 'Haryana', tin: '06' },
  { code: '07', name: 'Delhi', tin: '07' },
  { code: '08', name: 'Rajasthan', tin: '08' },
  { code: '09', name: 'Uttar Pradesh', tin: '09' },
  { code: '10', name: 'Bihar', tin: '10' },
  { code: '11', name: 'Sikkim', tin: '11' },
  { code: '12', name: 'Arunachal Pradesh', tin: '12' },
  { code: '13', name: 'Nagaland', tin: '13' },
  { code: '14', name: 'Manipur', tin: '14' },
  { code: '15', name: 'Mizoram', tin: '15' },
  { code: '16', name: 'Tripura', tin: '16' },
  { code: '17', name: 'Meghalaya', tin: '17' },
  { code: '18', name: 'Assam', tin: '18' },
  { code: '19', name: 'West Bengal', tin: '19' },
  { code: '20', name: 'Jharkhand', tin: '20' },
  { code: '21', name: 'Odisha', tin: '21' },
  { code: '22', name: 'Chhattisgarh', tin: '22' },
  { code: '23', name: 'Madhya Pradesh', tin: '23' },
  { code: '24', name: 'Gujarat', tin: '24' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu', tin: '26' },
  { code: '27', name: 'Maharashtra', tin: '27' },
  { code: '29', name: 'Karnataka', tin: '29' },
  { code: '30', name: 'Goa', tin: '30' },
  { code: '31', name: 'Lakshadweep', tin: '31' },
  { code: '32', name: 'Kerala', tin: '32' },
  { code: '33', name: 'Tamil Nadu', tin: '33' },
  { code: '34', name: 'Puducherry', tin: '34' },
  { code: '35', name: 'Andaman & Nicobar Islands', tin: '35' },
  { code: '36', name: 'Telangana', tin: '36' },
  { code: '37', name: 'Andhra Pradesh', tin: '37' },
  { code: '38', name: 'Ladakh', tin: '38' },
  { code: '97', name: 'Other Territory', tin: '97' }
];

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

export const UNITS_OF_MEASUREMENT = [
  'PCS',
  'NOS',
  'KG',
  'GM',
  'LTR',
  'ML',
  'BOX',
  'PKT',
  'BAG',
  'MTR',
  'FT',
  'SET',
  'PAIR',
  'DOZ',
  'HRS',
  'SRV'
] as const;

export const PAYMENT_MODES = [
  'cash',
  'upi',
  'card',
  'bank_transfer',
  'cheque',
  'credit',
  'other'
] as const;

export const BUSINESS_TYPES = [
  'retail',
  'wholesale',
  'distributor',
  'trader',
  'manufacturer',
  'service',
  'freelancer',
  'other'
] as const;

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity & Utilities',
  'Salaries & Wages',
  'Transport & Freight',
  'Packaging',
  'Marketing & Advertising',
  'Office Supplies',
  'Repairs & Maintenance',
  'Internet & Phone',
  'Bank Charges',
  'Miscellaneous'
] as const;

export function getStateByCode(code: string): IndianState | undefined {
  return INDIAN_STATES.find((s) => s.code === code);
}
