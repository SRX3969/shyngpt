import React, { useEffect, useRef, useState } from 'react';
import { anyApi } from 'convex/server';
import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword,
} from '@convex-dev/auth/methods/username-password/react';
import { useSignInWithGoogle } from '@convex-dev/auth/methods/google/react';
import { Lock, User, X } from 'lucide-react';
import { ShynLogo } from './ShynLogo';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

function formatAuthError(userError: { error: string; minimumLength?: number; retryAfterMs?: number }): string {
  switch (userError.error) {
    case 'INVALID_CREDENTIALS':
    case 'USER_NOT_FOUND':
      return 'Invalid username or password.';
    case 'PASSWORD_TOO_SHORT':
      return `Password must be at least ${userError.minimumLength ?? 8} characters.`;
    case 'PASSWORD_TOO_LONG':
      return 'Password is too long.';
    case 'PASSWORD_HAS_SURROUNDING_WHITESPACE':
      return 'Password cannot start or end with spaces.';
    case 'USERNAME_TAKEN':
      return 'That username is already taken. Try another one or sign in.';
    case 'USERNAME_INVALID':
      return 'Username can only contain letters, numbers, underscores, or hyphens.';
    case 'RATE_LIMITED':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return 'Authentication failed. Make sure Convex functions are deployed (`npx convex dev`).';
  }
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { signIn: signInPassword, pending: signingIn } = useSignInWithUsernamePassword(
    anyApi.auth as any
  );
  const { signUp: signUpPassword, pending: signingUp } = useSignUpWithUsernamePassword(
    anyApi.auth as any
  );
  const { signIn: signInGoogle } = useSignInWithGoogle(anyApi.auth as any);

  const dialogRef = useRef<HTMLDialogElement>(null);

  const [flow, setFlow] = useState<'signIn' | 'signUp'>('signIn');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [googlePending, setGooglePending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loading = signingIn || signingUp || googlePending;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Please enter a username.');
      return;
    }

    const result =
      flow === 'signIn'
        ? await signInPassword({ username: cleanUser, password })
        : await signUpPassword({ username: cleanUser, password });

    if (result.status === 'complete') {
      onClose();
    } else {
      setError(formatAuthError(result.userError));
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGooglePending(true);
    try {
      const res = await signInGoogle();
      if (res && 'error' in res && res.error) {
        setError('Google sign-in is not configured yet in Convex environment variables.');
        setGooglePending(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in is not configured yet in Convex environment variables.'
      );
      setGooglePending(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog auth-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="auth-dialog-title"
    >
      <div className="dialog-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="brand-avatar" aria-hidden="true">
            <ShynLogo variant="mark" />
          </span>
          <h2 id="auth-dialog-title">
            {flow === 'signIn' ? 'Sign in to ShynGPT' : 'Create your ShynGPT account'}
          </h2>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sign in">
          <X size={16} />
        </button>
      </div>

      <div className="dialog-body">
        <p className="field-help" style={{ fontSize: 13 }}>
          Save your conversations, uploaded files, study notes, and flashcards permanently in the
          cloud across devices.
        </p>

        {error ? (
          <div className="error-banner" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <button
          type="button"
          className="auth-google-btn"
          disabled={loading}
          onClick={handleGoogleSignIn}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="auth-divider">
          <span>or with username &amp; password</span>
        </div>

        <form onSubmit={handlePasswordSubmit} className="auth-form">
          <div className="field-group">
            <label htmlFor="auth-username">Username</label>
            <div className="auth-input-wrap">
              <User size={14} aria-hidden="true" />
              <input
                id="auth-username"
                name="username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. shreeram"
                autoComplete="username"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="auth-password">Password</label>
            <div className="auth-input-wrap">
              <Lock size={14} aria-hidden="true" />
              <input
                id="auth-password"
                name="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={flow === 'signUp' ? 'At least 8 characters' : 'Enter your password'}
                autoComplete={flow === 'signUp' ? 'new-password' : 'current-password'}
              />
            </div>
          </div>

          <button type="submit" className="accent-btn auth-submit-btn" disabled={loading}>
            {loading
              ? 'Please wait...'
              : flow === 'signIn'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        <div className="auth-switch-row">
          <span>{flow === 'signIn' ? "Don't have an account?" : 'Already have an account?'}</span>
          <button
            type="button"
            className="auth-switch-link"
            onClick={() => {
              setError(null);
              setFlow((f) => (f === 'signIn' ? 'signUp' : 'signIn'));
            }}
          >
            {flow === 'signIn' ? 'Create one' : 'Sign in'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
