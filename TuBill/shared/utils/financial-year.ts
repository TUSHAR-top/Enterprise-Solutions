export function getFinancialYear(dateStr?: string, startMonth = 4): string {
  const date = dateStr ? new Date(dateStr) : new Date();
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1; // 1-12
  const fyStartYear = month >= startMonth ? year : year - 1;
  const fyEndShort = String((fyStartYear + 1) % 100).padStart(2, '0');
  return `${fyStartYear}-${fyEndShort}`;
}

export function formatInvoiceNumber(prefix: string, financialYear: string, sequence: number): string {
  const cleanPrefix = (prefix || 'TUB').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const seqStr = String(sequence).padStart(4, '0');
  return `${cleanPrefix}/${financialYear}/${seqStr}`;
}
