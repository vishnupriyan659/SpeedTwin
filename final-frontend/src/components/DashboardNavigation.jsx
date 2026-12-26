import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  SlidersHorizontal,
  Check,
  LogIn,
  LogOut,
  ArrowUpRight,
  Compass,
  Map as MapIcon,
  Navigation,
  BarChart3,
  Target,
  FileText,
  MoreHorizontal,
  X,
  ChevronRight,
} from 'lucide-react';
import { MOTION_EASE, MOTION_TRANSITION } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import { SpeedTwinMark } from './SpeedTwinBrandMark.jsx';
import { NavIllustratedIcon } from './HandcraftedControls.jsx';
import { useAppStore } from '../store/useAppStore.js';
import AuthModal from './auth/AuthModal.jsx';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'explore', label: 'Explore', icon: MapIcon },
  { id: 'live-drive', label: 'Live Drive', icon: Navigation },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'strategy', label: 'Strategy', icon: Target },
  { id: 'reports', label: 'Reports', icon: FileText },
];

const V11_WORKSPACES = [
  { to: '/field-validation', label: 'Field Validation', detail: 'GPS trials & sign audits' },
  { to: '/offline', label: 'Offline Navigation', detail: 'Rural packs & sync' },
  { to: '/intervention-learning', label: 'Intervention Learning', detail: 'Digital twin governance' },
];

const REVIEWER_ROLES = [
  'Senior Road Safety Engineer',
  'District Highway Auditor',
  'Speed Management Reviewer',
];

/**
 * Global Navigation Companion
 *
 * - On Overview desktop/tablet: FloatingNavDock owns the detached icon-only left dock,
 *   so this component renders NO duplicate desktop dock.
 * - On non-Overview modules (Explore, Analytics, Live Drive, Strategy, Reports): preserves
 *   the compact bottom workspace switcher dock untouched.
 * - Always mounts AuthModal portal + responsive mobile bottom navigation bar (<768px),
 *   styled in Pastel Strawberry / Blossom Pink when on Overview.
 */
export default function DashboardNavigation() {
  const reducedMotion = useReducedMotionPref();
  const [openMenu, setOpenMenu] = useState(null); // 'tools' | 'account' | 'mobile-more' | null
  const [dockMinimized, setDockMinimized] = useState(false);
  const menuRef = useRef(null);

  const activeNav = useAppStore((s) => s.activeNav);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const setAnalysisWorkspaceOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);
  const reducedMotionOverride = useAppStore((s) => s.reducedMotionOverride);
  const setReducedMotionOverride = useAppStore((s) => s.setReducedMotionOverride);
  const customCursorEnabled = useAppStore((s) => s.customCursorEnabled);
  const setCustomCursorEnabled = useAppStore((s) => s.setCustomCursorEnabled);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const toggleSyntheticSpeedDemo = useAppStore((s) => s.toggleSyntheticSpeedDemo);
  const actorName = useAppStore((s) => s.actorName);
  const reviewerRole = useAppStore((s) => s.reviewerRole);
  const setReviewerRole = useAppStore((s) => s.setReviewerRole);
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const logoutSession = useAppStore((s) => s.logoutSession);

  const isOverview = activeNav === 'overview';

  useEffect(() => {
    setOpenMenu(null);
    if (activeNav === 'overview') {
      setDockMinimized(false);
    }
  }, [activeNav]);

  useEffect(() => {
    if (!openMenu) return undefined;
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const handleNavClick = (id) => {
    setAnalysisWorkspaceOpen(false);
    setActiveNav(id);
    setOpenMenu(null);
  };

  const displayName = auth.isAuthenticated && auth.user ? auth.user.name : actorName;
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderToolsPopoverContent = (blossom = false) => (
    <div className="space-y-4">
      <div>
        <div
          className={`text-[12px] font-semibold ${
            blossom ? 'text-[#452637]' : 'text-[#F4F1EA]'
          }`}
        >
          Specialised workspaces
        </div>
        <div
          className={`mt-2 divide-y ${
            blossom ? 'divide-[#E3A7AF]/75' : 'divide-[#24262B]'
          }`}
        >
          {V11_WORKSPACES.map((ws) => (
            <Link
              key={ws.to}
              to={ws.to}
              onClick={() => setOpenMenu(null)}
              className="group flex items-center justify-between gap-2 py-2.5 text-left transition-colors"
            >
              <div className="min-w-0">
                <div
                  className={`text-[12.5px] font-semibold transition-colors ${
                    blossom
                      ? 'text-[#452637] group-hover:text-[#B83F59]'
                      : 'text-[#F4F1EA] group-hover:text-[#C9B896]'
                  }`}
                >
                  {ws.label}
                </div>
                <div className={`text-[11px] ${blossom ? 'text-[#6E4458]' : 'text-[#76787E]'}`}>
                  {ws.detail}
                </div>
              </div>
              <ArrowUpRight
                className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
                  blossom
                    ? 'text-[#6E4458] group-hover:text-[#B83F59]'
                    : 'text-[#76787E] group-hover:text-[#F4F1EA]'
                }`}
              />
            </Link>
          ))}
        </div>
      </div>

      <div className={`border-t pt-3.5 ${blossom ? 'border-[#E3A7AF]' : 'border-[#2A2B30]'}`}>
        <div
          className={`text-[12px] font-semibold ${
            blossom ? 'text-[#452637]' : 'text-[#F4F1EA]'
          }`}
        >
          Interface preferences
        </div>
        <div className="mt-2.5 space-y-3">
          <label
            className={`hidden md:flex items-center justify-between gap-3 text-[12px] cursor-pointer transition-colors ${
              blossom
                ? 'text-[#452637]'
                : 'text-[#A8A9AE] hover:text-[#F4F1EA]'
            }`}
          >
            <span>Sports coupe cursor</span>
            <input
              type="checkbox"
              checked={customCursorEnabled}
              onChange={(e) => setCustomCursorEnabled(e.target.checked)}
              className={`h-3.5 w-3.5 cursor-pointer ${
                blossom ? 'accent-[#B83F59]' : 'accent-[#C9B896]'
              }`}
            />
          </label>
          <label
            className={`flex items-center justify-between gap-3 text-[12px] cursor-pointer transition-colors ${
              blossom
                ? 'text-[#452637]'
                : 'text-[#A8A9AE] hover:text-[#F4F1EA]'
            }`}
          >
            <span>Reduced motion</span>
            <input
              type="checkbox"
              checked={reducedMotionOverride}
              onChange={(e) => setReducedMotionOverride(e.target.checked)}
              className={`h-3.5 w-3.5 cursor-pointer ${
                blossom ? 'accent-[#B83F59]' : 'accent-[#C9B896]'
              }`}
            />
          </label>
          <label
            className={`flex items-start justify-between gap-3 text-[12px] cursor-pointer transition-colors ${
              blossom
                ? 'text-[#452637]'
                : 'text-[#A8A9AE] hover:text-[#F4F1EA]'
            }`}
          >
            <div>
              <div>Illustrative speed overlay</div>
              <div className={`mt-0.5 text-[11px] ${blossom ? 'text-[#6E4458]' : 'text-[#76787E]'}`}>
                Preview operating speeds along corridor
              </div>
            </div>
            <input
              type="checkbox"
              checked={useSyntheticSpeedDemo}
              onChange={toggleSyntheticSpeedDemo}
              className={`mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer ${
                blossom ? 'accent-[#B83F59]' : 'accent-[#C9B896]'
              }`}
            />
          </label>
        </div>
      </div>
    </div>
  );

  const renderAccountPopoverContent = (blossom = false) => (
    <div className="space-y-3.5">
      <div className={`border-b pb-3 ${blossom ? 'border-[#E3A7AF]' : 'border-[#2A2B30]'}`}>
        <div
          className={`text-[13.5px] font-semibold ${
            blossom ? 'text-[#452637]' : 'text-[#F4F1EA]'
          }`}
        >
          {displayName}
        </div>
        <div className={`mt-0.5 text-[11.5px] ${blossom ? 'text-[#6E4458]' : 'text-[#76787E]'}`}>
          {auth.isAuthenticated && auth.user
            ? `${auth.user.email} · ${auth.user.role}`
            : `${reviewerRole} · Preview mode`}
        </div>
      </div>

      {auth.isAuthenticated ? (
        <div className="space-y-2.5">
          <div className={`text-[11.5px] ${blossom ? 'text-[#6E4458]' : 'text-[#A8A9AE]'}`}>
            Signed in with active session permissions.
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                setAuthModalOpen(true);
              }}
              className={`st-interactive st-focus-ring rounded-[7px] border px-3 py-1.5 text-[12px] font-medium cursor-pointer ${
                blossom
                  ? 'border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:bg-[#FFB3B8]'
                  : 'border-[#32343A] bg-[#1F2024] text-[#F4F1EA] hover:bg-[#2A2B30]'
              }`}
            >
              Session
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                logoutSession();
              }}
              className={`st-interactive st-focus-ring inline-flex items-center justify-center gap-1.5 rounded-[7px] border px-3 py-1.5 text-[12px] font-medium cursor-pointer ${
                blossom
                  ? 'border-[#B83F59]/40 bg-[#FFE5E5] text-[#B83F59] hover:bg-[#FFB3B8]'
                  : 'border-[#32343A] bg-[#1F2024] text-[#FF4D61] hover:bg-[#2A2B30]'
              }`}
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              setAuthModalOpen(true);
            }}
            className={`st-interactive st-focus-ring flex w-full items-center justify-center gap-1.5 rounded-[8px] px-3 py-2 text-[12px] font-semibold cursor-pointer ${
              blossom
                ? 'bg-[#B83F59] text-[#FFF7F7] hover:bg-[#9E324A]'
                : 'bg-[#F4F1EA] text-[#0F1012] hover:bg-white'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign in or register</span>
          </button>
          <p className={`text-[11px] leading-relaxed ${blossom ? 'text-[#6E4458]' : 'text-[#76787E]'}`}>
            Approvals and audit submissions require a signed-in authority account.
          </p>

          <div className={`border-t pt-3 ${blossom ? 'border-[#E3A7AF]' : 'border-[#2A2B30]'}`}>
            <div
              className={`mb-1.5 text-[11px] font-semibold ${
                blossom ? 'text-[#6E4458]' : 'text-[#76787E]'
              }`}
            >
              Preview reviewer role
            </div>
            <div className="space-y-0.5">
              {REVIEWER_ROLES.map((role) => {
                const selected = reviewerRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setReviewerRole(role)}
                    className={`st-interactive flex w-full items-center justify-between rounded-[6px] px-2 py-1.5 text-left text-[12px] cursor-pointer ${
                      blossom
                        ? selected
                          ? 'bg-[#FFB3B8] text-[#452637] font-semibold'
                          : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                        : selected
                          ? 'bg-[#2A2B30] text-[#F4F1EA]'
                          : 'text-[#A8A9AE] hover:bg-[#1F2024] hover:text-[#F4F1EA]'
                    }`}
                  >
                    <span>{role}</span>
                    {selected && (
                      <Check
                        className={`h-3.5 w-3.5 shrink-0 ${
                          blossom ? 'text-[#B83F59]' : 'text-[#C9B896]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div ref={menuRef} />

      {typeof document !== 'undefined'
        ? createPortal(
            <>
              <AuthModal />

              {/* MOBILE NATIVE-STYLE NAVIGATION TRAY + EXPANDABLE MORE SHEET */}
              <AnimatePresence>
                {openMenu === 'mobile-more' && (
                  <div className="fixed inset-0 z-50 md:hidden flex flex-col justify-end">
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      onClick={() => setOpenMenu(null)}
                      className="absolute inset-0 bg-[#452637]/28"
                    />
                    <motion.div
                      initial={reducedMotion ? false : { y: '100%' }}
                      animate={{ y: 0 }}
                      exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
                      transition={{ duration: 0.26, ease: MOTION_EASE.expo }}
                      className="st-scroll-blossom relative z-10 max-h-[78dvh] overflow-y-auto rounded-t-[16px] border-t border-[#E3A7AF] bg-[#FFD5D5] px-5 pt-4 pb-8 text-[#452637] shadow-xl space-y-5"
                    >
                      <div className="flex items-center justify-between border-b border-[#E3A7AF] pb-3">
                        <span className="font-display text-[15px] font-semibold">
                          Workspaces &amp; settings
                        </span>
                        <button
                          type="button"
                          onClick={() => setOpenMenu(null)}
                          aria-label="Close menu"
                          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => handleNavClick('home')}
                          className={`flex min-h-[44px] w-full items-center justify-between rounded-[10px] border px-3.5 py-2 text-[13px] font-semibold ${
                            activeNav === 'home'
                              ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                              : 'border-[#E3A7AF] bg-[#FFF5F2] text-[#452637]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <SpeedTwinMark size={18} variant="blossom" />
                            <span>Home</span>
                          </span>
                          <ChevronRight className="h-4 w-4 opacity-70" />
                        </button>
                        <div className="grid grid-cols-2 gap-2">
                          {NAV_ITEMS.slice(4).map((item) => {
                            const isActive = activeNav === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleNavClick(item.id)}
                                className={`flex min-h-[44px] items-center gap-2.5 rounded-[9px] border px-3 py-2 text-[13px] font-semibold ${
                                  isActive
                                    ? 'border-[#9E324A] bg-[#B83F59] text-[#FFF7F7]'
                                    : 'border-[#E3A7AF] bg-[#FFE5E5] text-[#452637]'
                                }`}
                              >
                                <NavIllustratedIcon id={item.id} active={isActive} size={20} />
                                <span>{item.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {renderToolsPopoverContent(true)}

                      <div className="border-t border-[#E3A7AF] pt-4">
                        {renderAccountPopoverContent(true)}
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              <nav
                aria-label="Mobile navigation"
                className="fixed bottom-0 left-0 right-0 z-40 flex md:hidden items-center justify-between border-t border-[#E3A7AF] bg-[#FFB3B8] px-1.5 py-1 pb-safe"
              >
                {NAV_ITEMS.slice(0, 4).map((item) => {
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => handleNavClick(item.id)}
                      className={`relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[7px] px-1 text-[10px] font-semibold transition-colors active:scale-95 cursor-pointer ${
                        isActive ? 'text-[#B83F59]' : 'text-[#452637]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={reducedMotion ? undefined : 'speedtwin-mobile-nav-bar'}
                          transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                          className="pointer-events-none absolute top-0 left-3 right-3 h-[2.5px] rounded-b bg-[#B83F59]"
                        />
                      )}
                      <NavIllustratedIcon id={item.id} active={isActive} size={20} />
                      <span className="truncate max-w-full">
                        {item.id === 'live-drive' ? 'Drive' : item.label}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setOpenMenu(openMenu === 'mobile-more' ? null : 'mobile-more')}
                  aria-label="More workspaces and account"
                  aria-expanded={openMenu === 'mobile-more'}
                  className={`relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[7px] px-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                    openMenu === 'mobile-more' ||
                    activeNav === 'strategy' ||
                    activeNav === 'reports'
                      ? 'text-[#B83F59]'
                      : 'text-[#452637]'
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4 shrink-0" />
                  <span>More</span>
                </button>
              </nav>
            </>,
            document.body
          )
        : null}
    </>
  );
}
