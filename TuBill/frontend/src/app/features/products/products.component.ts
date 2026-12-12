import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
  GST_RATES,
  Product,
  UNITS_OF_MEASUREMENT,
  formatINR,
  fromPaise,
  toPaise
} from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.products' | t }}</h1>
        <div class="actions-row">
          <button mat-stroked-button (click)="exportCsv()">
            <mat-icon>download</mat-icon> {{ 'common.exportCsv' | t }}
          </button>
          <label class="import-btn">
            <input type="file" accept=".csv" hidden (change)="importCsv($event)" />
            <span class="mat-mdc-stroked-button">Import CSV</span>
          </label>
          <button mat-flat-button color="primary" (click)="openForm()">
            <mat-icon>add</mat-icon> {{ 'common.add' | t }}
          </button>
        </div>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>{{ editingId() ? 'Edit Product' : 'Add New Product' }}</h3>
          <form [formGroup]="form" (ngSubmit)="save()" class="prod-form">
            <mat-form-field appearance="outline">
              <mat-label>Product Name *</mat-label>
              <input matInput formControlName="name" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>SKU *</mat-label>
              <input matInput formControlName="sku" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Barcode</mat-label>
              <input matInput formControlName="barcode" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>HSN Code</mat-label>
              <input matInput formControlName="hsnCode" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Unit</mat-label>
              <mat-select formControlName="unit">
                @for (u of units; track u) { <mat-option [value]="u">{{ u }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Purchase Price (₹) *</mat-label>
              <input matInput type="number" formControlName="purchasePrice" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Selling Price (₹) *</mat-label>
              <input matInput type="number" formControlName="sellingPrice" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>MRP (₹)</mat-label>
              <input matInput type="number" formControlName="mrp" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>GST Rate (%)</mat-label>
              <mat-select formControlName="gstRate">
                @for (r of gstRates; track r) { <mat-option [value]="r">{{ r }}%</mat-option> }
              </mat-select>
            </mat-form-field>
            @if (!editingId()) {
              <mat-form-field appearance="outline">
                <mat-label>Opening Stock</mat-label>
                <input matInput type="number" formControlName="openingStock" />
              </mat-form-field>
            }
            <mat-form-field appearance="outline">
              <mat-label>Min Stock Alert</mat-label>
              <input matInput type="number" formControlName="minStockLevel" />
            </mat-form-field>

            <div class="form-actions">
              <button mat-stroked-button type="button" (click)="showForm.set(false)">{{ 'common.cancel' | t }}</button>
              <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid">{{ 'common.save' | t }}</button>
            </div>
          </form>
        </div>
      }

      <div class="tb-card">
        <div class="filter-bar">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" style="flex: 1; min-width: 220px;">
            <mat-label>{{ 'common.search' | t }}</mat-label>
            <input matInput [(ngModel)]="search" (ngModelChange)="load()" placeholder="Name, SKU, Barcode, HSN..." />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-select [(ngModel)]="stockFilter" (selectionChange)="load()">
              <mat-option value="">All Stock</mat-option>
              <mat-option value="low">Low Stock</mat-option>
              <mat-option value="out">Out of Stock</mat-option>
            </mat-select>
          </mat-form-field>
        </div>

        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead>
              <tr>
                <th>Product</th><th>SKU / HSN</th><th>Purchase</th><th>Selling</th><th>GST</th><th>Stock</th><th>Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (p of products(); track p.id) {
                <tr>
                  <td><strong>{{ p.name }}</strong><div class="muted">{{ p.unit }}</div></td>
                  <td>{{ p.sku }} @if (p.hsnCode) { <span class="muted">({{ p.hsnCode }})</span> }</td>
                  <td>{{ inr(p.purchasePricePaise) }}</td>
                  <td>{{ inr(p.sellingPricePaise) }}</td>
                  <td>{{ p.gstRate }}%</td>
                  <td>
                    <span class="tb-badge" [ngClass]="p.currentStock <= p.minStockLevel ? 'tb-badge-danger' : 'tb-badge-success'">
                      {{ p.currentStock }} {{ p.unit }}
                    </span>
                  </td>
                  <td>
                    <button mat-icon-button (click)="openForm(p)"><mat-icon>edit</mat-icon></button>
                    <button mat-icon-button color="warn" (click)="archive(p)"><mat-icon>delete</mat-icon></button>
                  </td>
                </tr>
              }
              @if (products().length === 0) {
                <tr><td colspan="7" class="tb-empty">No products found. Click "Add New" to add your first product.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .actions-row, .filter-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 14px; }
    .prod-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
    .form-actions { grid-column: 1 / -1; display: flex; justify-content: flex-end; gap: 10px; }
    .muted { font-size: 0.78rem; color: #64748b; }
    .import-btn { cursor: pointer; display: inline-flex; align-items: center; padding: 7px 14px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.875rem; font-weight: 500; }
  `]
})
export class ProductsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly csv = inject(CsvService);
  private readonly snack = inject(MatSnackBar);

  readonly products = signal<Product[]>([]);
  readonly showForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly gstRates = GST_RATES;
  readonly units = UNITS_OF_MEASUREMENT;

  search = '';
  stockFilter = '';

  readonly form = this.fb.group({
    name: ['', Validators.required],
    sku: ['', Validators.required],
    barcode: [''],
    hsnCode: [''],
    unit: ['PCS', Validators.required],
    purchasePrice: [0, [Validators.required, Validators.min(0)]],
    sellingPrice: [0, [Validators.required, Validators.min(0)]],
    mrp: [0],
    gstRate: [18],
    openingStock: [0, [Validators.min(0)]],
    minStockLevel: [5, [Validators.min(0)]]
  });

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const params = new URLSearchParams();
    if (this.search) params.set('search', this.search);
    if (this.stockFilter) params.set('stock', this.stockFilter);
    const list = await this.api.get<Product[]>(`/products?${params.toString()}`);
    this.products.set(list);
  }

  openForm(p?: Product): void {
    if (p) {
      this.editingId.set(p.id);
      this.form.patchValue({
        name: p.name,
        sku: p.sku,
        barcode: p.barcode || '',
        hsnCode: p.hsnCode || '',
        unit: p.unit,
        purchasePrice: fromPaise(p.purchasePricePaise),
        sellingPrice: fromPaise(p.sellingPricePaise),
        mrp: fromPaise(p.mrpPaise),
        gstRate: p.gstRate,
        minStockLevel: p.minStockLevel
      });
    } else {
      this.editingId.set(null);
      this.form.reset({ unit: 'PCS', gstRate: 18, openingStock: 0, minStockLevel: 5, purchasePrice: 0, sellingPrice: 0, mrp: 0 });
    }
    this.showForm.set(true);
  }

  async save(): Promise<void> {
    const v = this.form.value;
    const payload = {
      name: v.name,
      sku: v.sku,
      barcode: v.barcode || undefined,
      hsnCode: v.hsnCode || undefined,
      unit: v.unit,
      purchasePricePaise: toPaise(Number(v.purchasePrice || 0)),
      sellingPricePaise: toPaise(Number(v.sellingPrice || 0)),
      mrpPaise: toPaise(Number(v.mrp || v.sellingPrice || 0)),
      gstRate: Number(v.gstRate || 0),
      openingStock: Number(v.openingStock || 0),
      minStockLevel: Number(v.minStockLevel || 0)
    };

    if (this.editingId()) {
      await this.api.put(`/products/${this.editingId()}`, payload);
      this.snack.open('Product updated', 'OK', { duration: 2500 });
    } else {
      await this.api.post('/products', payload);
      this.snack.open('Product created', 'OK', { duration: 2500 });
    }
    this.showForm.set(false);
    await this.load();
  }

  async archive(p: Product): Promise<void> {
    if (!confirm(`Archive product "${p.name}"?`)) return;
    await this.api.delete(`/products/${p.id}`);
    this.snack.open('Product archived', 'OK', { duration: 2000 });
    await this.load();
  }

  exportCsv(): void {
    this.csv.exportCsv(
      'tubill-products.csv',
      ['Name', 'SKU', 'HSN', 'Unit', 'PurchasePrice', 'SellingPrice', 'GSTRate', 'CurrentStock'],
      this.products().map((p) => [
        p.name,
        p.sku,
        p.hsnCode || '',
        p.unit,
        fromPaise(p.purchasePricePaise),
        fromPaise(p.sellingPricePaise),
        p.gstRate,
        p.currentStock
      ])
    );
  }

  async importCsv(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = this.csv.parseCsv(text).slice(1);
    const items = rows.map((r) => ({
      name: r[0] || 'Item',
      sku: r[1] || `SKU-${Date.now()}`,
      hsnCode: r[2] || '',
      unit: r[3] || 'PCS',
      purchasePricePaise: toPaise(Number(r[4] || 0)),
      sellingPricePaise: toPaise(Number(r[5] || 0)),
      gstRate: Number(r[6] || 0),
      openingStock: Number(r[7] || 0)
    }));
    if (items.length) {
      await this.api.post('/products/import', { items });
      this.snack.open(`Imported ${items.length} products`, 'OK', { duration: 3000 });
      await this.load();
    }
  }

  inr(paise: number): string {
    return formatINR(paise);
  }
}
