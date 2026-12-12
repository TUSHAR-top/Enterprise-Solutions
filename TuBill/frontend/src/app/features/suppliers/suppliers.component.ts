import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { INDIAN_STATES, Supplier, formatINR, fromPaise, toPaise } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { CsvService } from '../../core/services/csv.service';

@Component({
  selector: 'app-suppliers',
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
        <h1 class="tb-page-title">{{ 'nav.suppliers' | t }}</h1>
        <div style="display:flex; gap:10px;">
          <button mat-stroked-button (click)="exportCsv()">{{ 'common.exportCsv' | t }}</button>
          <button mat-flat-button color="primary" (click)="showForm.set(true)">
            <mat-icon>add</mat-icon> {{ 'common.add' | t }}
          </button>
        </div>
      </div>

      @if (showForm()) {
        <div class="tb-card" style="margin-bottom: 16px;">
          <h3>Add Supplier</h3>
          <form [formGroup]="form" (ngSubmit)="save()" class="grid-form">
            <mat-form-field appearance="outline"><mat-label>Supplier Name *</mat-label><input matInput formControlName="name" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Company Name</mat-label><input matInput formControlName="companyName" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Mobile *</mat-label><input matInput formControlName="mobile" /></mat-form-field>
            <mat-form-field appearance="outline"><mat-label>GSTIN</mat-label><input matInput formControlName="gstin" maxlength="15" /></mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>State</mat-label>
              <mat-select formControlName="stateCode">
                @for (s of states; track s.code) { <mat-option [value]="s.code">{{ s.code }} - {{ s.name }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline"><mat-label>Opening Payable (₹)</mat-label><input matInput type="number" formControlName="openingPayable" /></mat-form-field>
            <div style="grid-column: 1 / -1; display:flex; justify-content:flex-end; gap:10px;">
              <button mat-stroked-button type="button" (click)="showForm.set(false)">{{ 'common.cancel' | t }}</button>
              <button mat-flat-button color="primary" type="submit" [disabled]="form.invalid">{{ 'common.save' | t }}</button>
            </div>
          </form>
        </div>
      }

      <div class="tb-card">
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead><tr><th>Name</th><th>Mobile</th><th>GSTIN</th><th>State</th><th>Payable</th><th>Actions</th></tr></thead>
            <tbody>
              @for (s of suppliers(); track s.id) {
                <tr>
                  <td><strong>{{ s.name }}</strong>@if (s.companyName) { <div class="muted">{{ s.companyName }}</div> }</td>
                  <td>{{ s.mobile }}</td>
                  <td>{{ s.gstin || '-' }}</td>
                  <td>{{ s.stateName || '-' }}</td>
                  <td><strong style="color:#dc2626;">{{ inr(s.outstandingPayablePaise) }}</strong></td>
                  <td>
                    <button mat-icon-button color="warn" (click)="archive(s)"><mat-icon>delete</mat-icon></button>
                  </td>
                </tr>
              }
              @if (suppliers().length === 0) {
                <tr><td colspan="6" class="tb-empty">No suppliers added yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .grid-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
    .muted { font-size: 0.78rem; color: #64748b; }
  `]
})
export class SuppliersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly csv = inject(CsvService);
  private readonly snack = inject(MatSnackBar);

  readonly suppliers = signal<Supplier[]>([]);
  readonly showForm = signal(false);
  readonly states = INDIAN_STATES;

  readonly form = this.fb.group({
    name: ['', Validators.required],
    companyName: [''],
    mobile: ['', Validators.required],
    gstin: [''],
    stateCode: ['27'],
    openingPayable: [0]
  });

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    this.suppliers.set(await this.api.get<Supplier[]>('/suppliers'));
  }

  async save(): Promise<void> {
    const v = this.form.value;
    await this.api.post('/suppliers', {
      ...v,
      openingPayablePaise: toPaise(Number(v.openingPayable || 0))
    });
    this.showForm.set(false);
    this.form.reset({ stateCode: '27', openingPayable: 0 });
    this.snack.open('Supplier saved', 'OK', { duration: 2500 });
    await this.load();
  }

  async archive(s: Supplier): Promise<void> {
    if (!confirm(`Archive supplier "${s.name}"?`)) return;
    await this.api.delete(`/suppliers/${s.id}`);
    await this.load();
  }

  exportCsv(): void {
    this.csv.exportCsv(
      'tubill-suppliers.csv',
      ['Name', 'Company', 'Mobile', 'GSTIN', 'Payable'],
      this.suppliers().map((s) => [s.name, s.companyName || '', s.mobile, s.gstin || '', fromPaise(s.outstandingPayablePaise)])
    );
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
