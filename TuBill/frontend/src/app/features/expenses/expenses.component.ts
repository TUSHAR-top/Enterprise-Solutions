import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { EXPENSE_CATEGORIES, Expense, PaymentMode, formatINR, fromPaise, toPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-expenses',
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
        <h1 class="tb-page-title">{{ 'nav.expenses' | t }}</h1>
        <div style="display:flex; gap:10px;">
          <button mat-stroked-button (click)="exportCsv()">{{ 'common.exportCsv' | t }}</button>
          <button mat-flat-button color="primary" (click)="showForm.set(!showForm())">
            <mat-icon>add</mat-icon> Add Expense
          </button>
        </div>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <div class="grid-form">
            <mat-form-field appearance="outline">
              <mat-label>Category</mat-label>
              <mat-select [(ngModel)]="category">
                @for (c of categories; track c) { <mat-option [value]="c">{{ c }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Description *</mat-label>
              <input matInput [(ngModel)]="description" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Amount (₹) *</mat-label>
              <input matInput type="number" [(ngModel)]="amountRupees" min="1" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Payment Mode</mat-label>
              <mat-select [(ngModel)]="paymentMode">
                <mat-option value="cash">Cash</mat-option>
                <mat-option value="upi">UPI</mat-option>
                <mat-option value="bank_transfer">Bank Transfer</mat-option>
              </mat-select>
            </mat-form-field>
          </div>
          <div style="display:flex; justify-content:flex-end;">
            <button mat-flat-button color="primary" (click)="save()">Save Expense</button>
          </div>
        </div>
      }

      <div class="tb-card">
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Mode</th><th>Amount</th><th></th></tr></thead>
            <tbody>
              @for (e of expenses(); track e.id) {
                <tr>
                  <td>{{ e.expenseDate }}</td>
                  <td><span class="tb-badge tb-badge-info">{{ e.category }}</span></td>
                  <td>{{ e.description }}</td>
                  <td>{{ e.paymentMode | uppercase }}</td>
                  <td><strong>{{ inr(e.amountPaise) }}</strong></td>
                  <td><button mat-icon-button color="warn" (click)="archive(e)"><mat-icon>delete</mat-icon></button></td>
                </tr>
              }
              @if (expenses().length === 0) {
                <tr><td colspan="6" class="tb-empty">No expenses recorded yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`.grid-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }`]
})
export class ExpensesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly csv = inject(CsvService);
  private readonly snack = inject(MatSnackBar);

  readonly expenses = signal<Expense[]>([]);
  readonly showForm = signal(false);
  readonly categories = EXPENSE_CATEGORIES;

  category = 'Rent';
  description = '';
  amountRupees = 0;
  paymentMode: PaymentMode = 'cash';

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    this.expenses.set(await this.api.get<Expense[]>('/expenses'));
  }

  async save(): Promise<void> {
    if (!this.description || this.amountRupees <= 0) return;
    await this.api.post('/expenses', {
      category: this.category,
      description: this.description,
      amountPaise: toPaise(Number(this.amountRupees)),
      paymentMode: this.paymentMode
    });
    this.showForm.set(false);
    this.description = '';
    this.amountRupees = 0;
    this.snack.open('Expense saved', 'OK', { duration: 2500 });
    await this.load();
  }

  async archive(e: Expense): Promise<void> {
    await this.api.delete(`/expenses/${e.id}`);
    await this.load();
  }

  exportCsv(): void {
    this.csv.exportCsv(
      'tubill-expenses.csv',
      ['Date', 'Category', 'Description', 'Mode', 'Amount'],
      this.expenses().map((e) => [e.expenseDate, e.category, e.description, e.paymentMode, fromPaise(e.amountPaise)])
    );
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
