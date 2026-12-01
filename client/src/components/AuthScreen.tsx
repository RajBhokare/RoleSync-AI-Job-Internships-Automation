import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Mail, User as UserIcon } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { BrandLogo } from './ui/BrandLogo';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
  onAuthenticated: () => Promise<void>;
}

export function AuthScreen({
  initialMode = 'login',
  onBackToLanding,
  onAuthenticated,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        mode === 'login' ? { email, password } : { email, password, fullName };
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const check = await apiFetch<{ configured: boolean; url?: string }>('/api/auth/google');
      if (check.configured && check.url) {
        window.location.href = check.url;
        return;
      }
      const sandboxRes = await apiFetch<{ token: string }>('/api/auth/google/sandbox', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setAuthToken(sandboxRes.token);
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed');
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/demo', { method: 'POST' });
      setAuthToken(res.token);
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start demo workspace');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#09090B] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left: Restrained Product Overview */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="lg:col-span-6 space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2.5">
              <BrandLogo className="w-7 h-7" />
              <span className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                RoleSync
              </span>
            </div>
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="px-2.5 py-1 rounded-lg btn-secondary text-xs inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3 h-3" />
                Overview
              </button>
            )}
          </div>

          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 leading-[1.15]">
            Live internships, automated applications, and a zero-noise career inbox.
          </h1>

          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Discover verified tech opportunities across Unstop, Internshala, Remotive, Arbeitnow,
            and LinkedIn—filtered by CGPA, graduation batch, and skill match.
          </p>

          <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-white/[0.08]">
            {[
              'HTTP-verified apply links with automatic expiration sweeping',
              'Tailored 3-sentence pitches with cross-platform duplicate blocking',
              'Read-only Gmail sync filtering OAs, interviews, offers & rejections',
            ].map((point) => (
              <div
                key={point}
                className="flex items-center gap-2.5 text-xs text-zinc-700 dark:text-zinc-300"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0" />
                <span>{point}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Right: Clean Auth Card */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: 'easeOut', delay: 0.04 }}
          className="lg:col-span-6"
        >
          <div className="surface-card rounded-xl p-6 sm:p-7 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {mode === 'login' ? 'Sign in to RoleSync' : 'Create your RoleSync account'}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {mode === 'login'
                    ? 'Enter your credentials or launch the demo workspace.'
                    : 'Set up your profile and automation preferences.'}
                </p>
              </div>

              <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    mode === 'login'
                      ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    mode === 'register'
                      ? 'bg-white dark:bg-[#16161B] text-zinc-900 dark:text-zinc-100 shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            </div>

            {error && (
              <div className="mb-4 px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Priya Nair"
                      className="w-full pl-9 pr-3 py-2 rounded-lg input-field text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Email
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@university.edu"
                    className="w-full pl-9 pr-3 py-2 rounded-lg input-field text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 rounded-lg input-field text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 px-4 rounded-lg btn-primary text-xs flex items-center justify-center gap-2"
              >
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In'
                    : 'Create Account'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-[11px] text-zinc-400">
              <div className="h-px flex-1 bg-zinc-200 dark:bg-white/[0.08]" />
              <span>or</span>
              <div className="h-px flex-1 bg-zinc-200 dark:bg-white/[0.08]" />
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="w-full py-2 px-4 rounded-lg btn-secondary text-xs flex items-center justify-center gap-2"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                  <path
                    fill="#EA4335"
                    d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.7-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.1-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.8z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
                  />
                </svg>
                Continue with Google
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleDemoLogin}
                className="w-full py-2 px-4 rounded-lg btn-secondary text-xs flex items-center justify-center gap-2"
              >
                Explore Demo Workspace (Aarav Sharma)
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
