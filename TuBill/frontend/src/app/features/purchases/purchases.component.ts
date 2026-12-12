import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Product, Purchase, Supplier, formatINR, fromPaise, toPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-purchases',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.purchases' | t }}</h1>
        <button mat-flat-button color="primary" (click)="showForm.set(!showForm())">
          <mat-icon>add</mat-icon> Record Purchase
        </button>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>New Purchase Entry</h3>
          <div class="grid-form">
            <mat-form-field appearance="outline">
              <mat-label>Supplier *</mat-label>
              <mat-select [(ngModel)]="supplierId">
                @for (s of suppliers(); track s.id) { <mat-option [value]="s.id">{{ s.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Supplier Invoice # *</mat-label>
              <input matInput [(ngModel)]="supplierInvoiceNumber" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Product *</mat-label>
              <mat-select [(ngModel)]="selectedProductId" (selectionChange)="onProdSelect()">
                @for (p of products(); track p.id) { <mat-option [value]="p.id">{{ p.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Quantity *</mat-label>
              <input matInput type="number" [(ngModel)]="qty" min="1" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Purchase Rate (₹) *</mat-label>
              <input matInput type="number" [(ngModel)]="rateRupees" min="0" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Amount Paid (₹)</mat-label>
              <input matInput type="number" [(ngModel)]="paidRupees" min="0" />
            </mat-form-field>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
            <mat-checkbox [(ngModel)]="isInterState">Inter-State Purchase (IGST)</mat-checkbox>
            <button mat-flat-button color="primary" (click)="save()">Save Purchase & Update Stock</button>
          </div>
        </div>
      }

      <div class="tb-card">
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead><tr><th>Date</th><th>Supplier Inv #</th><th>Supplier</th><th>Total</th><th>Paid</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>
              @for (p of purchases(); track p.id) {
                <tr>
                  <td>{{ p.purchaseDate }}</td>
                  <td><strong>{{ p.supplierInvoiceNumber }}</strong></td>
                  <td>{{ p.supplierName }}</td>
                  <td>{{ inr(p.grandTotalPaise) }}</td>
                  <td>{{ inr(p.amountPaidPaise) }}</td>
                  <td>{{ inr(p.balanceDuePaise) }}</td>
                  <td><span class="tb-badge tb-badge-info">{{ p.paymentStatus | uppercase }}</span></td>
                </tr>
              }
              @if (purchases().length === 0) {
                <tr><td colspan="7" class="tb-empty">No purchases recorded yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .grid-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
  `]
})
export class PurchasesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);

  readonly purchases = signal<Purchase[]>([]);
  readonly suppliers = signal<Supplier[]>([]);
  readonly products = signal<Product[]>([]);
  readonly showForm = signal(false);

  supplierId = '';
  supplierInvoiceNumber = '';
  selectedProductId = '';
  qty = 1;
  rateRupees = 0;
  paidRupees = 0;
  isInterState = false;

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const [pur, sup, prod] = await Promise.all([
      this.api.get<Purchase[]>('/purchases'),
      this.api.get<Supplier[]>('/suppliers'),
      this.api.get<Product[]>('/products')
    ]);
    this.purchases.set(pur);
    this.suppliers.set(sup);
    this.products.set(prod);
  }

  onProdSelect(): void {
    const p = this.products().find((x) => x.id === this.selectedProductId);
    if (p) this.rateRupees = fromPaise(p.purchasePricePaise);
  }

  async save(): Promise<void> {
    const prod = this.products().find((x) => x.id === this.selectedProductId);
    if (!this.supplierId || !this.supplierInvoiceNumber || !prod) return;

    await this.api.post(
      '/purchases',
      {
        supplierId: this.supplierId,
        supplierInvoiceNumber: this.supplierInvoiceNumber,
        isInterState: this.isInterState,
        amountPaidPaise: toPaise(Number(this.paidRupees || 0)),
        items: [
          {
            productId: prod.id,
            productName: prod.name,
            hsnCode: prod.hsnCode,
            unit: prod.unit,
            quantity: Number(this.qty),
            ratePaise: toPaise(Number(this.rateRupees)),
            gstRate: prod.gstRate
          }
        ]
      },
      crypto.randomUUID()
    );
    this.showForm.set(false);
    this.snack.open('Purchase recorded & stock updated!', 'OK', { duration: 2500 });
    await this.load();
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
