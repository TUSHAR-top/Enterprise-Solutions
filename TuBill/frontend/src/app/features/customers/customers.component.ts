import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Customer, INDIAN_STATES, formatINR, fromPaise, toPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-customers',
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
        <h1 class="tb-page-title">{{ 'nav.customers' | t }}</h1>
        <div class="row">
          <button mat-stroked-button (click)="exportCsv()">{{ 'common.exportCsv' | t }}</button>
          <button mat-flat-button color="primary" (click)="openForm()">
            <mat-icon>add</mat-icon> {{ 'common.add' | t }}
          </button>
        </div>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>{{ editingId() ? 'Edit Customer' : 'Add Customer' }}</h3>
          <form [formGroup]="form" (ngSubmit)="save()" class="grid-form">
            <mat-form-field appearance="outline"><mat-label>Name *</mat-label><input matInput formControlName="name" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Mobile *</mat-label><input matInput formControlName="mobile" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Business Name</mat-label><input matInput formControlName="businessName" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>GSTIN</mat-label><input matInput formControlName="gstin" maxlength="15" /></mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>State</mat-label>
              <mat-select formControlName="stateCode">
                @for (s of states; track s.code) { <mat-option [value]="s.code">{{ s.code }} - {{ s.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Type</mat-label>
              <mat-select formControlName="customerType">
                <mat-option value="retail">Retail</mat-option>
                <mat-option value="wholesale">Wholesale</mat-option>
                <mat-option value="b2b">B2B</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Opening Balance (₹)</mat-label><input matInput type="number" formControlName="openingBalance" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Billing Address</mat-label><input matInput formControlName="billingAddress" /></mat-form-field>
            <div class="form-actions">
              <button mat-stroked-button type="button" (click)="showForm.set(false)">{{ 'common.cancel' | t }}</button>
              <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid">{{ 'common.save' | t }}</button>
            </div>
          </form>
        </div>
      }

      <div class="tb-card">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" style="width: 100%; max-width: 360px; margin-bottom: 12px;">
          <mat-label>{{ 'common.search' | t }}</mat-label>
          <input matInput [(ngModel)]="search" (ngModelChange)="load()" placeholder="Name, mobile, GSTIN..." />
        </mat-form-field>

        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead><tr><th>Name</th><th>Mobile</th><th>GSTIN</th><th>State</th><th>Outstanding</th><th>Actions</th></tr></thead>
            <tbody>
              @for (c of customers(); track c.id) {
                <tr>
                  <td><strong>{{ c.name }}</strong>@if (c.businessName) { <div class="muted">{{ c.businessName }}</div> }</td>
                  <td>{{ c.mobile }}</td>
                  <td>{{ c.gstin || '-' }}</td>
                  <td>{{ c.stateName || '-' }}</td>
                  <td><strong [style.color]="c.outstandingBalancePaise > 0 ? '#d97706' : '#16a34a'">{{ inr(c.outstandingBalancePaise) }}</strong></td>
                  <td>
                    <button mat-icon-button (click)="viewLedger(c)" title="View Ledger"><mat-icon>receipt</mat-icon></button>
                    <button mat-icon-button (click)="openForm(c)"><mat-icon>edit</mat-icon></button>
                    <button mat-icon-button color="warn" (click)="archive(c)"><mat-icon>delete</mat-icon></button>
                  </td>
                </tr>
              }
              @if (customers().length === 0) {
                <tr><td colspan="6" class="tb-empty">No customers yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      @if (ledger(); as l) {
        <div class="tb-card" style="margin-top: 16px;">
          <div class="tb-page-header" style="margin-bottom: 8px;">
            <h3 style="margin: 0;">Ledger: {{ l.customer.name }} (Outstanding: {{ inr(l.customer.outstandingBalancePaise) }})</h3>
            <button mat-button (click)="ledger.set(null)">Close</button>
          </div>
          <p>Invoices: {{ l.invoices.length }} | Payments: {{ l.payments.length }}</p>
        </div>
      }
    </div>
  `,
  styles: [`
    .row { display: flex; gap: 10px; }
    .grid-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
    .form-actions { grid-column: 1 / -1; display: flex; justify-content: flex-end; gap: 10px; }
    .muted { font-size: 0.78rem; color: #64748b; }
  `]
})
export class CustomersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly csv = inject(CsvService);
  private readonly snack = inject(MatSnackBar);

  readonly customers = signal<Customer[]>([]);
  readonly showForm = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly ledger = signal<{ customer: Customer; invoices: any[]; payments: any[] } | null>(null);
  readonly states = INDIAN_STATES;
  search = '';

  readonly form = this.fb.group({
    name: ['', Validators.required],
    mobile: ['', [Validators.required, Validators.minLength(10)]],
    businessName: [''],
    gstin: [''],
    stateCode: ['27'],
    customerType: ['retail'],
    openingBalance: [0],
    billingAddress: ['']
  });

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const q = this.search ? `?search=${encodeURIComponent(this.search)}` : '';
    this.customers.set(await this.api.get<Customer[]>(`/customers${q}`));
  }

  openForm(c?: Customer): void {
    if (c) {
      this.editingId.set(c.id);
      this.form.patchValue({
        name: c.name,
        mobile: c.mobile,
        businessName: c.businessName || '',
        gstin: c.gstin || '',
        stateCode: c.stateCode || '27',
        customerType: c.customerType,
        openingBalance: fromPaise(c.openingBalancePaise),
        billingAddress: c.billingAddress || ''
      });
    } else {
      this.editingId.set(null);
      this.form.reset({ stateCode: '27', customerType: 'retail', openingBalance: 0 });
    }
    this.showForm.set(true);
  }

  async save(): Promise<void> {
    const v = this.form.value;
    const payload = {
      ...v,
      openingBalancePaise: toPaise(Number(v.openingBalance || 0))
    };
    try {
      if (this.editingId()) {
        await this.api.put(`/customers/${this.editingId()}`, payload);
      } else {
        await this.api.post('/customers', payload);
      }
      this.showForm.set(false);
      this.snack.open('Customer saved', 'OK', { duration: 2500 });
      await this.load();
    } catch (e: any) {
      this.snack.open(e?.message || 'Error saving customer', 'Close', { duration: 3500 });
    }
  }

  async archive(c: Customer): Promise<void> {
    if (!confirm(`Archive customer "${c.name}"?`)) return;
    await this.api.delete(`/customers/${c.id}`);
    await this.load();
  }

  async viewLedger(c: Customer): Promise<void> {
    this.ledger.set(await this.api.get(`/customers/${c.id}/ledger`));
  }

  exportCsv(): void {
    this.csv.exportCsv(
      'tubill-customers.csv',
      ['Name', 'Mobile', 'Business', 'GSTIN', 'State', 'Outstanding'],
      this.customers().map((c) => [c.name, c.mobile, c.businessName || '', c.gstin || '', c.stateName || '', fromPaise(c.outstandingBalancePaise)])
    );
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
