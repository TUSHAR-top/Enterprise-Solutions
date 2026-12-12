import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Customer, Payment, PaymentMode, Supplier, formatINR, toPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';

@Component({
  selector: 'app-payments',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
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
        <h1 class="tb-page-title">{{ 'nav.payments' | t }}</h1>
        <button mat-flat-button color="primary" (click)="showForm.set(!showForm())">
          <mat-icon>add</mat-icon> Record Payment
        </button>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>Record Receipt / Payment</h3>
          <div class="grid-form">
            <mat-form-field appearance="outline">
              <mat-label>Party Type</mat-label>
              <mat-select [(ngModel)]="partyType">
                <mat-option value="customer">Customer Receipt (Inward)</mat-option>
                <mat-option value="supplier">Supplier Payment (Outward)</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>{{ partyType === 'customer' ? 'Customer' : 'Supplier' }}</mat-label>
              <mat-select [(ngModel)]="partyId">
                @if (partyType === 'customer') {
                  @for (c of customers(); track c.id) {
                    <mat-option [value]="c.id">{{ c.name }} (Due: {{ inr(c.outstandingBalancePaise) }})</mat-option>
                  }
                } @else {
                  @for (s of suppliers(); track s.id) {
                    <mat-option [value]="s.id">{{ s.name }} (Due: {{ inr(s.outstandingPayablePaise) }})</mat-option>
                  }
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Amount (₹)</mat-label>
              <input matInput type="number" [(ngModel)]="amountRupees" min="1" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Mode</mat-label>
              <mat-select [(ngModel)]="mode">
                <mat-option value="cash">Cash</mat-option>
                <mat-option value="upi">UPI</mat-option>
                <mat-option value="card">Card</mat-option>
                <mat-option value="bank_transfer">Bank Transfer</mat-option>
                <mat-option value="cheque">Cheque</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Reference / Notes</mat-label>
              <input matInput [(ngModel)]="notes" />
            </mat-form-field>
          </div>
          <div style="display:flex; justify-content:flex-end;">
            <button mat-flat-button color="primary" (click)="save()">Save Payment</button>
          </div>
        </div>
      }

      <div class="tb-card">
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead><tr><th>Date</th><th>Party</th><th>Type</th><th>Mode</th><th>Reference</th><th>Amount</th></tr></thead>
            <tbody>
              @for (p of payments(); track p.id) {
                <tr>
                  <td>{{ p.paymentDate }}</td>
                  <td>{{ p.partyName }}</td>
                  <td>
                    <span class="tb-badge" [ngClass]="p.partyType === 'customer' ? 'tb-badge-success' : 'tb-badge-warn'">
                      {{ p.partyType === 'customer' ? 'RECEIPT' : 'PAID' }}
                    </span>
                  </td>
                  <td>{{ p.mode | uppercase }}</td>
                  <td>{{ p.referenceNumber || p.referenceNo || '-' }}</td>
                  <td><strong>{{ inr(p.amountPaise) }}</strong></td>
                </tr>
              }
              @if (payments().length === 0) {
                <tr><td colspan="6" class="tb-empty">No payments recorded yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`.grid-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }`]
})
export class PaymentsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);

  readonly payments = signal<Payment[]>([]);
  readonly customers = signal<Customer[]>([]);
  readonly suppliers = signal<Supplier[]>([]);
  readonly showForm = signal(false);

  partyType: 'customer' | 'supplier' = 'customer';
  partyId = '';
  amountRupees = 0;
  mode: PaymentMode = 'upi';
  notes = '';

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const [pay, cust, sup] = await Promise.all([
      this.api.get<Payment[]>('/payments'),
      this.api.get<Customer[]>('/customers'),
      this.api.get<Supplier[]>('/suppliers')
    ]);
    this.payments.set(pay);
    this.customers.set(cust);
    this.suppliers.set(sup);
  }

  async save(): Promise<void> {
    if (!this.partyId || this.amountRupees <= 0) return;
    await this.api.post(
      '/payments',
      {
        partyType: this.partyType,
        partyId: this.partyId,
        amountPaise: toPaise(Number(this.amountRupees)),
        mode: this.mode,
        notes: this.notes,
        idempotencyKey: crypto.randomUUID()
      }
    );
    this.showForm.set(false);
    this.amountRupees = 0;
    this.notes = '';
    this.snack.open('Payment recorded', 'OK', { duration: 2500 });
    await this.load();
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
