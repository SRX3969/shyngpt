import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexReactClient } from 'convex/react';
import { anyApi } from 'convex/server';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './App';

const convexUrl = import.meta.env.VITE_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

const authApi = {
  refreshSession: anyApi.auth.refreshSession,
  signOut: anyApi.auth.signOut,
  isAuthenticated: anyApi.auth.isAuthenticated,
} as any;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {convex ? (
      <ConvexAuthProvider client={convex} api={authApi}>
        <App />
      </ConvexAuthProvider>
    ) : (
      <App />
    )}
  </StrictMode>
);
