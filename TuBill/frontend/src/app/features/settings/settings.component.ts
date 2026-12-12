import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Business } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatCheckboxModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.settings' | t }}</h1>
        <button mat-stroked-button color="primary" (click)="exportJsonBackup()">Export Full JSON Backup</button>
      </div>

      <div class="tb-card" style="max-width: 820px;">
        <h3>Business, Invoice & Tax Settings</h3>
        <form [formGroup]="form" (ngSubmit)="save()" class="grid-form">
          <mat-form-field appearance="outline"><mat-label>Business Name</mat-label><input matInput formControlName="businessName" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Mobile</mat-label><input matInput formControlName="mobile" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Invoice Prefix</mat-label><input matInput formControlName="invoicePrefix" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Low Stock Threshold</mat-label><input matInput type="number" formControlName="lowStockThreshold" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Bank Name</mat-label><input matInput formControlName="bankName" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>Account Number</mat-label><input matInput formControlName="accountNumber" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>IFSC Code</mat-label><input matInput formControlName="ifsc" /></mat-form-field>
          <mat-form-field appearance="outline"><mat-label>UPI ID</mat-label><input matInput formControlName="upiId" /></mat-form-field>
          <mat-form-field appearance="outline" class="span-2"><mat-label>Default Invoice Notes</mat-label><input matInput formControlName="defaultNotes" /></mat-form-field>
          <mat-form-field appearance="outline" class="span-2"><mat-label>Terms & Conditions</mat-label><input matInput formControlName="defaultTerms" /></mat-form-field>
          <div class="span-2" style="display:flex; gap:16px; flex-wrap:wrap;">
            <mat-checkbox formControlName="defaultTaxInclusive">Tax-Inclusive Pricing Default</mat-checkbox>
            <mat-checkbox formControlName="negativeStockAllowed">Allow Negative Stock</mat-checkbox>
          </div>
          <div class="span-2" style="display:flex; justify-content:flex-end;">
            <button mat-flat-button color="primary" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .grid-form { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .span-2 { grid-column: span 2; }
    @media (max-width: 640px) { .grid-form { grid-template-columns: 1fr; } .span-2 { grid-column: span 1; } }
  `]
})
export class SettingsComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);

  readonly saving = signal(false);

  readonly form = this.fb.group({
    businessName: [''],
    mobile: [''],
    invoicePrefix: ['TUB'],
    lowStockThreshold: [5],
    bankName: [''],
    accountNumber: [''],
    ifsc: [''],
    upiId: [''],
    defaultNotes: [''],
    defaultTerms: [''],
    defaultTaxInclusive: [false],
    negativeStockAllowed: [false]
  });

  ngOnInit(): void {
    const b = this.auth.activeBusiness();
    if (b) {
      this.form.patchValue({
        businessName: b.businessName,
        mobile: b.mobile,
        invoicePrefix: b.invoicePrefix,
        lowStockThreshold: b.lowStockThreshold,
        bankName: b.bankDetails?.bankName || '',
        accountNumber: b.bankDetails?.accountNumber || '',
        ifsc: b.bankDetails?.ifsc || '',
        upiId: b.bankDetails?.upiId || '',
        defaultNotes: b.defaultNotes || '',
        defaultTerms: b.defaultTerms || '',
        defaultTaxInclusive: b.defaultTaxInclusive,
        negativeStockAllowed: b.negativeStockAllowed
      });
    }
  }

  async save(): Promise<void> {
    const b = this.auth.activeBusiness();
    if (!b) return;
    this.saving.set(true);
    try {
      const v = this.form.value;
      const updated = await this.api.put<Business>(`/businesses/${b.id}`, {
        businessName: v.businessName,
        mobile: v.mobile,
        invoicePrefix: v.invoicePrefix,
        lowStockThreshold: Number(v.lowStockThreshold || 5),
        defaultNotes: v.defaultNotes,
        defaultTerms: v.defaultTerms,
        defaultTaxInclusive: v.defaultTaxInclusive,
        negativeStockAllowed: v.negativeStockAllowed,
        bankDetails: {
          bankName: v.bankName || '',
          accountNumber: v.accountNumber || '',
          ifsc: v.ifsc || '',
          upiId: v.upiId || ''
        }
      });
      this.auth.setActiveBusiness(updated);
      this.snack.open('Settings saved', 'OK', { duration: 2500 });
    } finally {
      this.saving.set(false);
    }
  }

  async exportJsonBackup(): Promise<void> {
    const data = await this.api.get<any>('/export/json');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tubill-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
