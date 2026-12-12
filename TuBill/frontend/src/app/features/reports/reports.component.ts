import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { formatINR, fromPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.reports' | t }}</h1>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <input type="date" [(ngModel)]="fromDate" class="date-in" />
          <input type="date" [(ngModel)]="toDate" class="date-in" />
          <button mat-flat-button color="primary" (click)="load()">Run Report</button>
          <button mat-stroked-button (click)="exportGstCsv()">Export GST CSV</button>
        </div>
      </div>

      @if (report(); as r) {
        <div class="tb-grid-kpi">
          <div class="tb-card"><div>Sales ({{ r.salesCount }})</div><strong>{{ inr(r.salesTotalPaise) }}</strong></div>
          <div class="tb-card"><div>Purchases ({{ r.purchasesCount }})</div><strong>{{ inr(r.purchasesTotalPaise) }}</strong></div>
          <div class="tb-card"><div>Expenses</div><strong>{{ inr(r.expensesTotalPaise) }}</strong></div>
          <div class="tb-card"><div>Stock Valuation</div><strong>{{ inr(r.stockValuationPaise) }}</strong></div>
          <div class="tb-card"><div>Net Cash Flow</div><strong>{{ inr(r.cashFlow.netPaise) }}</strong></div>
        </div>

        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>GST Summary (Not an official GST filing; for accounting preparation)</h3>
          <div class="tb-table-wrap">
            <table class="tb-table">
              <thead><tr><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Cess</th><th>Total Sales</th></tr></thead>
              <tbody>
                <tr>
                  <td>{{ inr(r.gstSummary.taxablePaise) }}</td>
                  <td>{{ inr(r.gstSummary.cgstPaise) }}</td>
                  <td>{{ inr(r.gstSummary.sgstPaise) }}</td>
                  <td>{{ inr(r.gstSummary.igstPaise) }}</td>
                  <td>{{ inr(r.gstSummary.cessPaise) }}</td>
                  <td><strong>{{ inr(r.gstSummary.totalPaise) }}</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>HSN-wise Sales Summary</h3>
          <div class="tb-table-wrap">
            <table class="tb-table">
              <thead><tr><th>HSN/SAC</th><th>Qty</th><th>Taxable Value</th><th>Total Tax</th><th>Total Amount</th></tr></thead>
              <tbody>
                @for (h of r.hsnSummary; track h.hsnCode) {
                  <tr>
                    <td>{{ h.hsnCode }}</td>
                    <td>{{ h.quantity }}</td>
                    <td>{{ inr(h.taxablePaise) }}</td>
                    <td>{{ inr(h.taxPaise) }}</td>
                    <td>{{ inr(h.totalPaise) }}</td>
                  </tr>
                }
                @if (r.hsnSummary.length === 0) {
                  <tr><td colspan="5" class="tb-empty">No HSN sales data in selected period.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="grid-2">
          <div class="tb-card">
            <h3>Customer Outstandings</h3>
            @for (c of r.customerOutstandings; track c.id) {
              <div class="row-line"><span>{{ c.name }} ({{ c.mobile }})</span><strong>{{ inr(c.outstandingBalancePaise) }}</strong></div>
            }
            @if (r.customerOutstandings.length === 0) { <div class="muted">No customer dues.</div> }
          </div>
          <div class="tb-card">
            <h3>Supplier Payables</h3>
            @for (s of r.supplierOutstandings; track s.id) {
              <div class="row-line"><span>{{ s.name }} ({{ s.mobile }})</span><strong>{{ inr(s.outstandingPayablePaise) }}</strong></div>
            }
            @if (r.supplierOutstandings.length === 0) { <div class="muted">No supplier dues.</div> }
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    .date-in { padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; }
    .row-line { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #e2e8f0; }
    .muted { color: #64748b; font-size: 0.85rem; }
  `]
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly csv = inject(CsvService);

  readonly report = signal<any | null>(null);
  fromDate = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  toDate = new Date().toISOString().slice(0, 10);

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    this.report.set(await this.api.get(`/reports/summary?from=${this.fromDate}&to=${this.toDate}`));
  }

  exportGstCsv(): void {
    const r = this.report();
    if (!r) return;
    this.csv.exportCsv(
      `tubill-gst-report-${this.fromDate}-to-${this.toDate}.csv`,
      ['InvoiceNo', 'Date', 'Customer', 'GSTIN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
      r.salesInvoices.map((i: any) => [
        i.invoiceNumber,
        i.invoiceDate,
        i.customerName,
        i.customerGstin || '',
        fromPaise(i.taxableTotalPaise),
        fromPaise(i.cgstTotalPaise),
        fromPaise(i.sgstTotalPaise),
        fromPaise(i.igstTotalPaise),
        fromPaise(i.grandTotalPaise)
      ])
    );
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
