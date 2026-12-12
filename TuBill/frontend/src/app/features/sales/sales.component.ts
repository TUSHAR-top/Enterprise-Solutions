import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
  Customer,
  INDIAN_STATES,
  Invoice,
  InvoiceType,
  PAYMENT_MODES,
  PaymentMode,
  Product,
  formatINR,
  fromPaise,
  toPaise
} from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { offlineDb } from '../../core/services/offline-db.service';
import { PdfService } from '../../core/services/pdf.service';
import { SyncService } from '../../core/services/sync.service';

interface CartLine {
  productId?: string;
  productName: string;
  hsnCode?: string;
  unit: string;
  quantity: number;
  rateRupees: number;
  discountRupees: number;
  gstRate: number;
  cessRate: number;
}

@Component({
  selector: 'app-sales',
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
        <h1 class="tb-page-title">{{ 'nav.sales' | t }}</h1>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Invoice Type</mat-label>
            <mat-select [(ngModel)]="invoiceType" (selectionChange)="recalculate()">
              <mat-option value="tax_invoice">Tax Invoice</mat-option>
              <mat-option value="bill_of_supply">Bill of Supply</mat-option>
              <mat-option value="non_gst">Non-GST Invoice</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Place of Supply</mat-label>
            <mat-select [(ngModel)]="placeOfSupplyStateCode" (selectionChange)="recalculate()">
              @for (s of states; track s.code) {
                <mat-option [value]="s.code">{{ s.code }} - {{ s.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        </div>
      </div>

      <div class="pos-grid">
        <!-- Left: Product Catalog & Cart -->
        <div class="pos-left">
          <div class="tb-card" style="margin-bottom: 14px;">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" style="width: 100%;">
              <mat-label>Search Product / Scan Barcode / SKU</mat-label>
              <input matInput [(ngModel)]="productSearch" placeholder="Type product name or barcode..." />
            </mat-form-field>

            <div class="prod-chips">
              @for (p of filteredProducts(); track p.id) {
                <button type="button" class="prod-chip" (click)="addToCart(p)">
                  <div class="pc-name">{{ p.name }}</div>
                  <div class="pc-meta">{{ inr(p.sellingPricePaise) }} • Stock: {{ p.currentStock }}</div>
                </button>
              }
              @if (filteredProducts().length === 0) {
                <div class="muted">No matching products. Add products in Products tab or add a custom item below.</div>
              }
            </div>
          </div>

          <div class="tb-card">
            <div class="tb-page-header" style="margin-bottom: 10px;">
              <h3 style="margin:0;">Cart Items ({{ cart().length }})</h3>
              <mat-checkbox [(ngModel)]="taxInclusive" (change)="recalculate()">Tax Inclusive</mat-checkbox>
            </div>

            <div class="tb-table-wrap">
              <table class="tb-table">
                <thead><tr><th>Item</th><th>Qty</th><th>Rate (₹)</th><th>Disc (₹)</th><th>GST%</th><th></th></tr></thead>
                <tbody>
                  @for (line of cart(); track $index) {
                    <tr>
                      <td>
                        <strong>{{ line.productName }}</strong>
                        <div class="muted">{{ line.unit }} {{ line.hsnCode ? '• HSN ' + line.hsnCode : '' }}</div>
                      </td>
                      <td><input type="number" [(ngModel)]="line.quantity" min="0.01" (ngModelChange)="recalculate()" class="num-in" /></td>
                      <td><input type="number" [(ngModel)]="line.rateRupees" min="0" (ngModelChange)="recalculate()" class="num-in" /></td>
                      <td><input type="number" [(ngModel)]="line.discountRupees" min="0" (ngModelChange)="recalculate()" class="num-in" /></td>
                      <td>{{ line.gstRate }}%</td>
                      <td><button mat-icon-button color="warn" (click)="removeLine($index)"><mat-icon>close</mat-icon></button></td>
                    </tr>
                  }
                  @if (cart().length === 0) {
                    <tr><td colspan="6" class="tb-empty">Tap any product above to add to bill.</td></tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <!-- Right: Customer, Totals & Split Payment -->
        <div class="pos-right">
          <div class="tb-card" style="margin-bottom: 14px;">
            <h3>Customer</h3>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" style="width:100%; margin-bottom:10px;">
              <mat-label>Select Customer</mat-label>
              <mat-select [(ngModel)]="selectedCustomerId" (selectionChange)="onCustomerChange()">
                <mat-option value="">Walk-in Customer</mat-option>
                @for (c of customers(); track c.id) {
                  <mat-option [value]="c.id">{{ c.name }} ({{ c.mobile }})</mat-option>
                }
              </mat-select>
            </mat-form-field>

            @if (!selectedCustomerId) {
              <div class="walkin-row">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Customer Name</mat-label>
                  <input matInput [(ngModel)]="walkInName" />
                </mat-form-field>
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>Mobile</mat-label>
                  <input matInput [(ngModel)]="walkInMobile" />
                </mat-form-field>
              </div>
            }
          </div>

          <div class="tb-card" style="margin-bottom: 14px;">
            <h3>Summary</h3>
            <div class="sum-row"><span>Taxable Value</span><span>{{ inr(calcResult().taxableTotalPaise) }}</span></div>
            @if (calcResult().isInterState) {
              <div class="sum-row"><span>IGST</span><span>{{ inr(calcResult().igstTotalPaise) }}</span></div>
            } @else {
              <div class="sum-row"><span>CGST</span><span>{{ inr(calcResult().cgstTotalPaise) }}</span></div>
              <div class="sum-row"><span>SGST</span><span>{{ inr(calcResult().sgstTotalPaise) }}</span></div>
            }
            <div class="sum-row">
              <span>Invoice Discount (₹)</span>
              <input type="number" [(ngModel)]="invoiceDiscountRupees" min="0" (ngModelChange)="recalculate()" class="num-in" />
            </div>
            <div class="sum-row grand">
              <strong>Grand Total</strong>
              <strong>{{ inr(calcResult().grandTotalPaise) }}</strong>
            </div>

            <!-- Split Payments -->
            <div style="margin-top: 14px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
              <div class="tb-page-header" style="margin-bottom: 8px;">
                <strong>Payment Splits</strong>
                <button mat-button color="primary" (click)="addSplit()">+ Split</button>
              </div>
              @for (sp of splits(); track $index) {
                <div class="split-row">
                  <select [(ngModel)]="sp.mode" class="sel-in">
                    @for (m of paymentModes; track m) { <option [value]="m">{{ m | uppercase }}</option> }
                  </select>
                  <input type="number" [(ngModel)]="sp.amountRupees" min="0" class="num-in" style="flex:1;" />
                  <button mat-icon-button color="warn" (click)="removeSplit($index)"><mat-icon>delete</mat-icon></button>
                </div>
              }
            </div>

            <div class="bill-actions">
              @if (sync.isOnline()) {
                <button mat-stroked-button (click)="submit(false)" [disabled]="saving() || cart().length === 0">
                  {{ 'billing.saveDraft' | t }}
                </button>
                <button mat-flat-button color="primary" (click)="submit(true)" [disabled]="saving() || cart().length === 0">
                  {{ 'billing.finalize' | t }}
                </button>
              } @else {
                <button mat-flat-button color="accent" (click)="saveOffline()" [disabled]="cart().length === 0">
                  {{ 'billing.saveOffline' | t }}
                </button>
              }
            </div>
          </div>

          @if (lastInvoice(); as inv) {
            <div class="tb-card" style="border-color: #16a34a;">
              <h3 style="color:#16a34a; margin-top:0;">Invoice Ready: {{ inv.invoiceNumber || 'DRAFT' }}</h3>
              <div style="display:flex; flex-wrap:wrap; gap:8px;">
                <button mat-flat-button color="primary" (click)="pdf.downloadInvoice(inv)">{{ 'billing.downloadPdf' | t }}</button>
                <button mat-stroked-button (click)="pdf.printInvoice(inv)">{{ 'billing.print' | t }}</button>
                <button mat-stroked-button (click)="shareWhatsapp(inv)">{{ 'billing.shareWhatsapp' | t }}</button>
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    .pos-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; }
    .prod-chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px; margin-top: 10px; max-height: 220px; overflow-y: auto; }
    .prod-chip {
      text-align: left; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px;
      background: #f8fafc; cursor: pointer; transition: border-color 0.15s;
    }
    .prod-chip:hover { border-color: #2563eb; background: #eff6ff; }
    .pc-name { font-weight: 600; font-size: 0.88rem; }
    .pc-meta { font-size: 0.75rem; color: #64748b; margin-top: 2px; }
    .num-in { width: 72px; padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; }
    .sel-in { padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; }
    .walkin-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .sum-row { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; font-size: 0.92rem; }
    .sum-row.grand { font-size: 1.2rem; border-top: 1px solid #cbd5e1; margin-top: 6px; padding-top: 10px; }
    .split-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
    .bill-actions { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
    .muted { font-size: 0.75rem; color: #64748b; }
    @media (max-width: 960px) { .pos-grid { grid-template-columns: 1fr; } }
  `]
})
export class SalesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);
  readonly sync = inject(SyncService);
  readonly pdf = inject(PdfService);

  readonly products = signal<Product[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly cart = signal<CartLine[]>([]);
  readonly splits = signal<Array<{ mode: PaymentMode; amountRupees: number }>>([{ mode: 'cash', amountRupees: 0 }]);
  readonly saving = signal(false);
  readonly lastInvoice = signal<Invoice | null>(null);

  readonly calcResult = signal({
    isInterState: false,
    taxableTotalPaise: 0,
    cgstTotalPaise: 0,
    sgstTotalPaise: 0,
    igstTotalPaise: 0,
    grandTotalPaise: 0
  });

  readonly states = INDIAN_STATES;
  readonly paymentModes = PAYMENT_MODES;

  productSearch = '';
  selectedCustomerId = '';
  walkInName = 'Walk-in Customer';
  walkInMobile = '';
  invoiceType: InvoiceType = 'tax_invoice';
  placeOfSupplyStateCode = this.auth.activeBusiness()?.stateCode || '27';
  taxInclusive = this.auth.activeBusiness()?.defaultTaxInclusive || false;
  invoiceDiscountRupees = 0;

  readonly filteredProducts = computed(() => {
    const q = this.productSearch.trim().toLowerCase();
    const list = this.products();
    if (!q) return list.slice(0, 20);
    return list
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 20);
  });

  async ngOnInit(): Promise<void> {
    const biz = this.auth.activeBusiness();
    if (biz && !biz.isGstRegistered) {
      this.invoiceType = 'non_gst';
    }
    if (this.sync.isOnline()) {
      const [prods, custs] = await Promise.all([
        this.api.get<Product[]>('/products'),
        this.api.get<Customer[]>('/customers')
      ]);
      this.products.set(prods);
      this.customers.set(custs);
      if (biz) await this.sync.cacheBusinessCatalog(biz.id);
    } else if (biz) {
      this.products.set(await offlineDb.products.where('businessId').equals(biz.id).toArray());
      this.customers.set(await offlineDb.customers.where('businessId').equals(biz.id).toArray());
    }
  }

  addToCart(p: Product): void {
    const current = [...this.cart()];
    const existing = current.find((c) => c.productId === p.id);
    if (existing) {
      existing.quantity += 1;
    } else {
      current.push({
        productId: p.id,
        productName: p.name,
        hsnCode: p.hsnCode,
        unit: p.unit,
        quantity: 1,
        rateRupees: fromPaise(p.sellingPricePaise),
        discountRupees: 0,
        gstRate: p.gstRate,
        cessRate: p.cessRate
      });
    }
    this.cart.set(current);
    this.recalculate();
  }

  removeLine(idx: number): void {
    const next = [...this.cart()];
    next.splice(idx, 1);
    this.cart.set(next);
    this.recalculate();
  }

  onCustomerChange(): void {
    const cust = this.customers().find((c) => c.id === this.selectedCustomerId);
    if (cust?.stateCode) {
      this.placeOfSupplyStateCode = cust.stateCode;
    }
    this.recalculate();
  }

  addSplit(): void {
    this.splits.update((s) => [...s, { mode: 'upi', amountRupees: 0 }]);
  }

  removeSplit(idx: number): void {
    this.splits.update((s) => s.filter((_, i) => i !== idx));
  }

  async recalculate(): Promise<void> {
    const items = this.cart();
    if (items.length === 0) {
      this.calcResult.set({ isInterState: false, taxableTotalPaise: 0, cgstTotalPaise: 0, sgstTotalPaise: 0, igstTotalPaise: 0, grandTotalPaise: 0 });
      return;
    }

    const mappedItems = items.map((l) => ({
      productId: l.productId,
      productName: l.productName,
      hsnCode: l.hsnCode,
      unit: l.unit,
      quantity: Number(l.quantity),
      ratePaise: toPaise(Number(l.rateRupees)),
      discountPaise: toPaise(Number(l.discountRupees)),
      gstRate: Number(l.gstRate),
      cessRate: Number(l.cessRate)
    }));

    if (this.sync.isOnline()) {
      try {
        const res = await this.api.post<any>('/invoices/calculate', {
          invoiceType: this.invoiceType,
          placeOfSupplyStateCode: this.placeOfSupplyStateCode,
          taxInclusive: this.taxInclusive,
          invoiceDiscountPaise: toPaise(Number(this.invoiceDiscountRupees || 0)),
          items: mappedItems
        });
        this.calcResult.set(res);
        if (this.splits().length === 1) {
          this.splits.set([{ mode: this.splits()[0].mode, amountRupees: fromPaise(res.grandTotalPaise) }]);
        }
        return;
      } catch {
        // Fallback to local estimate if offline
      }
    }

    const gross = mappedItems.reduce((s, i) => s + Math.round(i.quantity * i.ratePaise) - i.discountPaise, 0);
    this.calcResult.set({ isInterState: false, taxableTotalPaise: gross, cgstTotalPaise: 0, sgstTotalPaise: 0, igstTotalPaise: 0, grandTotalPaise: gross });
  }

  private buildPayload(finalize: boolean) {
    const cust = this.customers().find((c) => c.id === this.selectedCustomerId);
    return {
      invoiceType: this.invoiceType,
      customerId: cust?.id,
      customerName: cust?.name || this.walkInName || 'Walk-in Customer',
      customerMobile: cust?.mobile || this.walkInMobile || undefined,
      customerGstin: cust?.gstin,
      billingAddress: cust?.billingAddress,
      placeOfSupplyStateCode: this.placeOfSupplyStateCode,
      taxInclusive: this.taxInclusive,
      invoiceDiscountPaise: toPaise(Number(this.invoiceDiscountRupees || 0)),
      items: this.cart().map((l) => ({
        productId: l.productId,
        productName: l.productName,
        hsnCode: l.hsnCode,
        unit: l.unit,
        quantity: Number(l.quantity),
        ratePaise: toPaise(Number(l.rateRupees)),
        discountPaise: toPaise(Number(l.discountRupees)),
        gstRate: Number(l.gstRate),
        cessRate: Number(l.cessRate)
      })),
      paymentSplits: this.splits().map((s) => ({
        mode: s.mode,
        amountPaise: toPaise(Number(s.amountRupees || 0))
      })),
      finalize
    };
  }

  async submit(finalize: boolean): Promise<void> {
    this.saving.set(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const inv = await this.api.post<Invoice>('/invoices', this.buildPayload(finalize), idempotencyKey);
      this.lastInvoice.set(inv);
      this.cart.set([]);
      this.invoiceDiscountRupees = 0;
      this.snack.open(finalize ? `Invoice ${inv.invoiceNumber} finalized!` : 'Draft saved!', 'OK', { duration: 3000 });
    } catch (e: any) {
      this.snack.open(e?.message || 'Failed to create invoice', 'Close', { duration: 4000 });
    } finally {
      this.saving.set(false);
    }
  }

  async saveOffline(): Promise<void> {
    const biz = this.auth.activeBusiness();
    if (!biz) return;
    const payload = this.buildPayload(false);
    await this.sync.saveOfflineDraft({
      localId: crypto.randomUUID(),
      businessId: biz.id,
      payload,
      customerName: payload.customerName,
      grandTotalPaise: this.calcResult().grandTotalPaise
    });
    this.cart.set([]);
    this.snack.open('Saved as offline draft. Will sync when online.', 'OK', { duration: 3500 });
  }

  shareWhatsapp(inv: Invoice): void {
    const text = `Invoice ${inv.invoiceNumber || 'DRAFT'} from ${inv.sellerSnapshot.businessName}\nAmount: ${formatINR(inv.grandTotalPaise)}\nDate: ${inv.invoiceDate}`;
    const phone = inv.customerMobile ? `91${inv.customerMobile.replace(/\D/g, '').slice(-10)}` : '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
