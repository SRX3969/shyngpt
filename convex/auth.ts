import { setupConvexAuth } from '@convex-dev/auth/server';
import { setupUsernamePassword } from '@convex-dev/auth/methods/username-password/server';
import { setupGoogle } from '@convex-dev/auth/methods/google/server';
import { anyApi } from 'convex/server';

// Using anyApi/components placeholder until `npx convex dev` generates `_generated/api`
const components = anyApi as any;
const internal = anyApi as any;

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

export const { signUpWithUsernamePassword, signInWithUsernamePassword } =
  setupUsernamePassword(auth, {
    component: components.authPassword,
    usernameComponent: components.authUsername,
  }).attachUserCallbacks({ createUser: internal.users.createUserPassword });

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: [
    'http://localhost:5173',
    'http://127.0.0.1:8000',
    'https://shyngpt-jinq.vercel.app',
  ],
}).attachUserCallbacks({ createUser: internal.users.createUserGoogle });
