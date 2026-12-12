import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { initializeApp } from 'firebase/app';
import {
  Auth,
  User,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile
} from 'firebase/auth';
import { Business, UserProfile } from '@tubill/shared';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private firebaseAuth: Auth | null = null;
  readonly firebaseUser = signal<User | null>(null);
  readonly devToken = signal<string | null>(localStorage.getItem('tubill_dev_token'));
  readonly profile = signal<UserProfile | null>(null);
  readonly businesses = signal<Business[]>([]);
  readonly activeBusiness = signal<Business | null>(null);
  readonly initialized = signal(false);

  constructor(private readonly router: Router) {
    if (environment.firebase.apiKey && environment.firebase.apiKey !== 'YOUR_FIREBASE_API_KEY') {
      const app = initializeApp(environment.firebase);
      this.firebaseAuth = getAuth(app);
      onAuthStateChanged(this.firebaseAuth, async (user) => {
        this.firebaseUser.set(user);
        this.initialized.set(true);
      });
    } else {
      this.initialized.set(true);
    }
  }

  isLoggedIn(): boolean {
    return Boolean(this.firebaseUser() || this.devToken());
  }

  async getIdToken(): Promise<string | null> {
    const fbUser = this.firebaseUser();
    if (fbUser) {
      return fbUser.getIdToken();
    }
    return this.devToken();
  }

  async login(email: string, password: string): Promise<void> {
    if (!this.firebaseAuth) {
      throw new Error('Firebase is not configured. Use Quick Dev Login or configure environment.ts.');
    }
    await signInWithEmailAndPassword(this.firebaseAuth, email, password);
  }

  async signup(name: string, email: string, password: string): Promise<void> {
    if (!this.firebaseAuth) {
      throw new Error('Firebase is not configured. Use Quick Dev Login or configure environment.ts.');
    }
    const cred = await createUserWithEmailAndPassword(this.firebaseAuth, email, password);
    await updateProfile(cred.user, { displayName: name });
  }

  async resetPassword(email: string): Promise<void> {
    if (!this.firebaseAuth) {
      throw new Error('Firebase is not configured.');
    }
    await sendPasswordResetEmail(this.firebaseAuth, email);
  }

  async changePassword(newPassword: string): Promise<void> {
    const user = this.firebaseUser();
    if (!user) throw new Error('Password change requires Firebase session.');
    await updatePassword(user, newPassword);
  }

  loginDev(email = 'owner@tubill.in', name = 'Demo Owner'): void {
    const uid = 'dev_' + btoa(email).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const token = `dev:${uid}:${email}:${name}`;
    localStorage.setItem('tubill_dev_token', token);
    this.devToken.set(token);
  }

  setSessionData(profile: UserProfile, businesses: Business[]): void {
    this.profile.set(profile);
    this.businesses.set(businesses);
    const savedId = localStorage.getItem('tubill_business_id') || profile.defaultBusinessId;
    const found = businesses.find((b) => b.id === savedId) || businesses[0] || null;
    this.setActiveBusiness(found);
  }

  setActiveBusiness(business: Business | null): void {
    this.activeBusiness.set(business);
    if (business) {
      localStorage.setItem('tubill_business_id', business.id);
    } else {
      localStorage.removeItem('tubill_business_id');
    }
  }

  async logout(): Promise<void> {
    if (this.firebaseAuth && this.firebaseUser()) {
      await signOut(this.firebaseAuth);
    }
    localStorage.removeItem('tubill_dev_token');
    localStorage.removeItem('tubill_business_id');
    this.devToken.set(null);
    this.profile.set(null);
    this.businesses.set([]);
    this.activeBusiness.set(null);
    await this.router.navigate(['/auth/login']);
  }
}
