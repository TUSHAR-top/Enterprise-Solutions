import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ApiService } from '../services/api.service';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const api = inject(ApiService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/auth/login']);
  }

  if (!auth.profile()) {
    try {
      await api.loadSession();
    } catch {
      return router.createUrlTree(['/auth/login']);
    }
  }

  return true;
};

export const businessGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.activeBusiness()) {
    return router.createUrlTree(['/onboarding']);
  }
  return true;
};
