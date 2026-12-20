import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  Search,
  Layers,
  Settings,
  X,
  Check,
  Compass,
  Map as MapIcon,
  BarChart3,
  Navigation,
  FileText,
  Target,
  LogIn,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import { COLOUR_MODES, DECISION_META } from '../adapters/previewDataAdapter.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import { MOTION_TRANSITION } from '../motion/motionTokens.js';
import { PopoverSurface, useReducedMotionPref } from './MotionPrimitives.jsx';
import { useAppStore } from '../store/useAppStore.js';
import AuthModal from './auth/AuthModal.jsx';
import DataProvenanceBadge from './DataProvenanceBadge.jsx';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'explore', label: 'Explore', icon: MapIcon },
  { id: 'live-drive', label: 'Live Drive', icon: Navigation },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'strategy', label: 'Strategy', icon: Target },
  { id: 'reports', label: 'Reports', icon: FileText },
];

const REVIEWER_ROLES = [
  'Senior Road Safety Engineer',
  'District Highway Auditor',
  'Speed Management Reviewer',
];

function SpeedTwinLogo() {
  return (
    <svg
      width="28"
      height="22"
      viewBox="0 0 28 22"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M3.2 19.5L11.4 2.5H15.4L7.2 19.5H3.2Z"
        fill="#C2F75B"
      />
      <path
        d="M12.6 19.5L20.8 2.5H24.8L16.6 19.5H12.6Z"
        fill="#C2F75B"
        fillOpacity="0.82"
      />
    </svg>
  );
}

export default function DashboardNavigation() {
  const reducedMotion = useReducedMotionPref();
  const [openMenu, setOpenMenu] = useState(null); // 'search' | 'layers' | 'settings' | 'profile' | null
  const [query, setQuery] = useState('');
  const menuRef = useRef(null);

  const activeNav = useAppStore((s) => s.activeNav);
  const setActiveNav = useAppStore((s) => s.setActiveNav);
  const setAnalysisWorkspaceOpen = useAppStore((s) => s.setAnalysisWorkspaceOpen);
  const corridors = useAppStore((s) => s.corridors);
  const activeCorridorId = useAppStore((s) => s.activeCorridorId);
  const selectCorridor = useAppStore((s) => s.selectCorridor);
  const mapBundle = useAppStore((s) => s.mapBundle);
  const selectSegment = useAppStore((s) => s.selectSegment);
  const colourMode = useAppStore((s) => s.colourMode);
  const setColourMode = useAppStore((s) => s.setColourMode);
  const mapMode = useAppStore((s) => s.mapMode);
  const setMapMode = useAppStore((s) => s.setMapMode);
  const reducedMotionOverride = useAppStore((s) => s.reducedMotionOverride);
  const setReducedMotionOverride = useAppStore((s) => s.setReducedMotionOverride);
  const useSyntheticSpeedDemo = useAppStore((s) => s.useSyntheticSpeedDemo);
  const toggleSyntheticSpeedDemo = useAppStore((s) => s.toggleSyntheticSpeedDemo);
  const actorName = useAppStore((s) => s.actorName);
  const reviewerRole = useAppStore((s) => s.reviewerRole);
  const setReviewerRole = useAppStore((s) => s.setReviewerRole);
  const auth = useAppStore((s) => s.auth);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const logoutSession = useAppStore((s) => s.logoutSession);

  useEffect(() => {
    const onOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const searchResults = useMemo(() => {
    if (!mapBundle) return [];
    const q = query.trim().toLowerCase();
    if (!q) {
      return mapBundle.segments
        .filter((s) => s.decision === 'VERIFY_FIRST' || s.decision === 'PRIORITY_REVIEW')
        .slice(0, 6);
    }
    return mapBundle.segments
      .filter(
        (s) =>
          `segment ${s.segmentNumber}`.includes(q) ||
          String(s.segmentNumber) === q ||
          s.roadContext.toLowerCase().includes(q) ||
          DECISION_META[s.decision]?.label.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [mapBundle, query]);

  const handleNavClick = (id) => {
    setAnalysisWorkspaceOpen(false);
    setActiveNav(id);
  };

  const initials = actorName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 1)
    .toUpperCase();

  return (
    <>
      <header
        data-speedtwin-nav-header="true"
        className="relative z-40 flex h-[54px] md:h-[58px] w-full shrink-0 items-center justify-between gap-4 border-b border-[#393A3D] bg-[#1C1D1F] px-3.5 md:px-6 pt-safe shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
      >
        {/* Left: Brand Lockup */}
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="group st-focus-ring flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer rounded-lg px-1 py-1 transition-colors hover:bg-[#2B2C2F]"
        >
          <span
            data-speedtwin-brand-logo="true"
            className="flex items-center gap-2.5 [[data-intro-handoff='active']_&]:opacity-0"
          >
            <span className="transition-transform duration-150 ease-out group-hover:-translate-y-[0.5px] group-hover:scale-[1.03]">
              <SpeedTwinLogo />
            </span>
            <span className="font-display text-[19px] font-bold tracking-[-0.025em] text-[#F5F5F3] transition-colors group-hover:text-white">
              SpeedTwin
            </span>
          </span>
        </button>

        {/* Centre: Horizontal Navigation (Desktop) */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex h-full items-center gap-1.5 xl:gap-2.5"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`group st-focus-ring relative flex h-full items-center gap-1.5 px-3 xl:px-3.5 text-[13.5px] font-medium tracking-[0.005em] whitespace-nowrap shrink-0 transition-[color,transform] duration-180 ease-out active:scale-[0.98] cursor-pointer ${
                    isActive ? 'text-[#C2F75B]' : 'text-[#797D84] group-hover:text-[#E3E4E5]'
                }`}
              >
                {/* Controlled hover illumination surface */}
                {!isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-1 inset-y-2 rounded-lg bg-white/0 transition-[background-color,box-shadow] duration-200 ease-out group-hover:bg-white/[0.06] group-hover:shadow-[inset_0_1px_0_#393A3D]"
                  />
                )}
                {/* Smoothly travelling active surface tint */}
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'speedtwin-nav-bg'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="pointer-events-none absolute inset-x-1 inset-y-2 rounded-lg bg-[#C2F75B]/[0.095] ring-1 ring-inset ring-[#C2F75B]/20 shadow-[0_0_16px_rgba(93,242,188,0.08)]"
                  />
                )}
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 shrink-0 transition-[transform,color] duration-200 ease-out group-hover:-translate-y-[1.5px] group-hover:scale-105 ${
                    isActive
                      ? 'text-[#C2F75B]'
                      : 'text-[#797D84] group-hover:text-[#E3E4E5]'
                  }`}
                />
                <span className="relative z-10">{item.label}</span>
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'speedtwin-nav-underline'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="absolute bottom-0 left-2 right-2 h-[2.5px] rounded-t-full bg-[#C2F75B]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Compact Tablet Nav */}
        <nav
          aria-label="Compact navigation"
          className="hidden md:flex lg:hidden h-full items-center gap-1"
        >
          {NAV_ITEMS.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`group st-focus-ring relative flex h-full items-center gap-1.5 px-2.5 text-[13px] font-medium whitespace-nowrap shrink-0 transition-[color,transform] duration-180 ease-out active:scale-[0.98] cursor-pointer ${
                    isActive ? 'text-[#C2F75B]' : 'text-[#797D84] group-hover:text-[#E3E4E5]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'speedtwin-tablet-nav-bg'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="pointer-events-none absolute inset-x-0.5 inset-y-2 rounded-lg bg-[#C2F75B]/[0.09] ring-1 ring-inset ring-[#C2F75B]/18"
                  />
                )}
                <Icon
                  className={`relative z-10 h-3.5 w-3.5 shrink-0 transition-transform duration-180 group-hover:-translate-y-[1px] ${
                    isActive ? 'text-[#C2F75B]' : 'text-[#797D84] group-hover:text-[#E3E4E5]'
                  }`}
                />
                <span className="relative z-10">{item.label}</span>
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'speedtwin-tablet-nav-underline'}
                    transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                    className="absolute bottom-0 left-1.5 right-1.5 h-[2.5px] rounded-t-full bg-[#C2F75B]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Search, Map Layers, Settings, Profile Avatar */}
        <div ref={menuRef} className="relative flex items-center gap-1 md:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'search' ? null : 'search')}
            aria-label="Search segments or corridors"
            title="Search segments or corridors"
            className={`group st-interactive st-focus-ring flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
              openMenu === 'search'
                ? 'bg-[#303925] text-[#C2F75B] ring-1 ring-[#C2F75B]/45'
                : 'text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
            }`}
          >
            <Search className="h-[17px] w-[17px] transition-transform duration-150 group-hover:scale-105" />
          </button>

          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'layers' ? null : 'layers')}
            aria-label="Map layers and colour mode"
            title="Map layers and colour mode"
            className={`group st-interactive st-focus-ring hidden sm:flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
              openMenu === 'layers'
                ? 'bg-[#303925] text-[#C2F75B] ring-1 ring-[#C2F75B]/45'
                : 'text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
            }`}
          >
            <Layers className="h-[17px] w-[17px] transition-transform duration-150 group-hover:-translate-y-[1px]" />
          </button>

          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'settings' ? null : 'settings')}
            aria-label="Display settings"
            title="Display settings"
            className={`group st-interactive st-focus-ring hidden sm:flex h-9 w-9 items-center justify-center rounded-full cursor-pointer ${
              openMenu === 'settings'
                ? 'bg-[#303925] text-[#C2F75B] ring-1 ring-[#C2F75B]/45'
                : 'text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
            }`}
          >
            <Settings className="h-[17px] w-[17px] transition-transform duration-300 ease-out group-hover:rotate-45" />
          </button>

          <button
            type="button"
            onClick={() => setOpenMenu(openMenu === 'profile' ? null : 'profile')}
            aria-label="Reviewer profile"
            title={`${actorName} · ${reviewerRole}`}
            className={`st-interactive st-focus-ring ml-1 flex h-9 w-9 items-center justify-center rounded-full border font-display text-sm font-semibold text-[#F5F5F3] cursor-pointer ${
              openMenu === 'profile'
                ? 'border-[#C2F75B] bg-[#303925] text-[#C2F75B]'
                : 'border-[#484A4E] bg-[#2B2C2F] text-[#F5F5F3] hover:border-[#C2F75B]/60 hover:bg-[#393A3D]'
            }`}
          >
            {initials}
          </button>

          {/* Search Popover */}
          <PopoverSurface
            open={openMenu === 'search'}
            className="absolute right-0 top-12 z-50 w-[min(340px,90vw)] rounded-2xl border border-[#484A4E] bg-[#232426] p-3.5 shadow-2xl"
          >
            <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-[#484A4E] bg-[#232426] px-3 py-2">
              <Search className="h-4 w-4 text-[#A1A5AC] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to segment (e.g. 42, school, junction)..."
                autoFocus
                className="w-full bg-transparent text-xs text-[#F5F5F3] placeholder:text-[#797D84] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-[#A1A5AC] hover:text-[#F5F5F3] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="mb-2 flex items-center gap-1.5">
              {corridors.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectCorridor(c.id)}
                  className={`st-interactive rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                    activeCorridorId === c.id
                      ? 'bg-[#C2F75B] text-[#151A0E]'
                      : 'bg-[#323336] text-[#B8BBC0] hover:bg-[#393A3D] hover:text-[#F5F5F3]'
                  }`}
                >
                  {c.code}
                </button>
              ))}
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto st-scroll">
              {searchResults.length === 0 ? (
                <div className="py-5 text-center text-xs text-[#A1A5AC]">
                  No matching segments found.
                </div>
              ) : (
                searchResults.map((seg) => {
                  const meta = DECISION_META[seg.decision];
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => {
                        selectSegment(seg.id, { focusCamera: true });
                        setActiveNav('overview');
                        setOpenMenu(null);
                      }}
                      className="st-interactive flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-[#393A3D] cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#F5F5F3] tabular-nums">
                          Segment {seg.segmentNumber}
                        </div>
                        <div className="text-[11px] text-[#A1A5AC]">{seg.roadContext}</div>
                      </div>
                      <span
                        className="text-[11px] font-medium whitespace-nowrap"
                        style={{ color: meta?.color }}
                      >
                        {meta?.shortLabel}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </PopoverSurface>

          {/* Quick Layers Popover */}
          <PopoverSurface
            open={openMenu === 'layers'}
            className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-[#484A4E] bg-[#232426] p-4 shadow-2xl"
          >
            <div className="mb-3 text-xs font-semibold text-[#F5F5F3]">
              Spatial View & Colouring
            </div>
            <div
              className={`mb-3 grid ${
                FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN ? 'grid-cols-3' : 'grid-cols-2'
              } gap-1 rounded-xl bg-[#232426] p-1`}
            >
              {[
                { id: 'street', label: 'Street' },
                { id: 'satellite', label: 'Satellite' },
                ...(FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN ? [{ id: '3d', label: '3D' }] : []),
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMapMode(m.id)}
                  className={`st-interactive rounded-lg py-1.5 text-xs font-medium cursor-pointer ${
                    mapMode === m.id ? 'bg-[#303925] text-[#32D296]' : 'text-[#A1A5AC] hover:text-[#F5F5F3]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="space-y-1">
              {COLOUR_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setColourMode(m.id)}
                  className={`st-interactive flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                    colourMode === m.id
                      ? 'bg-[#303925] text-[#C2F75B]'
                      : 'text-[#E3E4E5] hover:bg-[#393A3D]'
                  }`}
                >
                  <span>{m.label}</span>
                  {colourMode === m.id && <Check className="h-3.5 w-3.5" />}
                </button>
              ))}
            </div>
          </PopoverSurface>

          {/* Settings Popover */}
          <PopoverSurface
            open={openMenu === 'settings'}
            className="absolute right-0 top-12 z-50 w-72 rounded-2xl border border-[#484A4E] bg-[#232426] p-4 shadow-2xl space-y-3"
          >
            <div className="text-xs font-semibold text-[#F5F5F3]">Interface Preferences</div>
            <label className="flex items-center justify-between gap-3 text-xs text-[#E3E4E5] cursor-pointer">
              <span>Reduced camera motion</span>
              <input
                type="checkbox"
                checked={reducedMotionOverride}
                onChange={(e) => setReducedMotionOverride(e.target.checked)}
                className="h-4 w-4 accent-[#C2F75B]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-xs text-[#E3E4E5] cursor-pointer">
              <div>
                <div>Synthetic speed demo</div>
                <div className="text-[10px] text-[#A1A5AC]">
                  Populates illustrative speeds for demo only
                </div>
              </div>
              <input
                type="checkbox"
                checked={useSyntheticSpeedDemo}
                onChange={toggleSyntheticSpeedDemo}
                className="h-4 w-4 accent-[#FFB547]"
              />
            </label>
          </PopoverSurface>

          {/* Reviewer Profile & V10 Account Popover */}
          <PopoverSurface
            open={openMenu === 'profile'}
            className="absolute right-0 top-12 z-50 w-76 rounded-2xl border border-[#484A4E] bg-[#2B2C2F] p-4 shadow-2xl space-y-3"
          >
            <div className="border-b border-[#393A3D] pb-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-sm font-semibold text-[#F5F5F3]">
                  {auth.isAuthenticated && auth.user ? auth.user.name : actorName}
                </div>
                <DataProvenanceBadge
                  provenance={auth.isAuthenticated ? 'CONNECTED_BACKEND' : 'UI_PREVIEW_DEMO'}
                  compact
                  customLabel={auth.isAuthenticated ? auth.user?.role || 'Signed In' : 'Preview'}
                />
              </div>
              <div className="mt-0.5 text-xs text-[#A1A5AC]">
                {auth.isAuthenticated && auth.user ? auth.user.email : `${reviewerRole} (UI preview label)`}
              </div>
            </div>

            {auth.isAuthenticated ? (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] text-[#32D296]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Authenticated via backend RBAC</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      setAuthModalOpen(true);
                    }}
                    className="st-interactive rounded-lg border border-[#484A4E] bg-[#323336] px-2.5 py-1.5 text-xs font-semibold text-[#E3E4E5] hover:bg-[#393A3D] cursor-pointer"
                  >
                    Session
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      logoutSession();
                    }}
                    className="st-interactive inline-flex items-center justify-center gap-1 rounded-lg border border-[#FF5267]/40 bg-[#FF5267]/12 px-2.5 py-1.5 text-xs font-semibold text-[#FF8A98] hover:bg-[#FF5267]/20 cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    setAuthModalOpen(true);
                  }}
                  className="st-interactive flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C2F75B] px-3 py-2 font-display text-xs font-bold text-[#151A0E] hover:bg-[#D0FF79] active:bg-[#AFE342] cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In / Register (Backend)</span>
                </button>
                <div className="text-[10.5px] leading-snug text-[#A1A5AC]">
                  Protected approvals, rollbacks, and audit reviews require server-verified role
                  authentication.
                </div>
                <div className="border-t border-[#393A3D] pt-2">
                  <div className="mb-1.5 text-[10.5px] font-medium text-[#A1A5AC]">
                    Display Persona Label (Preview Only)
                  </div>
                  <div className="space-y-1">
                    {REVIEWER_ROLES.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => setReviewerRole(role)}
                        className={`st-interactive flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                          reviewerRole === role
                            ? 'bg-[#303925] text-[#C2F75B]'
                            : 'text-[#E3E4E5] hover:bg-[#393A3D]'
                        }`}
                      >
                        <span>{role}</span>
                        {reviewerRole === role && <Check className="h-3.5 w-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </PopoverSurface>
        </div>
      </header>

      {typeof document !== 'undefined'
        ? createPortal(
    <>
      <AuthModal />

              {/* Mobile Bottom Navigation — portalled to document.body so header will-change-transform never traps position:fixed */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 flex md:hidden items-center justify-around border-t border-[#393A3D] bg-[#1C1D1F] px-2 py-1.5 pb-safe"
      >
        {[
          { id: 'overview', label: 'Overview', icon: Compass },
          { id: 'live-drive', label: 'Live Drive', icon: Navigation },
          { id: 'analytics', label: 'Analytics', icon: BarChart3 },
          { id: 'strategy', label: 'Strategy', icon: Target },
          { id: 'reports', label: 'Reports', icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`relative flex min-h-[44px] min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[10.5px] font-medium transition-[color,transform] duration-180 active:scale-95 cursor-pointer ${
                        isActive ? 'text-[#C2F75B]' : 'text-[#A1A5AC]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={reducedMotion ? undefined : 'speedtwin-mobile-nav-pill'}
                  transition={reducedMotion ? { duration: 0 } : MOTION_TRANSITION.navGlide}
                          className="pointer-events-none absolute inset-0.5 rounded-xl bg-[#303925] ring-1 ring-inset ring-[#C2F75B]/20"
                />
              )}
              <Icon className="relative z-10 h-4 w-4" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>
            </>,
            document.body
      )
        : null}
    </>
  );
}
