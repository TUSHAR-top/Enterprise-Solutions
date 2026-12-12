import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { ApiResponse } from '@tubill/shared';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private async buildHeaders(extra?: Record<string, string>): Promise<HttpHeaders> {
    const token = await this.auth.getIdToken();
    const businessId = this.auth.activeBusiness()?.id;
    let headers = new HttpHeaders({ 'Content-Type': 'application/json', ...(extra || {}) });
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    if (businessId) headers = headers.set('X-Business-Id', businessId);
    return headers;
  }

  async get<T>(path: string): Promise<T> {
    const headers = await this.buildHeaders();
    const res = await firstValueFrom(
      this.http.get<ApiResponse<T>>(`${environment.apiUrl}${path}`, { headers })
    );
    if (!res.success) throw new Error(res.error.message);
    return res.data;
  }

  async post<T>(path: string, body: unknown, idempotencyKey?: string): Promise<T> {
    const extra = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined;
    const headers = await this.buildHeaders(extra);
    const res = await firstValueFrom(
      this.http.post<ApiResponse<T>>(`${environment.apiUrl}${path}`, body, { headers })
    );
    if (!res.success) throw new Error(res.error.message);
    return res.data;
  }

  async put<T>(path: string, body: unknown): Promise<T> {
    const headers = await this.buildHeaders();
    const res = await firstValueFrom(
      this.http.put<ApiResponse<T>>(`${environment.apiUrl}${path}`, body, { headers })
    );
    if (!res.success) throw new Error(res.error.message);
    return res.data;
  }

  async delete<T>(path: string): Promise<T> {
    const headers = await this.buildHeaders();
    const res = await firstValueFrom(
      this.http.delete<ApiResponse<T>>(`${environment.apiUrl}${path}`, { headers })
    );
    if (!res.success) throw new Error(res.error.message);
    return res.data;
  }

  async loadSession(): Promise<void> {
    const data = await this.get<{ profile: any; businesses: any[] }>('/auth/me');
    this.auth.setSessionData(data.profile, data.businesses);
  }
}
