import { Business, BusinessMember } from '@tubill/shared';
import { DataStore } from '../repositories/datastore';

export interface EnvBindings {
  ENVIRONMENT?: string;
  DEV_MODE?: string;
  CORS_ORIGIN?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_CLIENT_EMAIL?: string;
  FIREBASE_PRIVATE_KEY?: string;
}

export interface AuthUser {
  uid: string;
  email: string;
  name?: string;
}

export interface AppVariables {
  user: AuthUser;
  businessId?: string;
  business?: Business;
  membership?: BusinessMember;
  db: DataStore;
  requestId: string;
}

export type AppContextEnv = {
  Bindings: EnvBindings;
  Variables: AppVariables;
};
