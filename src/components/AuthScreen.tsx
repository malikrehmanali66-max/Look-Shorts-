import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import React, { useState } from 'react';
import { auth, googleProvider } from '../firebase';
import { LookShortsLogo } from './LookShortsLogo';

type AuthMode = 'login' | 'signup';

function formatAuthError(err: unknown): { message: string; showConsoleHint: boolean } {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/operation-not-allowed') {
    return {
      message:
        'Email/Password sign-in is not yet enabled in your Firebase project. Enable Email/Password under Firebase Console > Authentication > Sign-in method, or use Continue with Google.',
      showConsoleHint: true,
    };
  }
  if (code === 'auth/popup-closed-by-user') {
    return { message: 'Google sign-in popup was closed before completing.', showConsoleHint: false };
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return { message: 'Invalid email or password. Please check your credentials.', showConsoleHint: false };
  }
  if (code === 'auth/email-already-in-use') {
    return { message: 'An account with this email already exists. Try logging in instead.', showConsoleHint: false };
  }
  if (code === 'auth/weak-password') {
    return { message: 'Password must be at least 6 characters long.', showConsoleHint: false };
  }
  if (code === 'auth/invalid-email') {
    return { message: 'Please enter a valid email address.', showConsoleHint: false };
  }
  return { message: msg.replace('Firebase: ', ''), showConsoleHint: false };
}

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{ message: string; showConsoleHint: boolean } | null>(
    null,
  );

  const handleGoogleLogin = async () => {
    setErrorInfo(null);
    setLoadingGoogle(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorInfo(formatAuthError(err));
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);

    if (!email.trim() || !password) {
      setErrorInfo({ message: 'Please enter both email and password.', showConsoleHint: false });
      return;
    }

    if (mode === 'signup' && displayName.trim().length < 2) {
      setErrorInfo({
        message: 'Please enter a display name (at least 2 characters).',
        showConsoleHint: false,
      });
      return;
    }

    setLoadingEmail(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (cred.user && displayName.trim()) {
          await updateProfile(cred.user, {
            displayName: displayName.trim().slice(0, 60),
          });
        }
      }
    } catch (err) {
      setErrorInfo(formatAuthError(err));
    } finally {
      setLoadingEmail(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070709] text-zinc-100 flex flex-col lg:flex-row">
      {/* Desktop Visual Showcase Panel */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden border-r border-white/10 bg-[#0B0C10] p-12 flex-col justify-between">
        <LookShortsLogo size="lg" />

        <div className="my-auto py-10 max-w-lg space-y-6">
          <h1
            className="text-4xl xl:text-5xl font-extrabold tracking-tight text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Short-form motion, framed for the vertical canvas.
          </h1>
          <p className="text-base text-zinc-400 leading-relaxed max-w-md">
            Discover vertical stories from independent creators, publish your own reels, and keep
            every thread curated with real-time content triage.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              {
                src: '/src/assets/images/short_urban_skate_1796481956088.jpg',
                label: 'Night Skate',
                author: '@kenji.skate',
              },
              {
                src: '/src/assets/images/short_culinary_ramen_1796481956655.jpg',
                label: 'Smoked Broth',
                author: '@haruto.kitchen',
              },
              {
                src: '/src/assets/images/short_alpine_trail_1796481956599.jpg',
                label: 'Alpine Ridge',
                author: '@elena.peaks',
              },
            ].map((card) => (
              <div
                key={card.label}
                className="relative aspect-[9/16] rounded-2xl overflow-hidden border border-white/10 bg-[#14151B]"
              >
                <img
                  src={card.src}
                  alt={card.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <div className="absolute bottom-2.5 left-2.5 right-2.5">
                  <p className="text-xs font-semibold text-white truncate">{card.label}</p>
                  <p className="text-[11px] text-zinc-300 truncate">{card.author}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          Look Shorts · Vertical Video Feed
        </p>
      </div>

      {/* Authentication Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-[400px] space-y-7">
          <div className="flex flex-col items-center lg:items-start gap-4">
            <div className="lg:hidden">
              <LookShortsLogo size="lg" />
            </div>
            <div className="text-center lg:text-left space-y-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-white">
                {mode === 'login' ? 'Sign in to Look Shorts' : 'Create your Look Shorts account'}
              </h2>
              <p className="text-sm text-zinc-400">
                {mode === 'login'
                  ? 'Watch, like, comment, and follow creators.'
                  : 'Join the vertical feed and publish your first short.'}
              </p>
            </div>
          </div>

          {/* Segmented Mode Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#111216] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorInfo(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#1D1E26] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorInfo(null);
              }}
              className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-[#1D1E26] text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Login with Google */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loadingGoogle || loadingEmail}
            className="w-full min-h-[48px] px-4 rounded-xl bg-white text-zinc-950 font-semibold text-sm flex items-center justify-center gap-3 hover:bg-zinc-200 active:scale-[0.99] transition-all disabled:opacity-60"
          >
            {loadingGoogle ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>Login with Google</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-white/10" />
            <span>or use email &amp; password</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {errorInfo && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 leading-relaxed space-y-1.5"
            >
              <p>{errorInfo.message}</p>
              {errorInfo.showConsoleHint && (
                <p className="text-rose-300/80">
                  Tip: Firebase Console &rarr; Authentication &rarr; Sign-in method &rarr; Add new
                  provider &rarr; Email/Password &rarr; Enable.
                </p>
              )}
            </div>
          )}

          {/* Email & Password Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-300">
                  Display Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={60}
                  placeholder="Alex Rivera"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#111216] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#111216] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[46px] pl-3.5 pr-12 rounded-xl bg-[#111216] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FE2C55]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center text-zinc-400 hover:text-zinc-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingEmail || loadingGoogle}
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#FE2C55] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#ff3d63] active:scale-[0.99] transition-all disabled:opacity-60"
            >
              {loadingEmail && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'login' ? 'Login with Email' : 'Create Account'}</span>
            </button>
          </form>

          <p className="text-center text-xs text-zinc-400">
            {mode === 'login' ? (
              <>
                New to Look Shorts?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorInfo(null);
                  }}
                  className="text-white font-semibold hover:underline"
                >
                  Sign Up
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorInfo(null);
                  }}
                  className="text-white font-semibold hover:underline"
                >
                  Log In
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
