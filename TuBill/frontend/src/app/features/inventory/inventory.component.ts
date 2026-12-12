import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { InventoryMovement, Product, formatINR } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.inventory' | t }}</h1>
        <button mat-stroked-button (click)="exportMovements()">{{ 'common.exportCsv' | t }}</button>
      </div>

      <div class="tb-grid-kpi">
        <div class="tb-card">
          <div class="muted">Total Inventory Valuation (Cost)</div>
          <strong style="font-size: 1.4rem;">{{ inr(totalValuationPaise()) }}</strong>
        </div>
        <div class="tb-card">
          <div class="muted">Low Stock Alerts</div>
          <strong style="font-size: 1.4rem; color: #dc2626;">{{ lowStock().length }}</strong>
        </div>
      </div>

      <!-- Manual Stock Adjustment -->
      <div class="tb-card" style="margin-bottom: 16px;">
        <h3>Stock Adjustment</h3>
        <div class="adj-row">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" style="min-width: 220px;">
            <mat-label>Product</mat-label>
            <mat-select [(ngModel)]="adjProductId">
              @for (p of products(); track p.id) {
                <mat-option [value]="p.id">{{ p.name }} (Stock: {{ p.currentStock }})</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Type</mat-label>
            <mat-select [(ngModel)]="adjType">
              <mat-option value="adjustment_in">Stock In (+)</mat-option>
              <mat-option value="adjustment_out">Stock Out (-)</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" style="width: 120px;">
            <mat-label>Qty</mat-label>
            <input matInput type="number" [(ngModel)]="adjQty" min="1" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" style="flex: 1;">
            <mat-label>Reason / Notes</mat-label>
            <input matInput [(ngModel)]="adjNotes" />
          </mat-form-field>
          <button mat-flat-button color="primary" (click)="adjust()">Apply</button>
        </div>
      </div>

      <!-- Ledger -->
      <div class="tb-card">
        <h3>Stock Movement Ledger</h3>
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead>
              <tr><th>Date</th><th>Product</th><th>Type</th><th>Delta</th><th>Balance</th><th>Reference</th><th>Notes</th></tr>
            </thead>
            <tbody>
              @for (m of movements(); track m.id) {
                <tr>
                  <td>{{ m.createdAt | date:'short' }}</td>
                  <td>{{ m.productName }}</td>
                  <td><span class="tb-badge tb-badge-info">{{ m.type }}</span></td>
                  <td [style.color]="m.quantityDelta >= 0 ? '#16a34a' : '#dc2626'">
                    {{ m.quantityDelta >= 0 ? '+' + m.quantityDelta : m.quantityDelta }}
                  </td>
                  <td><strong>{{ m.balanceAfter }}</strong></td>
                  <td>{{ m.referenceNumber || m.referenceType || '-' }}</td>
                  <td>{{ m.notes || '-' }}</td>
                </tr>
              }
              @if (movements().length === 0) {
                <tr><td colspan="7" class="tb-empty">No stock movements recorded yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .adj-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .muted { font-size: 0.82rem; color: #64748b; }
  `]
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly csv = inject(CsvService);
  private readonly snack = inject(MatSnackBar);

  readonly products = signal<Product[]>([]);
  readonly lowStock = signal<Product[]>([]);
  readonly movements = signal<InventoryMovement[]>([]);
  readonly totalValuationPaise = signal(0);

  adjProductId = '';
  adjType: 'adjustment_in' | 'adjustment_out' = 'adjustment_in';
  adjQty = 1;
  adjNotes = '';

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const [prods, low, movs] = await Promise.all([
      this.api.get<Product[]>('/products'),
      this.api.get<Product[]>('/inventory/low-stock'),
      this.api.get<InventoryMovement[]>('/inventory/movements')
    ]);
    this.products.set(prods);
    this.lowStock.set(low);
    this.movements.set(movs);
    this.totalValuationPaise.set(
      prods.reduce((s, p) => s + Math.round(p.currentStock * p.purchasePricePaise), 0)
    );
  }

  async adjust(): Promise<void> {
    if (!this.adjProductId || this.adjQty <= 0) return;
    try {
      await this.api.post('/inventory/adjust', {
        productId: this.adjProductId,
        type: this.adjType,
        quantity: Number(this.adjQty),
        notes: this.adjNotes
      });
      this.snack.open('Stock adjusted', 'OK', { duration: 2500 });
      this.adjNotes = '';
      await this.load();
    } catch (e: any) {
      this.snack.open(e?.message || 'Adjustment failed', 'Close', { duration: 3500 });
    }
  }

  exportMovements(): void {
    this.csv.exportCsv(
      'tubill-stock-movements.csv',
      ['Date', 'Product', 'Type', 'Delta', 'BalanceAfter', 'Reference', 'Notes'],
      this.movements().map((m) => [
        m.createdAt,
        m.productName,
        m.type,
        m.quantityDelta,
        m.balanceAfter,
        m.referenceNumber || '',
        m.notes || ''
      ])
    );
  }

  inr(paise: number): string {
    return formatINR(paise);
  }
}
