import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConvexReactClient } from 'convex/react';
import { anyApi } from 'convex/server';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './App';

const DEFAULT_CONVEX_URL = 'https://avid-beagle-563.convex.cloud';
const convexUrl = import.meta.env.VITE_CONVEX_URL || DEFAULT_CONVEX_URL;
const convex = new ConvexReactClient(convexUrl);

const authApi = {
  refreshSession: anyApi.auth.refreshSession,
  signOut: anyApi.auth.signOut,
  isAuthenticated: anyApi.auth.isAuthenticated,
} as any;

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#0E0E0E',
            color: '#FFFFFF',
            fontFamily: 'system-ui, sans-serif',
            textAlign: 'center',
            gap: 12,
          }}
        >
          <h1 style={{ margin: 0, fontSize: 20 }}>ShynGPT hit a startup error</h1>
          <p style={{ margin: 0, color: '#8C8C8C', maxWidth: 480, fontSize: 14 }}>
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.2)',
              background: '#2F6BFF',
              color: '#FFFFFF',
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <ConvexAuthProvider client={convex} api={authApi}>
        <App />
      </ConvexAuthProvider>
    </RootErrorBoundary>
  </StrictMode>
);
