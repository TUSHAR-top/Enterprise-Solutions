import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { BUSINESS_TYPES, Business, INDIAN_STATES, validateGstin } from '@tubill/shared';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-onboarding',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatCheckboxModule,
    MatButtonModule,
    MatSnackBarModule
  ],
  template: `
    <div class="onboard-wrap">
      <div class="onboard-card tb-card">
        <h2>Set Up Your Business on TuBill</h2>
        <p class="subtitle">Tell us about your business to configure GST, invoice numbering & state rules.</p>

        <form [formGroup]="form" (ngSubmit)="submit()" class="grid-form">
          <mat-form-field appearance="outline">
            <mat-label>Business Name *</mat-label>
            <input matInput formControlName="businessName" placeholder="e.g., Sharma Electronics" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Owner Name *</mat-label>
            <input matInput formControlName="ownerName" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Mobile Number *</mat-label>
            <input matInput formControlName="mobile" placeholder="10-digit mobile" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Business Email *</mat-label>
            <input matInput type="email" formControlName="email" />
          </mat-form-field>

          <mat-form-field appearance="outline" class="span-2">
            <mat-label>Business Address *</mat-label>
            <input matInput formControlName="address" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>State *</mat-label>
            <mat-select formControlName="stateCode">
              @for (s of states; track s.code) {
                <mat-option [value]="s.code">{{ s.code }} - {{ s.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>District *</mat-label>
            <input matInput formControlName="district" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>PIN Code *</mat-label>
            <input matInput formControlName="pinCode" maxlength="6" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Business Type *</mat-label>
            <mat-select formControlName="businessType">
              @for (t of businessTypes; track t) {
                <mat-option [value]="t">{{ t | titlecase }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Business Category *</mat-label>
            <input matInput formControlName="businessCategory" placeholder="e.g., Grocery, Electronics, Apparel" />
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Invoice Prefix</mat-label>
            <input matInput formControlName="invoicePrefix" placeholder="TUB" />
          </mat-form-field>

          <div class="span-2 gst-toggle">
            <mat-checkbox formControlName="isGstRegistered">
              Registered under GST (Check to enable Tax Invoices & GSTIN)
            </mat-checkbox>
          </div>

          @if (form.value.isGstRegistered) {
            <mat-form-field appearance="outline">
              <mat-label>GSTIN (15 characters) *</mat-label>
              <input matInput formControlName="gstin" maxlength="15" (blur)="checkGstin()" />
              @if (gstinHint()) {
                <mat-hint>{{ gstinHint() }}</mat-hint>
              }
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>PAN (Optional)</mat-label>
            <input matInput formControlName="pan" maxlength="10" />
          </mat-form-field>

          <div class="span-2">
            <mat-checkbox formControlName="defaultTaxInclusive">
              Prices are GST-inclusive by default
            </mat-checkbox>
          </div>

          <div class="span-2 actions">
            <button mat-flat-button color="primary" type="submit" [disabled]="saving() || form.invalid">
              {{ saving() ? 'Creating Business...' : 'Complete Setup & Go to Dashboard' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
  styles: [`
    .onboard-wrap { min-height: 100vh; padding: 24px 16px; background: #f8fafc; display: flex; justify-content: center; }
    .onboard-card { width: 100%; max-width: 780px; padding: 28px; height: fit-content; }
    .subtitle { color: #64748b; margin-top: 4px; margin-bottom: 20px; }
    .grid-form { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
    .span-2 { grid-column: span 2; }
    .actions { display: flex; justify-content: flex-end; margin-top: 8px; }
    @media (max-width: 640px) {
      .grid-form { grid-template-columns: 1fr; }
      .span-2 { grid-column: span 1; }
    }
  `]
})
export class OnboardingComponent {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);

  readonly states = INDIAN_STATES;
  readonly businessTypes = BUSINESS_TYPES;
  readonly saving = signal(false);
  readonly gstinHint = signal('');

  readonly form = this.fb.group({
    businessName: ['', Validators.required],
    ownerName: ['', Validators.required],
    mobile: ['', [Validators.required, Validators.minLength(10)]],
    email: [this.auth.profile()?.email || '', [Validators.required, Validators.email]],
    address: ['', Validators.required],
    stateCode: ['27', Validators.required],
    district: ['', Validators.required],
    pinCode: ['', [Validators.required, Validators.pattern(/^[0-9]{6}$/)]],
    businessType: ['retail', Validators.required],
    businessCategory: ['General Store', Validators.required],
    invoicePrefix: ['TUB', Validators.required],
    isGstRegistered: [true],
    gstin: [''],
    pan: [''],
    defaultTaxInclusive: [false]
  });

  checkGstin(): void {
    const val = (this.form.value.gstin || '').trim().toUpperCase();
    if (!val) {
      this.gstinHint.set('');
      return;
    }
    const check = validateGstin(val);
    if (check.valid) {
      this.gstinHint.set(`Valid format & checksum (State ${check.stateCode}, PAN ${check.pan})`);
      if (!this.form.value.pan && check.pan) {
        this.form.patchValue({ pan: check.pan });
      }
    } else {
      this.gstinHint.set(check.error || 'Invalid GSTIN');
    }
  }

  async submit(): Promise<void> {
    if (this.form.invalid) return;
    this.saving.set(true);
    try {
      const biz = await this.api.post<Business>('/businesses', this.form.value);
      this.auth.businesses.update((list) => [...list, biz]);
      this.auth.setActiveBusiness(biz);
      this.snack.open('Business setup complete!', 'OK', { duration: 2500 });
      await this.router.navigate(['/dashboard']);
    } catch (e: any) {
      this.snack.open(e?.message || 'Failed to create business', 'Close', { duration: 4000 });
    } finally {
      this.saving.set(false);
    }
  }
}
