import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="auth-wrap">
      <div class="auth-card tb-card">
        <div class="auth-head">
          <div class="auth-logo">T</div>
          <div>
            <h1>{{ 'app.name' | t }}</h1>
            <p>{{ 'app.tagline' | t }}</p>
          </div>
          <button mat-stroked-button (click)="i18n.toggleLanguage()" class="lang-switch">
            {{ i18n.lang() === 'en' ? 'हिंदी' : 'EN' }}
          </button>
        </div>

        <div class="auth-tabs">
          <button mat-button [class.active]="mode() === 'login'" (click)="mode.set('login')">
            {{ 'auth.login' | t }}
          </button>
          <button mat-button [class.active]="mode() === 'signup'" (click)="mode.set('signup')">
            {{ 'auth.signup' | t }}
          </button>
          <button mat-button [class.active]="mode() === 'forgot'" (click)="mode.set('forgot')">
            {{ 'auth.forgot' | t }}
          </button>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()" class="auth-form">
          @if (mode() === 'signup') {
            <mat-form-field appearance="outline">
              <mat-label>{{ 'auth.name' | t }}</mat-label>
              <input matInput formControlName="name" />
            </mat-form-field>
          }

          <mat-form-field appearance="outline">
            <mat-label>{{ 'auth.email' | t }}</mat-label>
            <input matInput type="email" formControlName="email" />
          </mat-form-field>

          @if (mode() !== 'forgot') {
            <mat-form-field appearance="outline">
              <mat-label>{{ 'auth.password' | t }}</mat-label>
              <input matInput type="password" formControlName="password" />
            </mat-form-field>
          }

          <button mat-flat-button color="primary" type="submit" [disabled]="loading()" class="submit-btn">
            @if (loading()) {
              {{ 'common.loading' | t }}
            } @else if (mode() === 'login') {
              {{ 'auth.login' | t }}
            } @else if (mode() === 'signup') {
              {{ 'auth.signup' | t }}
            } @else {
              Send Reset Link
            }
          </button>
        </form>

        @if (devFallbackEnabled) {
          <div class="dev-box">
            <button mat-stroked-button color="accent" (click)="devLogin()" [disabled]="loading()" class="w-full">
              <mat-icon>bolt</mat-icon>
              {{ 'auth.devMode' | t }}
            </button>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .auth-wrap {
      min-height: 100vh; display: grid; place-items: center; padding: 16px;
      background: linear-gradient(135deg, #eff6ff 0%, #f0fdfa 100%);
    }
    .auth-card { width: 100%; max-width: 430px; padding: 28px; }
    .auth-head { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
    .auth-head h1 { margin: 0; font-size: 1.4rem; }
    .auth-head p { margin: 0; font-size: 0.8rem; color: #64748b; }
    .lang-switch { margin-left: auto; }
    .auth-logo {
      width: 44px; height: 44px; border-radius: 12px; background: linear-gradient(135deg, #1e40af, #0d9488);
      color: #fff; font-weight: 800; font-size: 1.35rem; display: grid; place-items: center;
    }
    .auth-tabs { display: flex; gap: 4px; margin-bottom: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; }
    .auth-tabs button.active { background: #dbeafe; color: #1e40af; font-weight: 600; }
    .auth-form { display: flex; flex-direction: column; gap: 12px; }
    .submit-btn { height: 44px; font-weight: 600; }
    .dev-box { margin-top: 16px; padding-top: 16px; border-top: 1px dashed #cbd5e1; }
    .w-full { width: 100%; }
  `]
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  readonly i18n = inject(I18nService);

  readonly mode = signal<'login' | 'signup' | 'forgot'>('login');
  readonly loading = signal(false);
  readonly devFallbackEnabled = environment.enableDevAuthFallback;

  readonly form = this.fb.group({
    name: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.minLength(6)]]
  });

  async submit(): Promise<void> {
    const { name, email, password } = this.form.value;
    if (!email) return;
    this.loading.set(true);
    try {
      if (this.mode() === 'forgot') {
        await this.auth.resetPassword(email);
        this.snack.open('Password reset email sent!', 'OK', { duration: 3000 });
        this.mode.set('login');
      } else if (this.mode() === 'signup') {
        await this.auth.signup(name || 'Owner', email, password || '');
        await this.afterLogin();
      } else {
        await this.auth.login(email, password || '');
        await this.afterLogin();
      }
    } catch (e: any) {
      this.snack.open(e?.message || 'Authentication failed', 'Close', { duration: 4000 });
    } finally {
      this.loading.set(false);
    }
  }

  async devLogin(): Promise<void> {
    this.loading.set(true);
    try {
      this.auth.loginDev(this.form.value.email || 'owner@tubill.in', this.form.value.name || 'Demo Owner');
      await this.afterLogin();
    } catch (e: any) {
      this.snack.open(e?.message || 'Dev login failed. Ensure backend is running.', 'Close', { duration: 4000 });
    } finally {
      this.loading.set(false);
    }
  }

  private async afterLogin(): Promise<void> {
    await this.api.loadSession();
    if (this.auth.activeBusiness()) {
      await this.router.navigate(['/dashboard']);
    } else {
      await this.router.navigate(['/onboarding']);
    }
  }
}
