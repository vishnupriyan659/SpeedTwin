import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * SpeedTwin Shared Handcrafted Control System
 *
 * Designed to match the approved Overview craftsmanship across every module:
 * - Palette: Porcelain Blush (#FFF5F2), Soft Blossom (#FFE5E5), Blossom Pink (#FFD5D5),
 *   Pastel Strawberry (#FFB3B8), Champagne Gold (#F5D9A6), Deep Berry (#452637),
 *   Muted Berry (#6E4458), Raspberry Accent (#B83F59 / hover #9E324A), Rose Divider (#E3A7AF)
 * - Semantic road safety colours (strictly preserved):
 *   Monitor #35E5AA | Verify first #FFB547 | Priority review #FF4D61 | Cannot assess #A3AAB8
 * - Instant, non-blocking tactile feedback; zero decorative pill spam or telemetry dots.
 */

export const SAFETY_HEX = {
  MAINTAIN: '#35E5AA',
  REVIEW: '#FFB547',
  REDUCE: '#FF4D61',
  INSUFFICIENT_DATA: '#A3AAB8',
};

export const SAFETY_INK_ON_BLOSSOM = {
  MAINTAIN: '#176E53',
  REVIEW: '#9B5D09',
  REDUCE: '#B82038',
  INSUFFICIENT_DATA: '#6E4458',
};

const BUTTON_VARIANTS = {
  primary:
    'border border-[#9E324A] bg-[#B83F59] text-[#FFF7F7] hover:bg-[#9E324A] shadow-[0_6px_16px_rgba(184,63,89,0.22)] st-champagne-glint',
  secondary:
    'border border-[#E3A7AF] bg-[#FFE5E5] text-[#452637] hover:bg-[#FFD5D5] hover:border-[#B83F59]/60',
  surface:
    'border border-[#E3A7AF] bg-[#FFF5F2] text-[#452637] hover:bg-[#FFE5E5] hover:border-[#B83F59]/50',
  ghost:
    'border border-transparent bg-transparent text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]',
  destructive:
    'border border-[#B82038]/40 bg-[#FFE5E5] text-[#B82038] hover:bg-[#FFB3B8]',
};

const BUTTON_SIZES = {
  xs: 'h-7 px-2.5 text-[11px] rounded-[7px] gap-1',
  sm: 'h-8 px-3 text-[12px] rounded-[8px] gap-1.5',
  md: 'h-9 px-4 text-[12.5px] rounded-[9px] gap-2',
  lg: 'h-10 px-5 text-[13px] rounded-[10px] gap-2',
};

export function StButton({
  variant = 'secondary',
  size = 'sm',
  iconOnly = false,
  loading = false,
  disabled = false,
  className = '',
  children,
  type = 'button',
  ...rest
}) {
  const isDisabled = disabled || loading;
  const sizeCls = iconOnly
    ? size === 'xs'
      ? 'h-7 w-7 rounded-[7px]'
      : size === 'md'
        ? 'h-9 w-9 rounded-[9px]'
        : 'h-8 w-8 rounded-[8px]'
    : BUTTON_SIZES[size] || BUTTON_SIZES.sm;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`st-interactive st-focus-ring inline-flex items-center justify-center font-display font-semibold whitespace-nowrap transition-colors duration-150 select-none ${
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.secondary
      } ${sizeCls} ${
        isDisabled ? 'opacity-45 pointer-events-none' : 'cursor-pointer active:translate-y-[0.5px]'
      } ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}

/**
 * Clean single-line segmented switcher matching Overview's basemap & mode switchers
 */
export function StSegmentedControl({
  options = [],
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}) {
  const itemPad = size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-[12px]';
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 rounded-[10px] border border-[#E3A7AF] bg-[#FFD5D5] p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.id)}
            className={`st-focus-ring relative inline-flex items-center gap-1.5 rounded-[7px] font-display font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${itemPad} ${
              active
                ? 'bg-[#B83F59] text-[#FFF7F7] shadow-[0_3px_10px_rgba(184,63,89,0.24)]'
                : 'text-[#452637] hover:bg-[#FFE5E5] hover:text-[#B83F59]'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span>{opt.label}</span>
            {active && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2.5 bottom-0.5 h-[1.5px] rounded-full bg-[#F5D9A6]/85"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Editorial Select Input
 */
export function StSelect({
  value,
  onChange,
  options = [],
  ariaLabel,
  className = '',
  disabled = false,
}) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={`st-focus-ring h-9 rounded-[9px] border border-[#E3A7AF] bg-[#FFF5F2] px-3 pr-7 font-display text-[12.5px] font-medium text-[#452637] transition-colors hover:border-[#B83F59]/60 cursor-pointer disabled:opacity-50 ${className}`}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

/**
 * Editorial Text / Search Input
 */
export function StInput({ className = '', ...props }) {
  return (
    <input
      {...props}
      className={`st-focus-ring h-9 w-full rounded-[9px] border border-[#E3A7AF] bg-[#FFF5F2] px-3 font-display text-[13px] text-[#452637] placeholder:text-[#6E4458]/65 transition-colors hover:border-[#B83F59]/50 focus:border-[#B83F59] ${className}`}
    />
  );
}

/**
 * Clean Editorial Surface Card (generous breathing room, hairline rose border, no dark chrome)
 */
export function StSurface({ tone = 'porcelain', padding = 'md', className = '', children }) {
  const toneCls =
    tone === 'blossom'
      ? 'bg-[#FFD5D5] border-[#E3A7AF]'
      : tone === 'soft'
        ? 'bg-[#FFE5E5] border-[#E3A7AF]'
        : tone === 'paper'
          ? 'bg-[#FFFDF9] border-[#E3A7AF]/90'
          : 'bg-[#FFF5F2] border-[#E3A7AF]/85';

  const padCls =
    padding === 'none'
      ? ''
      : padding === 'sm'
        ? 'p-4'
        : padding === 'lg'
          ? 'p-6 md:p-7'
          : 'p-5';

  return (
    <div
      className={`rounded-[14px] border shadow-[0_8px_24px_rgba(69,38,55,0.06)] ${toneCls} ${padCls} ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Unboxed Typographic Metric Strip — high signal, hairline vertical dividers, tabular numbers
 */
export function StMetricStrip({ items = [], className = '' }) {
  return (
    <div
      className={`grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E3A7AF]/80 rounded-[14px] border border-[#E3A7AF]/85 bg-[#FFF5F2] ${className}`}
    >
      {items.map((item, idx) => (
        <div key={item.label || idx} className="px-4 py-3.5 sm:px-5">
          <div className="font-display text-[11px] font-semibold text-[#6E4458]">
            {item.label}
          </div>
          <div
            className="mt-1 font-mono text-[22px] font-semibold tracking-tight tabular-nums leading-tight"
            style={{ color: item.accent || '#452637' }}
          >
            {item.value}
            {item.unit && (
              <span className="ml-1 font-display text-[12px] font-medium text-[#6E4458]">
                {item.unit}
              </span>
            )}
          </div>
          {item.detail && (
            <div className="mt-0.5 text-[11px] text-[#6E4458] truncate">{item.detail}</div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Fixed-Height Non-Obscuring Chart Inspection Header
 *
 * CRITICAL ANALYTICS DESIGN RULE:
 * Reserved space directly above the chart displays exact point values while hovering
 * or selecting points along the chart — NEVER covering curves or data lines with
 * floating tooltip boxes! Fixed min-height guarantees zero vertical layout shift.
 */
export function StChartReadoutHeader({
  title,
  subtitle,
  activeTitle,
  defaultPrompt = 'Hover or click any point along the corridor profile to inspect values',
  metrics = [],
  rightSlot = null,
}) {
  return (
    <div className="mb-3 border-b border-[#E3A7AF]/75 pb-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-editorial text-[19px] font-medium tracking-[-0.01em] text-[#452637]">
            {title}
          </h3>
          {subtitle && <p className="mt-0.5 text-[12px] text-[#6E4458]">{subtitle}</p>}
        </div>
        {rightSlot}
      </div>

      {/* Reserved fixed-height readout bar (never covers the plotted lines) */}
      <div
        aria-live="polite"
        className="mt-3 flex min-h-[46px] flex-wrap items-center justify-between gap-x-5 gap-y-1.5 rounded-[10px] border border-[#E3A7AF]/75 bg-[#FFE5E5]/70 px-3.5 py-2"
      >
        {metrics.length > 0 ? (
          <>
            <div className="font-display text-[12px] font-bold text-[#452637] whitespace-nowrap">
              {activeTitle}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              {metrics.map((m) => (
                <div key={m.label} className="flex items-baseline gap-1.5">
                  {m.color && (
                    <span
                      aria-hidden="true"
                      className="inline-block h-2 w-2 rounded-full self-center shrink-0"
                      style={{ backgroundColor: m.color }}
                    />
                  )}
                  <span className="text-[11px] font-medium text-[#6E4458]">{m.label}</span>
                  <span className="font-mono text-[12.5px] font-semibold text-[#452637] tabular-nums">
                    {m.value}
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-[12px] text-[#6E4458]">{defaultPrompt}</div>
        )}
      </div>
    </div>
  );
}

/**
 * Editorial Section Heading
 */
export function StSectionHeader({ eyebrow, title, description, actions = null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E3A7AF]/80 pb-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#B83F59]">
            {eyebrow}
          </div>
        )}
        <h2 className="mt-0.5 font-editorial text-[24px] md:text-[26px] font-medium tracking-[-0.015em] text-[#452637] leading-tight">
          {title}
        </h2>
        {description && (
          <p className="mt-1 max-w-[66ch] text-[13px] text-[#6E4458] leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/**
 * Clean Empty / Loading States
 */
export function StLoadingState({ label = 'Preparing engineering data…' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-16 text-center text-[#6E4458]">
      <Loader2 className="h-5 w-5 animate-spin text-[#B83F59]" />
      <p className="font-display text-[13px] font-medium">{label}</p>
    </div>
  );
}

export function StEmptyState({ title, description, action = null }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-[#E3A7AF] bg-[#FFE5E5]/45 px-6 py-12 text-center">
      <div className="font-editorial text-[18px] font-medium text-[#452637]">{title}</div>
      {description && (
        <p className="max-w-[46ch] text-[12.5px] text-[#6E4458] leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
