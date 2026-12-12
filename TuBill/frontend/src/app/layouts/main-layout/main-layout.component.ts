import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { AuthService } from '../../core/services/auth.service';
import { I18nService } from '../../core/services/i18n.service';
import { SyncService } from '../../core/services/sync.service';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    MatIconModule,
    MatButtonModule,
    MatMenuModule,
    MatSnackBarModule,
    TranslatePipe
  ],
  template: `
    <div class="tb-shell">
      <!-- Desktop Sidebar -->
      <aside class="tb-sidebar" [class.open]="mobileMenuOpen()">
        <div class="tb-brand">
          <div class="tb-logo">T</div>
          <div>
            <div class="tb-brand-name">{{ 'app.name' | t }}</div>
            <div class="tb-brand-sub">{{ auth.activeBusiness()?.businessName || ('app.tagline' | t) }}</div>
          </div>
        </div>

        <nav class="tb-nav">
          @for (item of navItems; track item.route) {
            <a
              [routerLink]="item.route"
              routerLinkActive="active"
              class="tb-nav-item"
              (click)="mobileMenuOpen.set(false)"
            >
              <mat-icon>{{ item.icon }}</mat-icon>
              <span>{{ item.label | t }}</span>
            </a>
          }
        </nav>

        <div class="tb-sidebar-footer">
          <button mat-stroked-button class="w-full" (click)="auth.logout()">
            <mat-icon>logout</mat-icon>
            {{ 'nav.logout' | t }}
          </button>
        </div>
      </aside>

      <!-- Main Content -->
      <div class="tb-main">
        <header class="tb-topbar">
          <div class="tb-topbar-left">
            <button mat-icon-button class="tb-menu-btn" (click)="mobileMenuOpen.set(!mobileMenuOpen())">
              <mat-icon>menu</mat-icon>
            </button>
            <span class="tb-biz-pill">{{ auth.activeBusiness()?.businessName || 'TuBill' }}</span>
          </div>

          <div class="tb-topbar-right">
            <!-- Sync & Connectivity Badge -->
            <button
              mat-button
              class="tb-status-pill"
              [class.offline]="!sync.isOnline()"
              (click)="manualSync()"
              [title]="'Sync offline drafts'"
            >
              <mat-icon>{{ sync.isOnline() ? 'cloud_done' : 'cloud_off' }}</mat-icon>
              <span>
                @if (!sync.isOnline()) {
                  {{ 'status.offline' | t }}
                } @else if (sync.syncState() === 'syncing') {
                  {{ 'status.syncing' | t }}
                } @else if (sync.pendingCount() > 0) {
                  {{ 'status.pending' | t }} ({{ sync.pendingCount() }})
                } @else {
                  {{ 'status.online' | t }}
                }
              </span>
            </button>

            <!-- Language Toggle (EN / HI) -->
            <button mat-stroked-button (click)="i18n.toggleLanguage()" class="tb-lang-btn">
              {{ i18n.lang() === 'en' ? 'हिंदी' : 'EN' }}
            </button>

            <!-- Dark Mode Toggle -->
            <button mat-icon-button (click)="toggleTheme()" aria-label="Toggle theme">
              <mat-icon>{{ darkMode() ? 'light_mode' : 'dark_mode' }}</mat-icon>
            </button>

            <button mat-flat-button color="primary" routerLink="/sales" class="tb-quick-bill-btn">
              <mat-icon>add_shopping_cart</mat-icon>
              <span>{{ 'nav.sales' | t }}</span>
            </button>
          </div>
        </header>

        <main class="tb-content">
          <router-outlet />
        </main>

        <!-- Mobile Bottom Navigation -->
        <nav class="tb-bottom-nav">
          <a routerLink="/dashboard" routerLinkActive="active">
            <mat-icon>dashboard</mat-icon>
            <span>{{ 'nav.dashboard' | t }}</span>
          </a>
          <a routerLink="/sales" routerLinkActive="active">
            <mat-icon>point_of_sale</mat-icon>
            <span>{{ 'nav.sales' | t }}</span>
          </a>
          <a routerLink="/invoices" routerLinkActive="active">
            <mat-icon>receipt_long</mat-icon>
            <span>{{ 'nav.invoices' | t }}</span>
          </a>
          <a routerLink="/products" routerLinkActive="active">
            <mat-icon>inventory_2</mat-icon>
            <span>{{ 'nav.products' | t }}</span>
          </a>
          <a routerLink="/reports" routerLinkActive="active">
            <mat-icon>bar_chart</mat-icon>
            <span>{{ 'nav.reports' | t }}</span>
          </a>
        </nav>
      </div>
    </div>
  `,
  styles: [`
    .tb-shell { display: flex; min-height: 100vh; }
    .tb-sidebar {
      width: 248px; background: #0f172a; color: #e2e8f0;
      display: flex; flex-direction: column; flex-shrink: 0;
      position: sticky; top: 0; height: 100vh;
    }
    .tb-brand { display: flex; align-items: center; gap: 12px; padding: 20px 16px; border-bottom: 1px solid #1e293b; }
    .tb-logo {
      width: 38px; height: 38px; border-radius: 10px; background: linear-gradient(135deg, #2563eb, #14b8a6);
      display: grid; place-items: center; font-weight: 800; font-size: 1.2rem; color: #fff;
    }
    .tb-brand-name { font-weight: 700; font-size: 1.05rem; color: #fff; }
    .tb-brand-sub { font-size: 0.75rem; color: #94a3b8; max-width: 165px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tb-nav { flex: 1; overflow-y: auto; padding: 12px 10px; display: flex; flex-direction: column; gap: 4px; }
    .tb-nav-item {
      display: flex; align-items: center; gap: 12px; padding: 10px 12px;
      border-radius: 8px; color: #cbd5e1; text-decoration: none; font-size: 0.9rem; font-weight: 500;
      transition: background 0.15s, color 0.15s;
    }
    .tb-nav-item:hover { background: #1e293b; color: #fff; }
    .tb-nav-item.active { background: #1d4ed8; color: #fff; }
    .tb-sidebar-footer { padding: 12px; border-top: 1px solid #1e293b; }
    .w-full { width: 100%; color: #e2e8f0 !important; border-color: #334155 !important; }
    .tb-main { flex: 1; display: flex; flex-direction: column; min-width: 0; }
    .tb-topbar {
      height: 60px; background: #fff; border-bottom: 1px solid #e2e8f0;
      display: flex; align-items: center; justify-content: space-between; padding: 0 16px;
      position: sticky; top: 0; z-index: 20;
    }
    :host-context(body.dark-theme) .tb-topbar { background: #1e293b; border-bottom-color: #334155; }
    .tb-topbar-left, .tb-topbar-right { display: flex; align-items: center; gap: 8px; }
    .tb-menu-btn { display: none; }
    .tb-biz-pill { font-weight: 600; font-size: 0.95rem; }
    .tb-status-pill { font-size: 0.8rem; color: #166534; }
    .tb-status-pill.offline { color: #b91c1c; }
    .tb-content { flex: 1; }
    .tb-bottom-nav { display: none; }
    @media (max-width: 900px) {
      .tb-sidebar { position: fixed; left: -260px; z-index: 50; transition: left 0.2s ease; }
      .tb-sidebar.open { left: 0; }
      .tb-menu-btn { display: inline-flex; }
      .tb-quick-bill-btn span { display: none; }
      .tb-bottom-nav {
        display: grid; grid-template-columns: repeat(5, 1fr);
        position: fixed; bottom: 0; left: 0; right: 0; height: 62px;
        background: #fff; border-top: 1px solid #e2e8f0; z-index: 30;
      }
      :host-context(body.dark-theme) .tb-bottom-nav { background: #1e293b; border-top-color: #334155; }
      .tb-bottom-nav a {
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        text-decoration: none; color: #64748b; font-size: 0.68rem; gap: 2px;
      }
      .tb-bottom-nav a.active { color: #1d4ed8; font-weight: 600; }
    }
  `]
})
export class MainLayoutComponent {
  readonly auth = inject(AuthService);
  readonly i18n = inject(I18nService);
  readonly sync = inject(SyncService);
  private readonly snack = inject(MatSnackBar);

  readonly mobileMenuOpen = signal(false);
  readonly darkMode = signal(localStorage.getItem('tubill_theme') === 'dark');

  readonly navItems = [
    { route: '/dashboard', icon: 'dashboard', label: 'nav.dashboard' },
    { route: '/sales', icon: 'point_of_sale', label: 'nav.sales' },
    { route: '/invoices', icon: 'receipt_long', label: 'nav.invoices' },
    { route: '/purchases', icon: 'shopping_bag', label: 'nav.purchases' },
    { route: '/products', icon: 'inventory_2', label: 'nav.products' },
    { route: '/inventory', icon: 'warehouse', label: 'nav.inventory' },
    { route: '/customers', icon: 'groups', label: 'nav.customers' },
    { route: '/suppliers', icon: 'local_shipping', label: 'nav.suppliers' },
    { route: '/payments', icon: 'payments', label: 'nav.payments' },
    { route: '/expenses', icon: 'account_balance_wallet', label: 'nav.expenses' },
    { route: '/reports', icon: 'bar_chart', label: 'nav.reports' },
    { route: '/settings', icon: 'settings', label: 'nav.settings' }
  ];

  constructor() {
    if (this.darkMode()) {
      document.body.classList.add('dark-theme');
    }
  }

  toggleTheme(): void {
    const next = !this.darkMode();
    this.darkMode.set(next);
    document.body.classList.toggle('dark-theme', next);
    localStorage.setItem('tubill_theme', next ? 'dark' : 'light');
  }

  async manualSync(): Promise<void> {
    if (!this.sync.isOnline()) {
      this.snack.open('You are currently offline. Drafts will sync when online.', 'OK', { duration: 3000 });
      return;
    }
    const count = await this.sync.syncPendingDrafts();
    this.snack.open(
      count > 0 ? `Synced ${count} offline draft(s)` : 'Everything is up to date',
      'OK',
      { duration: 2500 }
    );
  }
}
