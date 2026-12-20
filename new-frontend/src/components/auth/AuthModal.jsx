import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ShieldCheck, LogIn, UserPlus, LogOut, Lock, AlertTriangle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import DataProvenanceBadge from '../DataProvenanceBadge.jsx';

const ROLE_LABELS = {
  viewer: 'Viewer / Driver',
  engineer: 'Highway Safety Engineer',
  police: 'Traffic Police Enforcement',
  reviewer: 'Authorized Authority Reviewer',
  authority_reviewer: 'Authorized Authority Reviewer',
  researcher: 'Road Safety Researcher',
};

/**
 * SpeedTwin V10 Authentication & Role Session Modal
 *
 * Security Safeguards:
 * - Bearer token is held strictly in React/Zustand memory (never written to localStorage/sessionStorage).
 * - Public registration never transmits or self-elevates privileged roles; backend assigns role.
 * - No hardcoded credentials or admin keys exist anywhere in client code.
 */
export default function AuthModal() {
  const reducedMotion = useReducedMotionPref();
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const loginWithBackend = useAppStore((s) => s.loginWithBackend);
  const registerWithBackend = useAppStore((s) => s.registerWithBackend);
  const logoutSession = useAppStore((s) => s.logoutSession);

  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [localError, setLocalError] = useState('');

  if (!auth.modalOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid work or personal email address.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters.');
      return;
    }
    if (mode === 'register' && name.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }

    if (mode === 'login') {
      await loginWithBackend({ email: cleanEmail, password });
    } else {
      await registerWithBackend({
        name: name.trim(),
        email: cleanEmail,
        password,
        organisation: organisation.trim(),
      });
    }
  };

  return (
    <AnimatePresence>
                      <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="speedtwin-auth-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#232426]/80 p-4"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.gentle }}
          className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#484A4E] bg-[#232426] text-[#F5F5F3] shadow-2xl"
          >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[#393A3D] px-5 py-4">
            <div>
                <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#C2F75B]" />
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#C2F75B]">
                  SpeedTwin Account &amp; RBAC
                  </span>
                </div>
              <h2 id="speedtwin-auth-title" className="mt-1 font-display text-lg font-extrabold">
                  {auth.isAuthenticated
                    ? 'Active Session'
                    : mode === 'login'
                    ? 'Sign in to SpeedTwin V10'
                    : 'Register SpeedTwin Account'}
                </h2>
              </div>
              <button
                type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close authentication modal"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

          <div className="p-5 space-y-4">
            {/* Backend Status Disclosure */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#393A3D] bg-[#232426] px-3.5 py-2.5 text-xs">
              <span className="text-[#B8BBC0]">Backend Auth Service</span>
                <DataProvenanceBadge
                provenance={auth.backendConfigured ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                customLabel={auth.backendConfigured ? 'API Configured' : 'Preview Mode (No Live API)'}
                />
              </div>

              {auth.isAuthenticated && auth.user ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#32D296]/30 bg-[#232426] p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                      <span className="text-[#A1A5AC]">Signed in as</span>
                      <span className="font-display font-bold text-[#F5F5F3]">{auth.user.name}</span>
                    </div>
                  <div className="flex items-center justify-between">
                      <span className="text-[#A1A5AC]">Email</span>
                    <span className="text-[#E3E4E5]">{auth.user.email}</span>
                    </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#A1A5AC]">Backend-Assigned Role</span>
                      <span className="rounded-md bg-[#303925] px-2 py-0.5 font-semibold text-[#C2F75B]">
                        {ROLE_LABELS[auth.user.role] || auth.user.role}
                      </span>
                    </div>
                  </div>

                <div className="rounded-xl border border-[#393A3D] bg-[#232426] p-3 text-[11px] text-[#B8BBC0]">
                  Session tokens are held strictly in memory for this browser tab and are never saved
                  to localStorage. Privileged approval and rollback permissions are enforced on the
                  SpeedTwin backend server.
                  </div>

                    <button
                      type="button"
                      onClick={logoutSession}
                  className="st-interactive flex w-full items-center justify-center gap-2 rounded-xl border border-[#FF5267]/45 bg-[#2F1D21] px-4 py-2.5 font-display text-xs font-bold text-[#FFA3AE] hover:bg-[#FF5267]/20 cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
              ) : (
                <>
                {/* Login / Register Tabs */}
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#393A3D] bg-[#212224] p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setLocalError('');
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                        mode === 'login'
                          ? 'bg-[#323336] text-[#C2F75B]'
                          : 'text-[#A1A5AC] hover:text-[#F5F5F3]'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign In</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setLocalError('');
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                        mode === 'register'
                          ? 'bg-[#323336] text-[#C2F75B]'
                          : 'text-[#A1A5AC] hover:text-[#F5F5F3]'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Register</span>
                    </button>
                  </div>

                  {!auth.backendConfigured && (
                    <div className="flex items-start gap-2 rounded-xl border border-[#FFB547]/35 bg-[#2E281C] px-3 py-2.5 text-[11px] leading-relaxed text-[#FFE2B3]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FFB547]" />
                      <span>
                      Running in UI Preview Mode without <code className="font-mono">VITE_SPEEDTWIN_API_BASE_URL</code>.
                      Submitting credentials requires a connected local MERN backend. Role-gated
                      approval controls remain locked until authenticated against the server.
                      </span>
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-3">
                    {mode === 'register' && (
                      <>
                        <label className="block space-y-1 text-xs">
                          <span className="text-[#B8BBC0]">Full Name</span>
                          <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Priya Subramanian"
                            required
                            className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                          />
                        </label>
                        <label className="block space-y-1 text-xs">
                          <span className="text-[#B8BBC0]">Organisation / Department (optional)</span>
                          <input
                            type="text"
                            value={organisation}
                            onChange={(e) => setOrganisation(e.target.value)}
                            placeholder="e.g. Tamil Nadu Highways Dept."
                            className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                          />
                        </label>
                      </>
                    )}

                    <label className="block space-y-1 text-xs">
                      <span className="text-[#B8BBC0]">Email Address</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@authority.gov.in"
                        required
                        className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                      />
                    </label>

                    <label className="block space-y-1 text-xs">
                      <span className="text-[#B8BBC0]">Password</span>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        required
                        minLength={8}
                        className="w-full rounded-xl border border-[#484A4E] bg-[#27282B] px-3 py-2 text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:border-[#C2F75B] focus:outline-none"
                      />
                    </label>

                  {(localError || auth.error) && (
                    <div className="rounded-xl border border-[#FF5267]/40 bg-[#2F1D21] px-3 py-2 text-[11px] text-[#FFB4BC]">
                      {localError || auth.error}
                      </div>
                    )}

                      <button
                        type="submit"
                        disabled={auth.loading}
                    className="st-interactive flex w-full items-center justify-center gap-2 rounded-xl bg-[#C2F75B] px-4 py-2.5 font-display text-xs font-extrabold text-[#151A0E] hover:bg-[#7af7ca] disabled:opacity-50 cursor-pointer"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>
                          {auth.loading
                        ? 'Authenticating...'
                            : mode === 'login'
                          ? 'Sign In via Backend'
                          : 'Create Standard Account'}
                        </span>
                      </button>
                  </form>

                  <p className="text-[10.5px] leading-relaxed text-[#A1A5AC]">
                  New registrations receive standard Viewer / Driver access. Elevated roles
                  (Engineer, Police, Authorized Reviewer) are provisioned exclusively by backend
                  administrators and verified server-side on every protected request.
                  </p>
                </>
              )}
            </div>
          </motion.div>
      </div>
    </AnimatePresence>
  );
}
