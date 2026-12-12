import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Invoice, formatINR } from '@tubill/shared';
import { TranslatePipe } from '../../core/pipes/translate.pipe';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { OfflineDraftInvoice } from '../../core/services/offline-db.service';
import { PdfService } from '../../core/services/pdf.service';
import { SyncService } from '../../core/services/sync.service';

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatSnackBarModule, TranslatePipe],
  template: `
    <div class="tb-page">
      <div class="tb-page-header">
        <h1 class="tb-page-title">{{ 'nav.invoices' | t }}</h1>
        @if (offlineDrafts().length > 0) {
          <button mat-flat-button color="accent" (click)="syncNow()">
            <mat-icon>sync</mat-icon> Sync Offline Drafts ({{ offlineDrafts().length }})
          </button>
        }
      </div>

      @if (offlineDrafts().length > 0) {
        <div class="tb-card" style="margin-bottom: 16px; border-color: #f59e0b;">
          <h3>Offline Drafts (Pending Server Sync)</h3>
          <table class="tb-table">
            <thead><tr><th>Customer</th><th>Est. Total</th><th>Status</th><th>Error</th></tr></thead>
            <tbody>
              @for (d of offlineDrafts(); track d.localId) {
                <tr>
                  <td>{{ d.customerName }}</td>
                  <td>{{ inr(d.grandTotalPaise) }}</td>
                  <td><span class="tb-badge tb-badge-warn">{{ d.syncStatus }}</span></td>
                  <td>{{ d.lastError || '-' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      <div class="tb-card">
        <div class="tb-table-wrap">
          <table class="tb-table">
            <thead>
              <tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Type</th><th>Status</th><th>Total</th><th>Due</th><th>Actions</th></tr>
            </thead>
            <tbody>
              @for (inv of invoices(); track inv.id) {
                <tr>
                  <td><strong>{{ inv.invoiceNumber || 'DRAFT' }}</strong></td>
                  <td>{{ inv.invoiceDate }}</td>
                  <td>{{ inv.customerName }}</td>
                  <td>{{ inv.invoiceType }}</td>
                  <td>
                    <span class="tb-badge"
                      [ngClass]="inv.status === 'finalized' ? 'tb-badge-success' : inv.status === 'cancelled' ? 'tb-badge-danger' : 'tb-badge-warn'">
                      {{ inv.status | uppercase }}
                    </span>
                  </td>
                  <td>{{ inr(inv.grandTotalPaise) }}</td>
                  <td>{{ inr(inv.balanceDuePaise) }}</td>
                  <td style="white-space:nowrap;">
                    <button mat-icon-button (click)="pdf.downloadInvoice(inv)" title="Download PDF"><mat-icon>picture_as_pdf</mat-icon></button>
                    <button mat-icon-button (click)="pdf.printInvoice(inv)" title="Print"><mat-icon>print</mat-icon></button>
                    <button mat-icon-button (click)="shareWhatsapp(inv)" title="WhatsApp"><mat-icon>share</mat-icon></button>
                    @if (inv.status === 'draft') {
                      <button mat-button color="primary" (click)="finalize(inv)">Finalize</button>
                    }
                    @if (inv.status === 'finalized') {
                      <button mat-icon-button color="warn" (click)="cancel(inv)" title="Cancel Invoice"><mat-icon>cancel</mat-icon></button>
                    }
                  </td>
                </tr>
              }
              @if (invoices().length === 0) {
                <tr><td colspan="8" class="tb-empty">No invoices created yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `
})
export class InvoicesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly sync = inject(SyncService);
  private readonly snack = inject(MatSnackBar);
  readonly pdf = inject(PdfService);

  readonly invoices = signal<Invoice[]>([]);
  readonly offlineDrafts = signal<OfflineDraftInvoice[]>([]);

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    const biz = this.auth.activeBusiness();
    if (biz) {
      this.offlineDrafts.set(await this.sync.getOfflineDrafts(biz.id));
    }
    if (this.sync.isOnline()) {
      this.invoices.set(await this.api.get<Invoice[]>('/invoices'));
    }
  }

  async finalize(inv: Invoice): Promise<void> {
    await this.api.post(`/invoices/${inv.id}/finalize`, {});
    this.snack.open('Invoice finalized', 'OK', { duration: 2500 });
    await this.load();
  }

  async cancel(inv: Invoice): Promise<void> {
    const reason = prompt('Reason for cancelling this invoice?', 'Customer request');
    if (!reason) return;
    await this.api.post(`/invoices/${inv.id}/cancel`, { reason });
    this.snack.open('Invoice cancelled & stock reversed', 'OK', { duration: 3000 });
    await this.load();
  }

  async syncNow(): Promise<void> {
    const count = await this.sync.syncPendingDrafts();
    this.snack.open(`Synced ${count} draft(s)`, 'OK', { duration: 2500 });
    await this.load();
  }

  shareWhatsapp(inv: Invoice): void {
    const text = `Invoice ${inv.invoiceNumber || 'DRAFT'} from ${inv.sellerSnapshot.businessName}\nTotal: ${formatINR(inv.grandTotalPaise)}\nDate: ${inv.invoiceDate}`;
    const phone = inv.customerMobile ? `91${inv.customerMobile.replace(/\D/g, '').slice(-10)}` : '';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
  }

  inr(p: number): string {
    return formatINR(p);
  }
}
