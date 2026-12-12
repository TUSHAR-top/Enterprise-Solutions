import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { DashboardSummary, formatINR } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <div>
          <h1 class="tb-page-title">{{ 'nav.dashboard' | t }}</h1>
        </div>
        <div class="dash-filters">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-select [(ngModel)]="range" (selectionChange)="load()">
              <mat-option value="today">Today</mat-option>
              <mat-option value="yesterday">Yesterday</mat-option>
              <mat-option value="7d">Last 7 Days</mat-option>
              <mat-option value="30d">Last 30 Days</mat-option>
              <mat-option value="month">This Month</mat-option>
              <mat-option value="prev_month">Previous Month</mat-option>
              <mat-option value="custom">Custom Range</mat-option>
            </mat-select>
          </mat-form-field>
          @if (range === 'custom') {
            <input type="date" [(ngModel)]="fromDate" class="date-input" />
            <input type="date" [(ngModel)]="toDate" class="date-input" />
            <button mat-stroked-button (click)="load()">Apply</button>
          }
          <button mat-flat-button color="primary" routerLink="/sales">
            <mat-icon>add</mat-icon> New Bill
          </button>
        </div>
      </div>

      @if (loading()) {
        <div class="tb-card tb-empty">{{ 'common.loading' | t }}</div>
      } @else {
        @if (data(); as d) {
        <div class="tb-grid-kpi">
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.salesToday' | t }}</span>
            <strong class="kpi-val">{{ inr(d.totalSalesTodayPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.salesMonth' | t }}</span>
            <strong class="kpi-val">{{ inr(d.totalSalesMonthPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.purchases' | t }}</span>
            <strong class="kpi-val">{{ inr(d.totalPurchasesPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.receivables' | t }}</span>
            <strong class="kpi-val warn">{{ inr(d.outstandingReceivablesPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.payables' | t }}</span>
            <strong class="kpi-val danger">{{ inr(d.outstandingPayablesPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.expenses' | t }}</span>
            <strong class="kpi-val">{{ inr(d.totalExpensesPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.grossProfit' | t }}</span>
            <strong class="kpi-val success">{{ inr(d.estimatedGrossProfitPaise) }}</strong>
          </div>
          <div class="tb-card kpi">
            <span class="kpi-label">{{ 'dash.lowStock' | t }}</span>
            <strong class="kpi-val">{{ d.lowStockCount }} / {{ d.totalProducts }}</strong>
          </div>
        </div>

        <div class="dash-grid-2">
          <!-- Sales Trend -->
          <div class="tb-card">
            <h3>Sales Trend</h3>
            @if (d.salesTrend.length === 0) {
              <div class="tb-empty">No finalized sales in this period yet.</div>
            } @else {
              <div class="trend-bars">
                @for (pt of d.salesTrend; track pt.date) {
                  <div class="trend-row">
                    <span class="trend-date">{{ pt.date }}</span>
                    <div class="trend-bar-bg">
                      <div class="trend-bar-fill" [style.width.%]="barWidth(pt.totalPaise, d.salesTrend)"></div>
                    </div>
                    <span class="trend-amt">{{ inr(pt.totalPaise) }}</span>
                  </div>
                }
              </div>
            }
          </div>

          <!-- Top Products & Payment Modes -->
          <div class="tb-card">
            <h3>Top Selling Products</h3>
            @if (d.topProducts.length === 0) {
              <div class="tb-empty">Create your first invoice to see top products.</div>
            } @else {
              <table class="tb-table">
                <thead><tr><th>Product</th><th>Qty</th><th>Revenue</th></tr></thead>
                <tbody>
                  @for (tp of d.topProducts; track tp.productName) {
                    <tr>
                      <td>{{ tp.productName }}</td>
                      <td>{{ tp.quantity }}</td>
                      <td>{{ inr(tp.revenuePaise) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }

            <h3 style="margin-top: 20px;">Payment Modes</h3>
            <div class="mode-chips">
              @for (pm of d.paymentModeBreakdown; track pm.mode) {
                <span class="tb-badge tb-badge-info">{{ pm.mode | uppercase }}: {{ inr(pm.totalPaise) }}</span>
              }
              @if (d.paymentModeBreakdown.length === 0) {
                <span style="color: #64748b; font-size: 0.85rem;">No payments recorded yet.</span>
              }
            </div>
          </div>
        </div>

        <!-- Recent Invoices -->
        <div class="tb-card" style="margin-top: 16px;">
          <div class="tb-page-header" style="margin-bottom: 10px;">
            <h3 style="margin: 0;">Recent Invoices</h3>
            <a routerLink="/invoices" mat-button color="primary">View All</a>
          </div>
          @if (d.recentInvoices.length === 0) {
            <div class="tb-empty">
              Welcome to TuBill! Start by adding products or creating your first bill.
            </div>
          } @else {
            <div class="tb-table-wrap">
              <table class="tb-table">
                <thead>
                  <tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Status</th><th>Total</th><th>Due</th></tr>
                </thead>
                <tbody>
                  @for (inv of d.recentInvoices; track inv.id) {
                    <tr>
                      <td>{{ inv.invoiceNumber || 'DRAFT' }}</td>
                      <td>{{ inv.invoiceDate }}</td>
                      <td>{{ inv.customerName }}</td>
                      <td>
                        <span class="tb-badge" [ngClass]="inv.status === 'finalized' ? 'tb-badge-success' : 'tb-badge-warn'">
                          {{ inv.status | uppercase }}
                        </span>
                      </td>
                      <td>{{ inr(inv.grandTotalPaise) }}</td>
                      <td>{{ inr(inv.balanceDuePaise) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
        }
      }
    </div>
  `,
  styles: [`
    .dash-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
    .date-input { padding: 8px; border: 1px solid #cbd5e1; border-radius: 6px; }
    .kpi { display: flex; flex-direction: column; gap: 6px; }
    .kpi-label { font-size: 0.8rem; color: #64748b; font-weight: 500; }
    .kpi-val { font-size: 1.35rem; font-weight: 700; }
    .kpi-val.success { color: #16a34a; }
    .kpi-val.warn { color: #d97706; }
    .kpi-val.danger { color: #dc2626; }
    .dash-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
    .trend-bars { display: flex; flex-direction: column; gap: 8px; }
    .trend-row { display: grid; grid-template-columns: 95px 1fr 90px; align-items: center; gap: 8px; font-size: 0.85rem; }
    .trend-bar-bg { background: #e2e8f0; height: 10px; border-radius: 999px; overflow: hidden; }
    .trend-bar-fill { background: #2563eb; height: 100%; border-radius: 999px; }
    .trend-amt { text-align: right; font-weight: 600; }
    .mode-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  `]
})
export class DashboardComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly loading = signal(true);
  readonly data = signal<DashboardSummary | null>(null);

  range = '30d';
  fromDate = '';
  toDate = '';

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      const qs =
        this.range === 'custom'
          ? `?range=custom&from=${this.fromDate}&to=${this.toDate}`
          : `?range=${this.range}`;
      const res = await this.api.get<DashboardSummary>(`/dashboard${qs}`);
      this.data.set(res);
    } finally {
      this.loading.set(false);
    }
  }

  inr(paise: number): string {
    return formatINR(paise);
  }

  barWidth(val: number, all: Array<{ totalPaise: number }>): number {
    const max = Math.max(...all.map((a) => a.totalPaise), 1);
    return Math.round((val / max) * 100);
  }
}
