import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, LogIn, UserPlus, LogOut, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore.js';
import { isBackendConfigured } from '../../services/speedtwinApiClient.js';
import { MOTION_EASE } from '../../motion/motionTokens.js';

export default function AuthModal() {
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const loginWithBackend = useAppStore((s) => s.loginWithBackend);
  const registerWithBackend = useAppStore((s) => s.registerWithBackend);
  const logoutSession = useAppStore((s) => s.logoutSession);

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organisation, setOrganisation] = useState('');

  useEffect(() => {
    if (!auth.modalOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAuthModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [auth.modalOpen, setAuthModalOpen]);

  const backendLive = isBackendConfigured();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!backendLive) return;
    if (mode === 'login') {
      await loginWithBackend({ email: email.trim(), password });
    } else {
      await registerWithBackend({
        name: name.trim(),
        email: email.trim(),
        password,
        organisation: organisation.trim(),
      });
    }
  };

  return (
    <AnimatePresence>
      {auth.modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SpeedTwin account access"
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setAuthModalOpen(false)}
            className="absolute inset-0 bg-[#452637]/45"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.985 }}
            transition={{ duration: 0.26, ease: MOTION_EASE.expo }}
            className="relative z-10 w-full max-w-md rounded-2xl border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] shadow-[0_24px_64px_rgba(69,38,55,0.28)] overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-[#E3A7AF]/80 bg-[#FFD5D5]/75 px-5 py-4">
              <div>
                <h2 className="font-serif text-lg font-semibold tracking-tight text-[#452637]">
                  {auth.isAuthenticated ? 'Active session' : 'Account access'}
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6E4458]">
                  {backendLive
                    ? 'Sign in with your SpeedTwin authority credentials.'
                    : 'Preview mode — live server sign-in is not configured.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close account dialog"
                className="st-interactive st-focus-ring flex h-8 w-8 items-center justify-center rounded-lg border border-[#E3A7AF] bg-[#FFF5F2] text-[#6E4458] hover:text-[#452637] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {auth.isAuthenticated && auth.user ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-[#E3A7AF] bg-[#FFE5E5]/70 p-4 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-[#0E7A56] font-semibold">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Signed in</span>
                    </div>
                    <div className="text-[14px] font-semibold text-[#452637]">{auth.user.name}</div>
                    <div className="text-[#6E4458]">{auth.user.email}</div>
                    <div className="text-[11px] text-[#9A687A]">
                      Role: <span className="text-[#452637] font-medium">{auth.user.role}</span>
                      {auth.user.organisation ? ` · ${auth.user.organisation}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(false)}
                      className="st-interactive st-focus-ring rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3.5 py-2 text-xs font-medium text-[#6E4458] hover:text-[#452637] cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={logoutSession}
                      className="st-interactive st-focus-ring inline-flex items-center gap-1.5 rounded-xl bg-[#FF4D61]/12 border border-[#FF4D61]/45 px-3.5 py-2 text-xs font-semibold text-[#D12E47] hover:bg-[#FF4D61]/20 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {!backendLive && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-[#FFB547]/65 bg-[#FFF7E6] p-3 text-xs text-[#92400E]">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                      <div className="leading-relaxed">
                        You can close this dialog and continue exploring the preview dataset.
                        Connecting a live server enables account sign-in and approval workflows.
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E3A7AF] bg-[#FFE5E5] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setMode('login')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                        mode === 'login'
                          ? 'bg-[#B83F59] text-[#FFF5F2] shadow-xs'
                          : 'text-[#6E4458] hover:text-[#452637]'
                      }`}
                    >
                      <LogIn className="h-3.5 w-3.5" />
                      <span>Sign in</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                        mode === 'register'
                          ? 'bg-[#B83F59] text-[#FFF5F2] shadow-xs'
                          : 'text-[#6E4458] hover:text-[#452637]'
                      }`}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Register</span>
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-3">
                    {mode === 'register' && (
                      <>
                        <div>
                          <label className="mb-1 block text-[11.5px] font-medium text-[#6E4458]">
                            Full name
                          </label>
                          <input
                            type="text"
                            required
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Engineer name"
                            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11.5px] font-medium text-[#6E4458]">
                            Organisation (optional)
                          </label>
                          <input
                            type="text"
                            value={organisation}
                            onChange={(e) => setOrganisation(e.target.value)}
                            placeholder="Tamil Nadu Highways Department"
                            className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#6E4458]">
                        Email address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="reviewer@highways.gov.in"
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[#6E4458]">
                        Password
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3 py-2 text-xs text-[#452637] placeholder-[#9A687A] focus:border-[#B83F59] focus:outline-none"
                      />
                    </div>

                    {auth.error && (
                      <div className="rounded-xl border border-[#FF4D61]/45 bg-[#FF4D61]/12 px-3 py-2 text-xs font-medium text-[#D12E47]">
                        {auth.error}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(false)}
                        className="st-interactive st-focus-ring rounded-xl border border-[#E3A7AF] bg-[#FFF5F2] px-3.5 py-2 text-xs font-medium text-[#6E4458] hover:text-[#452637] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={!backendLive || auth.loading}
                        className="st-interactive st-focus-ring rounded-xl bg-[#B83F59] px-4 py-2 text-xs font-semibold text-[#FFF5F2] hover:bg-[#9E334B] disabled:opacity-45 cursor-pointer"
                      >
                        {auth.loading
                          ? 'Authenticating...'
                          : mode === 'login'
                            ? 'Sign in'
                            : 'Create account'}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
