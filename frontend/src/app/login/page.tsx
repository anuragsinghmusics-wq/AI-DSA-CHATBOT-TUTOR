'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Code2,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  ChevronLeft,
  Check,
  Loader2,
  Layers,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';
import {
  loginUser,
  registerUser,
  demoLoginUser,
  getAuthMe,
} from '@/lib/api';

type AuthMode = 'login' | 'register';

const LANG_OPTIONS = [
  { id: 'cpp', label: 'C++' },
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JS' },
];

const CODE_PREVIEW: Array<{ text: string; color: string }> = [
  { text: 'class Solution {', color: 'text-slate-200' },
  { text: 'public:', color: 'text-orange-400' },
  { text: '    vector<int> twoSum(vector<int>& nums, int target) {', color: 'text-slate-300' },
  { text: '        unordered_map<int, int> seen;', color: 'text-blue-300' },
  { text: '        for (int i = 0; i < nums.size(); i++) {', color: 'text-slate-300' },
  { text: '            if (seen.count(target - nums[i]))', color: 'text-slate-300' },
  { text: '                return {seen[target - nums[i]], i};', color: 'text-emerald-300' },
  { text: '            seen[nums[i]] = i;', color: 'text-blue-300' },
  { text: '        }', color: 'text-slate-300' },
  { text: '    }', color: 'text-slate-300' },
  { text: '};', color: 'text-slate-200' },
];

function computeStrength(password: string): { score: number; label: string; color: string; text: string } {
  if (!password) return { score: 0, label: '', color: 'bg-slate-200', text: 'text-slate-400' };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500', text: 'text-red-600' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500', text: 'text-amber-600' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-emerald-500', text: 'text-emerald-600' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-600', text: 'text-emerald-700' };
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState('cpp');
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alreadyUser, setAlreadyUser] = useState<{ name: string; email: string } | null>(null);

  useEffect(() => {
    getAuthMe().then((u) => {
      if (u) setAlreadyUser({ name: u.name, email: u.email });
    });
  }, []);

  const strength = useMemo(() => computeStrength(password), [password]);

  const handleModeSwitch = (next: AuthMode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'register') {
        await registerUser({
          name: name.trim(),
          email: trimmedEmail,
          password,
          preferredLanguage,
          rememberMe,
        });
      } else {
        await loginUser({
          email: trimmedEmail,
          password,
          rememberMe,
        });
      }
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setIsDemoLoading(true);
    try {
      await demoLoginUser(rememberMe);
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in with demo account.');
    } finally {
      setIsDemoLoading(false);
    }
  };

  const isBusy = isSubmitting || isDemoLoading;

  return (
    <div className="min-h-screen h-screen overflow-y-auto flex flex-col lg:flex-row bg-white">
      {/* Left Brand / Product Showcase Panel (matches Figma D4SD2JNfRDypxoWOJ7WwcI) */}
      <div className="relative lg:w-[52%] min-h-[380px] lg:min-h-screen flex flex-col justify-between px-8 py-10 lg:px-14 lg:py-12 overflow-hidden bg-gradient-to-br from-[#0b1120] via-[#111827] to-[#1e1510]">
        {/* Ambient orange radial glows */}
        <div
          className="pointer-events-none absolute -top-28 -left-24 w-[520px] h-[520px] rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #f97316 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 right-0 w-[440px] h-[440px] rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #ea580c 0%, transparent 70%)' }}
        />

        {/* Brand Mark */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center shadow-lg shadow-brand-500/25">
            <Code2 className="w-5 h-5 text-white" />
          </div>
          <div className="flex flex-col leading-none">
            <span className="text-xl font-extrabold tracking-tight">
              <span className="text-orange-400">dee</span>
              <span className="text-white">bug</span>
            </span>
            <span className="text-[10px] font-bold tracking-[0.2em] text-slate-400 uppercase mt-0.5">
              AI DSA Tutor
            </span>
          </div>
        </div>

        {/* Hero Copy + IDE Preview Card */}
        <div className="relative z-10 my-10 lg:my-0 space-y-7 max-w-[580px]">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-orange-500/15 border border-orange-400/35 text-[11px] font-semibold text-orange-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Docker Piston Judge · 23 Runtimes Online
          </div>

          <div className="space-y-3.5">
            <h1 className="text-4xl lg:text-[44px] font-extrabold tracking-tight leading-[1.12] text-white">
              Think deeper.
              <br />
              Debug smarter.
              <br />
              Master DSA.
            </h1>
            <p className="text-sm lg:text-[15px] leading-relaxed text-slate-400 max-w-[520px]">
              Practice 2,900+ curated problems with a Socratic AI tutor that guides your intuition
              without spoiling the code — backed by real Docker compilation and submission tracking.
            </p>
          </div>

          {/* IDE Preview Card */}
          <div className="hidden sm:block rounded-2xl border border-slate-700/80 bg-slate-900/90 shadow-2xl overflow-hidden backdrop-blur-sm">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-800/90 border-b border-slate-700/60">
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500/85" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500/85" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/85" />
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  twoSum.cpp — c++ 10.2.0
                </span>
              </div>
              <span className="text-[10px] font-mono text-slate-500">harness</span>
            </div>

            <div className="px-5 py-4 font-mono text-xs leading-[1.6] space-y-0.5 overflow-x-auto">
              {CODE_PREVIEW.map((line, i) => (
                <div key={i} className={`whitespace-pre ${line.color}`}>
                  {line.text}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-emerald-950/50 border-t border-emerald-500/20">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold">
                <Check className="w-3 h-3 stroke-[3]" />
                Accepted
              </span>
              <span className="text-[11px] font-mono text-emerald-200/90">
                3/3 testcases passed · 18 ms CPU · Saved to SQLite
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Stats Row */}
        <div className="relative z-10 flex flex-wrap gap-8 pt-2">
          {[
            { value: '2,919+', label: 'LeetCode Problems' },
            { value: '23', label: 'Piston Runtimes' },
            { value: '5-Layer', label: 'Anti-Leak Safety' },
          ].map((stat) => (
            <div key={stat.label} className="flex flex-col">
              <span className="text-xl lg:text-2xl font-extrabold text-white tracking-tight">
                {stat.value}
              </span>
              <span className="text-xs font-medium text-slate-400">{stat.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16 lg:py-11 bg-white">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            Back to DSA Sheet
          </Link>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
            <ShieldCheck className="w-3 h-3" />
            scrypt + HttpOnly Session
          </span>
        </div>

        {/* Centered Auth Card */}
        <div className="w-full max-w-[420px] mx-auto my-8 space-y-5">
          {alreadyUser && (
            <div className="rounded-xl border border-orange-200 bg-orange-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-orange-950 truncate">
                  Signed in as {alreadyUser.name}
                </p>
                <p className="text-[11px] text-orange-800/80 truncate">{alreadyUser.email}</p>
              </div>
              <Link
                href="/"
                className="flex-shrink-0 px-2.5 py-1 rounded-lg bg-white border border-orange-200 text-brand-700 font-semibold hover:bg-orange-100 transition-colors"
              >
                Open App
              </Link>
            </div>
          )}

          {/* Segmented Tab Switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => handleModeSwitch('login')}
              className={`py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'login'
                  ? 'bg-white text-brand-600 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('register')}
              className={`py-2 rounded-lg text-xs font-bold transition-all ${
                mode === 'register'
                  ? 'bg-white text-brand-600 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* Heading */}
          <div className="space-y-1.5">
            <h2 className="text-[28px] font-extrabold tracking-tight text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h2>
            <p className="text-xs sm:text-[13px] text-slate-500 leading-relaxed">
              {mode === 'login'
                ? 'Sign in to continue solving with your AI tutor.'
                : 'Save your code submissions, memories, and DSA progress.'}
            </p>
          </div>

          {/* Inline Error */}
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 animate-fade-in">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-name"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Harsh Sharma"
                    autoComplete="name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Password
                </label>
                {mode === 'login' && (
                  <span className="text-[11px] font-medium text-slate-400">
                    Min 8 chars for new accounts
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {mode === 'register' && password.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((idx) => (
                      <div
                        key={idx}
                        className={`h-1 rounded-full transition-colors ${
                          idx <= strength.score ? strength.color : 'bg-slate-200'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-[11px] font-semibold ${strength.text}`}>
                    {strength.label}
                  </span>
                </div>
              )}
            </div>

            {mode === 'register' ? (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Preferred Language
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {LANG_OPTIONS.map((opt) => {
                    const active = preferredLanguage === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPreferredLanguage(opt.id)}
                        className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                          active
                            ? 'bg-orange-50 border-brand-500 text-brand-700 shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={rememberMe}
                  onClick={() => setRememberMe((v) => !v)}
                  className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                    rememberMe
                      ? 'bg-brand-500 border-brand-600 text-white'
                      : 'bg-white border-slate-300'
                  }`}
                >
                  {rememberMe && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
                <span className="text-xs font-medium text-slate-600">
                  Keep me signed in for 7 days
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 hover:from-brand-600 hover:to-brand-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-brand-500/25 transition-all active:scale-[0.99]"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {mode === 'login' ? 'Signing in…' : 'Creating account…'}
                </>
              ) : (
                <>
                  {mode === 'login' ? 'Sign In to Deebug' : 'Create Account'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-[10px] font-bold tracking-widest text-slate-400">OR</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          {/* Demo Learner Quick Sign In */}
          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={isBusy}
            className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-xs"
          >
            {isDemoLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-500" />
            ) : (
              <Layers className="w-3.5 h-3.5 text-brand-500" />
            )}
            Continue as Dev Learner (dev@deebug.io)
          </button>
        </div>

        {/* Footer */}
        <p className="text-center text-[11px] text-slate-400">
          Your code submissions, AI memories, and problem notes are isolated per account in SQLite.
        </p>
      </div>
    </div>
  );
}
