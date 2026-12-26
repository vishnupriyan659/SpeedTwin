import React, { useCallback, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';

/**
 * Single restrained road-reflector champagne glint triggered ONCE per meaningful click.
 * Never animates continuously.
 */
function useReflectorPulse() {
  const reducedMotion = useReducedMotionPref();
  const [pulseSeq, setPulseSeq] = useState(0);
  const trigger = useCallback(() => {
    if (!reducedMotion) {
      setPulseSeq((n) => n + 1);
    }
  }, [reducedMotion]);
  return [pulseSeq, trigger];
}

function ReflectorSparkle({ seq, tone = 'champagne' }) {
  if (!seq) return null;
  const fill = tone === 'twilight' ? '#F5D9A6' : '#F5D9A6';
  const stroke = tone === 'twilight' ? '#374578' : '#B83F59';
  return (
    <motion.svg
      key={seq}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      initial={{ opacity: 0.95, scale: 0.55 }}
      animate={{ opacity: 0, scale: 1.45 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className="pointer-events-none absolute -right-1 -top-1 z-20"
    >
      <path
        d="M8 1.2L9.4 6.6L14.8 8L9.4 9.4L8 14.8L6.6 9.4L1.2 8L6.6 6.6L8 1.2Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="0.7"
      />
    </motion.svg>
  );
}

/**
 * 1. LOCATE ON MAP — Miniature folded road map with a detailed berry location pin
 * that settles into its destination with a champagne reflection on activation.
 */
export function LocateMapButton({
  label = 'Locate on Map',
  onClick,
  active = false,
  compact = false,
  tone = 'rose', // 'rose' | 'twilight'
  ariaLabel,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  const isTwilight = tone === 'twilight';

  const handleClick = (e) => {
    triggerPulse();
    onClick?.(e);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={ariaLabel || label}
      aria-pressed={active || undefined}
      title={label}
      className={`group st-focus-ring st-btn-crafted relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] border font-semibold transition-all duration-150 active:translate-y-[1px] cursor-pointer ${
        compact ? 'px-2.5 py-1 text-[12px]' : 'px-3.5 py-1.5 text-[13px]'
      } ${
        active
          ? isTwilight
            ? 'border-[#374578] bg-[#374578] text-[#FFFDFB] shadow-[0_6px_16px_rgba(55,69,120,0.2)]'
            : 'border-[#B83F59] bg-[#B83F59] text-[#FFFDFB] shadow-[0_6px_16px_rgba(184,63,89,0.2)]'
          : isTwilight
            ? 'border-[#374578]/45 bg-[#FFFDFB] text-[#374578] hover:border-[#374578] hover:bg-[#EEF1FA]'
            : 'border-[#B83F59]/45 bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} tone={tone} />
      <svg
        width={compact ? 16 : 18}
        height={compact ? 16 : 18}
        viewBox="0 0 20 20"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Miniature folded road map panels */}
        <path
          d="M2.2 6.8L6.6 5.2L12.8 7L17.6 5.4V15.2L12.8 16.8L6.6 15L2.2 16.6V6.8Z"
          fill={active ? '#FFFDFB' : '#FFF5F2'}
          fillOpacity={active ? '0.2' : '1'}
          stroke={active ? '#FFFDFB' : isTwilight ? '#374578' : '#452637'}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <line
          x1="6.6"
          y1="5.4"
          x2="6.6"
          y2="14.9"
          stroke={active ? '#F5D9A6' : '#D49AA4'}
          strokeWidth="0.9"
        />
        <line
          x1="12.8"
          y1="7.1"
          x2="12.8"
          y2="16.5"
          stroke={active ? '#F5D9A6' : '#D49AA4'}
          strokeWidth="0.9"
        />
        {/* Miniature route path across map */}
        <path
          d="M4.2 13.6C6.2 11.5 8.8 11.8 11.1 10.6"
          stroke={active ? '#F5D9A6' : '#B83F59'}
          strokeWidth="1.15"
          strokeDasharray="2 1.8"
          strokeLinecap="round"
        />
        {/* Detailed berry location pin that settles downward on hover/press */}
        <g className="transition-transform duration-150 group-hover:-translate-y-[1px] group-active:translate-y-[1px]">
          <path
            d="M12.6 12.2C12.6 12.2 16 8.8 16 6.2A3.4 3.4 0 1 0 9.2 6.2C9.2 8.8 12.6 12.2 12.6 12.2Z"
            fill={active ? '#F5D9A6' : isTwilight ? '#374578' : '#B83F59'}
            stroke={active ? '#452637' : '#452637'}
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <circle cx="12.6" cy="6.1" r="1.25" fill="#FFFDFB" />
          <circle cx="11.6" cy="4.8" r="0.55" fill="#F5D9A6" />
        </g>
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}

/**
 * 2. FILTER — Miniature mechanical adjustment instrument with physical sliding markers.
 */
export function FilterInstrumentButton({
  label = 'Filter',
  count = 0,
  active = false,
  onClick,
  ariaExpanded,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  return (
    <button
      type="button"
      onClick={(e) => {
        triggerPulse();
        onClick?.(e);
      }}
      aria-expanded={ariaExpanded}
      className={`group st-focus-ring st-btn-crafted relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] border px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 active:translate-y-[1px] cursor-pointer ${
        active || count > 0
          ? 'border-[#B83F59] bg-[#FFF2EE] text-[#B83F59]'
          : 'border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} />
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <line x1="3" y1="6" x2="17" y2="6" stroke="#452637" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="3" y1="10.2" x2="17" y2="10.2" stroke="#452637" strokeWidth="1.3" strokeLinecap="round" />
        <line x1="3" y1="14.4" x2="17" y2="14.4" stroke="#452637" strokeWidth="1.3" strokeLinecap="round" />
        {/* Mechanical sliding Vernier markers */}
        <rect
          x={active ? '10.5' : '6'}
          y="4.2"
          width="3.6"
          height="3.6"
          rx="1"
          fill="#F5D9A6"
          stroke="#B83F59"
          strokeWidth="1.15"
          className="transition-all duration-200"
        />
        <rect
          x={active ? '5.2' : '11.4'}
          y="8.4"
          width="3.6"
          height="3.6"
          rx="1"
          fill="#B83F59"
          stroke="#452637"
          strokeWidth="1.05"
          className="transition-all duration-200"
        />
        <rect
          x={active ? '11.8' : '7.4'}
          y="12.6"
          width="3.6"
          height="3.6"
          rx="1"
          fill="#FFFDFB"
          stroke="#452637"
          strokeWidth="1.15"
          className="transition-all duration-200"
        />
      </svg>
      <span>{label}</span>
      {count > 0 && (
        <span className="font-mono text-[11.5px] font-bold tabular-nums text-[#B83F59]">
          ({count})
        </span>
      )}
    </button>
  );
}

/**
 * 3. COMPARE — Two parallel illustrated highway lanes with a movable measurement indicator.
 */
export function CompareLanesButton({
  label = 'Compare',
  active = false,
  disabled = false,
  compact = false,
  onClick,
  ariaLabel,
  title,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        if (!disabled) triggerPulse();
        onClick?.(e);
      }}
      aria-label={ariaLabel || label}
      aria-pressed={active || undefined}
      title={title || label}
      className={`group st-focus-ring relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border font-semibold transition-all duration-150 active:translate-y-[1px] ${
        compact ? 'px-2 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
      } ${
        disabled
          ? 'border-[#E3A7AF]/65 bg-[#FFF9F6] text-[#9A687A] cursor-not-allowed'
          : active
            ? 'border-[#B83F59] bg-[#B83F59] text-[#FFFDFB] cursor-pointer shadow-[0_4px_12px_rgba(184,63,89,0.2)]'
            : 'border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] cursor-pointer'
      } ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} />
      <svg width={compact ? 15 : 17} height={compact ? 15 : 17} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        {/* Dual parallel highway lanes */}
        <rect
          x="3.5"
          y="3"
          width="5"
          height="14"
          rx="1.2"
          fill={active ? '#FFFDFB' : '#FFF5F2'}
          fillOpacity={active ? '0.2' : '1'}
          stroke={active ? '#FFFDFB' : '#452637'}
          strokeWidth="1.2"
        />
        <rect
          x="11.5"
          y="3"
          width="5"
          height="14"
          rx="1.2"
          fill={active ? '#FFFDFB' : '#FFF5F2'}
          fillOpacity={active ? '0.2' : '1'}
          stroke={active ? '#FFFDFB' : '#452637'}
          strokeWidth="1.2"
        />
        <line x1="6" y1="5" x2="6" y2="15" stroke={active ? '#F5D9A6' : '#B83F59'} strokeWidth="1" strokeDasharray="2 2" />
        <line x1="14" y1="5" x2="14" y2="15" stroke={active ? '#F5D9A6' : '#0E7A56'} strokeWidth="1" strokeDasharray="2 2" />
        {/* Caliper bridge / movable measurement bar */}
        <line
          x1="2.2"
          y1={active ? '7.5' : '10.2'}
          x2="17.8"
          y2={active ? '7.5' : '10.2'}
          stroke={active ? '#F5D9A6' : '#B83F59'}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <circle
          cx="10"
          cy={active ? '7.5' : '10.2'}
          r="1.6"
          fill="#F5D9A6"
          stroke="#452637"
          strokeWidth="1"
        />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}

/**
 * 4. FIT MAP — Four delicate survey corners surrounding a miniature road alignment.
 */
export function FitSurveyButton({ onClick, label = 'Fit', className = '' }) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  return (
    <button
      type="button"
      onClick={(e) => {
        triggerPulse();
        onClick?.(e);
      }}
      aria-label="Fit entire corridor in map view"
      title="Fit corridor alignment"
      className={`group st-focus-ring relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border border-[#D9A7B0] bg-[#FFFDFB] px-2.5 py-1 text-[11.5px] font-semibold text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] transition-all duration-150 active:translate-y-[1px] cursor-pointer ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} />
      <svg width="15" height="15" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <path
          d="M2.2 6V2.5H5.7M12.3 2.5H15.8V6M15.8 12V15.5H12.3M5.7 15.5H2.2V12"
          stroke="#452637"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M5.2 12.6C6.9 9.5 10.6 9.2 12.8 5.4"
          stroke="#B83F59"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <circle cx="5.2" cy="12.6" r="1.4" fill="#F5D9A6" stroke="#452637" strokeWidth="0.9" />
        <circle cx="12.8" cy="5.4" r="1.4" fill="#B83F59" stroke="#452637" strokeWidth="0.9" />
      </svg>
      {label && <span className="hidden sm:inline">{label}</span>}
    </button>
  );
}

/**
 * 5. INSPECT — Handcrafted magnifying lens with a subtle reflection sweep across the glass.
 */
export function InspectLensButton({
  label = 'Inspect',
  onClick,
  active = false,
  compact = false,
  tone = 'rose',
  ariaLabel,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  const isTwilight = tone === 'twilight';
  return (
    <button
      type="button"
      onClick={(e) => {
        triggerPulse();
        onClick?.(e);
      }}
      aria-label={ariaLabel || label}
      aria-expanded={active || undefined}
      title={label}
      className={`group st-focus-ring relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border font-semibold transition-all duration-150 active:translate-y-[1px] cursor-pointer ${
        compact ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[12.5px]'
      } ${
        active
          ? isTwilight
            ? 'border-[#374578] bg-[#EEF1FA] text-[#374578]'
            : 'border-[#B83F59] bg-[#FFF0EC] text-[#B83F59]'
          : isTwilight
            ? 'border-[#C6CCE3] bg-[#FFFDFB] text-[#374578] hover:border-[#374578]'
            : 'border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} tone={tone} />
      <svg width={compact ? 15 : 16} height={compact ? 15 : 16} viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        <circle
          cx="8.6"
          cy="8.6"
          r="5.4"
          fill="#FFFDFB"
          stroke={isTwilight ? '#374578' : '#452637'}
          strokeWidth="1.4"
        />
        <circle
          cx="8.6"
          cy="8.6"
          r="3.8"
          fill={isTwilight ? '#E7EBF8' : '#FFE8E5'}
          fillOpacity="0.65"
        />
        {/* Subtle glass reflection arc */}
        <path
          d="M6.3 6.8C6.9 5.9 8 5.5 9.1 5.6"
          stroke="#F5D9A6"
          strokeWidth="1.4"
          strokeLinecap="round"
          className="transition-opacity duration-200 group-hover:opacity-100 opacity-80"
        />
        <line
          x1="12.7"
          y1="12.7"
          x2="16.8"
          y2="16.8"
          stroke={isTwilight ? '#374578' : '#B83F59'}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="16.8" cy="16.8" r="0.8" fill="#F5D9A6" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}

/**
 * 6. UPLOAD EVIDENCE — Illustrated photograph sliding into a survey document holder.
 */
export function UploadEvidenceButton({
  label = 'Upload Evidence',
  accept = 'image/jpeg,image/png,image/webp',
  onChange,
  tone = 'rose',
  prominent = false,
  className = '',
}) {
  const isTwilight = tone === 'twilight';
  return (
    <label
      className={`group st-focus-ring relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] border font-semibold transition-all duration-150 active:translate-y-[1px] cursor-pointer ${
        prominent ? 'px-4 py-2 text-[13px]' : 'px-3 py-1.5 text-[12.5px]'
      } ${
        prominent
          ? isTwilight
            ? 'border-[#374578] bg-[#374578] text-[#FFFDFB] hover:bg-[#2A3560]'
            : 'border-[#B83F59] bg-[#B83F59] text-[#FFFDFB] hover:bg-[#9E324A] shadow-[0_6px_16px_rgba(184,63,89,0.2)]'
          : isTwilight
            ? 'border-[#C6CCE3] bg-[#FFFDFB] text-[#374578] hover:border-[#374578] hover:bg-[#EEF1FA]'
            : 'border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59]'
      } ${className}`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        {/* Survey document holder back */}
        <path
          d="M3 8.5H17V16.2C17 16.9 16.4 17.5 15.7 17.5H4.3C3.6 17.5 3 16.9 3 16.2V8.5Z"
          fill={prominent ? '#FFFDFB' : '#FFF5F2'}
          fillOpacity={prominent ? '0.2' : '1'}
          stroke={prominent ? '#FFFDFB' : isTwilight ? '#374578' : '#452637'}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        {/* Illustrated photograph sliding into holder */}
        <g className="transition-transform duration-200 group-hover:-translate-y-[1.5px]">
          <rect
            x="5.2"
            y="3"
            width="9.6"
            height="7.6"
            rx="1.2"
            fill="#FFFDFB"
            stroke={prominent ? '#F5D9A6' : '#B83F59'}
            strokeWidth="1.2"
          />
          <path d="M6.6 9.1L8.9 6.7L10.7 8.4L12.1 7.2L13.5 9.1H6.6Z" fill="#F5D9A6" />
          <circle cx="12.2" cy="5.2" r="0.9" fill="#B83F59" />
        </g>
        {/* Front holder lip */}
        <path
          d="M3 10.6H7.2L8.3 12H11.7L12.8 10.6H17"
          stroke={prominent ? '#F5D9A6' : isTwilight ? '#374578' : '#452637'}
          strokeWidth="1.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{label}</span>
      <input type="file" accept={accept} onChange={onChange} className="sr-only" />
    </label>
  );
}

/**
 * 7. VERIFY — Physical inspection-stamp interaction.
 */
export function VerifyStampButton({
  label = 'Confirm',
  onClick,
  variant = 'confirm', // 'confirm' | 'reject' | 'maintenance'
  disabled = false,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  const styles =
    variant === 'reject'
      ? 'border-[#D12E47]/45 bg-[#FFFDFB] text-[#D12E47] hover:bg-[#FFF1F2] hover:border-[#D12E47]'
      : variant === 'maintenance'
        ? 'border-[#B45309]/45 bg-[#FFFDFB] text-[#92400E] hover:bg-[#FFFBEB] hover:border-[#B45309]'
        : 'border-[#0E7A56]/50 bg-[#ECFDF5] text-[#0E7A56] hover:bg-[#D1FAE5] hover:border-[#0E7A56]';

  const ink =
    variant === 'reject' ? '#D12E47' : variant === 'maintenance' ? '#B45309' : '#0E7A56';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        triggerPulse();
        onClick?.(e);
      }}
      className={`group st-focus-ring relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[9px] border px-3 py-1.5 text-[12.5px] font-semibold transition-all duration-150 active:translate-y-[1.5px] disabled:opacity-50 cursor-pointer ${styles} ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} />
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
        {/* Stamp handle */}
        <g className="transition-transform duration-150 group-active:translate-y-[1.5px]">
          <path
            d="M8.5 5.2C8.5 3.8 11.5 3.8 11.5 5.2C11.5 6.4 10.9 7.2 10.9 8.6H9.1C9.1 7.2 8.5 6.4 8.5 5.2Z"
            fill="#F5D9A6"
            stroke="#452637"
            strokeWidth="1.2"
          />
          <rect
            x="4.5"
            y="8.6"
            width="11"
            height="3.4"
            rx="1.2"
            fill="#FFFDFB"
            stroke={ink}
            strokeWidth="1.25"
          />
        </g>
        {/* Ink impression line + check/mark */}
        <line x1="3.5" y1="15.4" x2="16.5" y2="15.4" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
        {variant === 'confirm' && (
          <path d="M8.1 10.3L9.5 11.5L12.1 9.2" stroke={ink} strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
        )}
      </svg>
      <span>{label}</span>
    </button>
  );
}

/**
 * 8. EXPAND DETAILS — Handcrafted hanging engineering tab / suspended highway-sign attachment
 * with mounting grommets and a rotating hinge that opens a separate detail sheet.
 */
export function HangingDetailTab({
  title,
  meta = null,
  active = false,
  tone = 'rose', // 'rose' | 'twilight' | 'amber'
  onClick,
  className = '',
}) {
  const [pulseSeq, triggerPulse] = useReflectorPulse();
  const isTwilight = tone === 'twilight';
  const isAmber = tone === 'amber';

  const borderStroke = active
    ? isTwilight
      ? '#374578'
      : isAmber
        ? '#B45309'
        : '#B83F59'
    : isTwilight
      ? '#B5BEDB'
      : isAmber
        ? '#DFBD85'
        : '#D9A7B0';

  const surfaceCls = active
    ? isTwilight
      ? 'border-[#374578] bg-[#EEF1FA] text-[#2B3763]'
      : isAmber
        ? 'border-[#B45309] bg-[#FFF4DC] text-[#78350F]'
        : 'border-[#B83F59] bg-[#FFEAE6] text-[#8E2A42]'
    : isTwilight
      ? 'border-[#C6CCE3] bg-[#FFFDFB] text-[#374578] hover:border-[#374578] hover:bg-[#F3F5FC]'
      : isAmber
        ? 'border-[#E6C58D] bg-[#FFFDFB] text-[#5E4026] hover:border-[#B45309] hover:bg-[#FFFBF0]'
        : 'border-[#E3A7AF]/90 bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:bg-[#FFF5F2]';

  return (
    <button
      type="button"
      aria-expanded={active}
      onClick={(e) => {
        triggerPulse();
        onClick?.(e);
      }}
      className={`group st-focus-ring relative inline-flex items-center gap-2.5 rounded-b-[11px] rounded-t-[4px] border px-3.5 py-2 text-left transition-all duration-150 cursor-pointer ${
        active ? 'translate-y-[1px] shadow-[0_6px_16px_rgba(69,38,55,0.1)]' : 'hover:translate-y-[1px]'
      } ${surfaceCls} ${className}`}
    >
      <ReflectorSparkle seq={pulseSeq} tone={tone} />
      {/* Miniature top hanging gantry brackets */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[4px] left-4 h-[4px] w-[2px] rounded-full"
        style={{ backgroundColor: borderStroke }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-[4px] right-4 h-[4px] w-[2px] rounded-full"
        style={{ backgroundColor: borderStroke }}
      />

      {/* Suspended highway sign attachment SVG with rotating hinge */}
      <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0">
        <line x1="2.5" y1="3.2" x2="15.5" y2="3.2" stroke={borderStroke} strokeWidth="1.4" strokeLinecap="round" />
        <line x1="5.5" y1="3.2" x2="5.5" y2="6.2" stroke={borderStroke} strokeWidth="1.15" />
        <line x1="12.5" y1="3.2" x2="12.5" y2="6.2" stroke={borderStroke} strokeWidth="1.15" />
        <rect
          x="3.2"
          y="6.2"
          width="11.6"
          height="8.6"
          rx="1.8"
          fill={active ? '#F5D9A6' : '#FFF9F6'}
          stroke={borderStroke}
          strokeWidth="1.2"
        />
        <line x1="5.8" y1="9.4" x2="12.2" y2="9.4" stroke="#452637" strokeWidth="1.1" strokeLinecap="round" />
        <line x1="5.8" y1="12" x2="9.8" y2="12" stroke="#8F6074" strokeWidth="1.1" strokeLinecap="round" />
      </svg>

      <div className="min-w-0 leading-tight">
        <span className="text-[13px] font-semibold whitespace-nowrap">{title}</span>
        {meta && (
          <span className="ml-2 font-mono text-[11.5px] font-medium text-[#8F6074] tabular-nums whitespace-nowrap">
            {meta}
          </span>
        )}
      </div>

      {/* Rotating hinge indicator */}
      <svg
        width="13"
        height="13"
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 transition-transform duration-200 ${active ? 'rotate-90' : 'group-hover:translate-x-0.5'}`}
      >
        <path
          d="M5 3.2L9.2 7L5 10.8"
          stroke={borderStroke}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

/**
 * 9. PREVIOUS / NEXT SEGMENT — Directional highway sign arrows with restrained physical movement.
 */
export function SegmentNavArrows({
  onPrev,
  onNext,
  disablePrev = false,
  disableNext = false,
  label = null,
}) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disablePrev}
        onClick={onPrev}
        aria-label="Previous segment"
        title="Previous segment"
        className="group st-focus-ring inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 18 18"
          fill="none"
          aria-hidden="true"
          className="transition-transform duration-150 group-hover:-translate-x-0.5"
        >
          <path
            d="M14.5 5.5H8L4 9L8 12.5H14.5V5.5Z"
            fill="#FFF5F2"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line x1="11.5" y1="9" x2="7.5" y2="9" stroke="#B83F59" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
      {label && (
        <span className="px-1.5 font-mono text-[12px] font-semibold text-[#452637] tabular-nums">
          {label}
        </span>
      )}
      <button
        type="button"
        disabled={disableNext}
        onClick={onNext}
        aria-label="Next segment"
        title="Next segment"
        className="group st-focus-ring inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#D9A7B0] bg-[#FFFDFB] text-[#452637] hover:border-[#B83F59] hover:text-[#B83F59] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 18 18"
          fill="none"
          aria-hidden="true"
          className="transition-transform duration-150 group-hover:translate-x-0.5"
        >
          <path
            d="M3.5 5.5H10L14 9L10 12.5H3.5V5.5Z"
            fill="#FFF5F2"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <line x1="6.5" y1="9" x2="10.5" y2="9" stroke="#B83F59" strokeWidth="1.25" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/**
 * 10. CLOSE — Discreet, carefully drawn architectural close control.
 */
export function CloseInstrumentButton({ onClick, ariaLabel = 'Close', label = null, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`group st-focus-ring st-btn-crafted inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[9px] border border-[#D9A7B0]/85 bg-[#FFFDFB] text-[#6E4458] hover:border-[#B83F59] hover:text-[#B83F59] transition-colors cursor-pointer ${
        label ? 'px-2.5 py-1 text-[11.5px] font-semibold' : 'h-8 w-8'
      } ${className}`}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 st-icon-close-x">
        <path
          d="M4.2 4.2L11.8 11.8M11.8 4.2L4.2 11.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="8" cy="8" r="1.15" fill="#F5D9A6" className="opacity-0 group-hover:opacity-100 transition-opacity" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  );
}

/**
 * HANDCRAFTED SLIDING DAYLIGHT HORIZON INSTRUMENT (For NightSight)
 * Replaces generic Day / Twilight / Night buttons with an illustrated sun / horizon / moon instrument.
 */
export function DaylightHorizonSlider({ value = 'night', onChange }) {
  const reducedMotion = useReducedMotionPref();
  const options = [
    { id: 'day', label: 'Day' },
    { id: 'twilight', label: 'Twilight' },
    { id: 'night', label: 'Night' },
  ];
  const activeIdx = Math.max(0, options.findIndex((o) => o.id === value));

  return (
    <div
      role="radiogroup"
      aria-label="Daylight visibility lighting condition"
      className="relative inline-grid grid-cols-3 items-center rounded-[12px] border border-[#B8C1DC] bg-[#ECEFF9] p-1 select-none"
    >
      {/* Physical sliding champagne-framed indicator */}
      <motion.span
        aria-hidden="true"
        animate={{ x: `${activeIdx * 100}%` }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-none absolute left-1 top-1 bottom-1 w-[calc((100%-8px)/3)] rounded-[9px] bg-[#374578] shadow-[0_4px_12px_rgba(55,69,120,0.28)] ring-1 ring-[#F5D9A6]/55"
      />

      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange?.(opt.id)}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              active ? 'text-[#FFFDFB]' : 'text-[#4B5884] hover:text-[#2B3763]'
            }`}
          >
            {opt.id === 'day' && (
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <circle
                  cx="9"
                  cy="9"
                  r="3.4"
                  fill={active ? '#F5D9A6' : '#F5D9A6'}
                  stroke={active ? '#FFFDFB' : '#B45309'}
                  strokeWidth="1.2"
                />
                <path
                  d="M9 2.3V4M9 14V15.7M2.3 9H4M14 9H15.7M4.3 4.3L5.5 5.5M12.5 12.5L13.7 13.7M13.7 4.3L12.5 5.5M5.5 12.5L4.3 13.7"
                  stroke={active ? '#F5D9A6' : '#B45309'}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                />
              </svg>
            )}
            {opt.id === 'twilight' && (
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path
                  d="M4.6 11.4A4.4 4.4 0 0 1 13.4 11.4Z"
                  fill="#F5D9A6"
                  stroke={active ? '#FFFDFB' : '#B83F59'}
                  strokeWidth="1.15"
                />
                <line
                  x1="2.2"
                  y1="11.6"
                  x2="15.8"
                  y2="11.6"
                  stroke={active ? '#F5D9A6' : '#374578'}
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
                <line
                  x1="5.2"
                  y1="14"
                  x2="12.8"
                  y2="14"
                  stroke={active ? '#C7CFE8' : '#7C87AD'}
                  strokeWidth="1.1"
                  strokeLinecap="round"
                />
              </svg>
            )}
            {opt.id === 'night' && (
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <path
                  d="M11.6 3.3A5.3 5.3 0 1 0 14.8 11.8A4.1 4.1 0 1 1 11.6 3.3Z"
                  fill={active ? '#F5D9A6' : '#C7CFE8'}
                  stroke={active ? '#FFFDFB' : '#374578'}
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
                <circle cx="13.5" cy="5.5" r="0.85" fill="#F5D9A6" />
              </svg>
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * ZERO-HOVER-RECTANGLE PRECISION SVG BAR INSTRUMENT
 * Completely eliminates Recharts' transparent rectangular hover strips.
 * - Only the active bar responds: color deepens slightly, champagne highlight caps its top edge,
 *   and a crisp tabular count sits precisely above the bar.
 * - Clicking pins selection until clicked again or cleared.
 * - Content-driven height with zero blank void.
 */
function darkenHex(hex, amount = 0.16) {
  if (!hex || !hex.startsWith('#') || hex.length !== 7) return hex;
  const r = Math.max(0, Math.round(parseInt(hex.slice(1, 3), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(hex.slice(3, 5), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(hex.slice(5, 7), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function PrecisionBarChart({
  data = [],
  valueKey = 'count',
  labelKey = 'label',
  getColor,
  selectedIndex = null,
  hoveredIndex = null,
  onHoverIndex,
  onSelectIndex,
  height = 198,
  ariaLabel = 'Distribution bar chart',
}) {
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));
  const niceMax = maxVal <= 5 ? Math.max(4, maxVal) : Math.ceil(maxVal / 5) * 5;
  const yTicks = [0, Math.round(niceMax / 2), niceMax];

  const padLeft = 34;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 30;
  const viewW = Math.max(360, data.length * 76 + padLeft + padRight);
  const viewH = height;
  const plotW = viewW - padLeft - padRight;
  const plotH = viewH - padTop - padBottom;
  const slotW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(48, Math.max(20, slotW * 0.56));

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="block w-full h-auto select-none overflow-visible"
      role="img"
      aria-label={ariaLabel}
      onMouseLeave={() => onHoverIndex?.(null)}
    >
      {/* Subtle Horizontal Calibration Gridlines */}
      {yTicks.map((tick) => {
        const y = padTop + plotH - (tick / niceMax) * plotH;
        return (
          <g key={`ytick-${tick}`}>
            <line
              x1={padLeft}
              y1={y}
              x2={viewW - padRight}
              y2={y}
              stroke="#E3A7AF"
              strokeOpacity={tick === 0 ? '0.7' : '0.32'}
              strokeDasharray={tick === 0 ? undefined : '2 4'}
              strokeWidth="1"
            />
            <text
              x={padLeft - 8}
              y={y + 3.5}
              textAnchor="end"
              fill="#8F6074"
              fontSize="11"
              fontFamily="IBM Plex Mono, monospace"
            >
              {tick}
            </text>
          </g>
        );
      })}

      {/* Precision Individual Bars — ZERO background hover rectangles */}
      {data.map((item, idx) => {
        const val = Number(item[valueKey] || 0);
        const rawH = (val / niceMax) * plotH;
        const barH = val > 0 ? Math.max(5, rawH) : 2;
        const cx = padLeft + slotW * idx + slotW / 2;
        const x = cx - barW / 2;
        const y = padTop + plotH - barH;
        const baseColor = getColor ? getColor(item, idx) : '#FFB547';
        const isSelected = selectedIndex === idx;
        const isHovered = hoveredIndex === idx;
        const isActive = isSelected || isHovered;
        const isDimmed = selectedIndex !== null && !isSelected && !isHovered;
        const fillColor = isActive ? darkenHex(baseColor, 0.16) : baseColor;

        return (
          <g
            key={item.id || item[labelKey] || idx}
            role="button"
            tabIndex={0}
            aria-label={`${item[labelKey]}: ${val} segments`}
            aria-pressed={isSelected}
            onMouseEnter={() => onHoverIndex?.(idx)}
            onFocus={() => onHoverIndex?.(idx)}
            onBlur={() => onHoverIndex?.(null)}
            onClick={() => onSelectIndex?.(idx)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectIndex?.(idx);
              }
            }}
            className="cursor-pointer outline-none"
          >
            {/* Actual bar only */}
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={val > 0 ? 4 : 1}
              fill={fillColor}
              fillOpacity={isDimmed ? 0.45 : isActive ? 1 : 0.88}
              className="transition-all duration-150"
            />

            {/* Delicate champagne highlight along the top edge of the active bar */}
            {isActive && val > 0 && (
              <>
                <line
                  x1={x + 1.5}
                  y1={y + 1.2}
                  x2={x + barW - 1.5}
                  y2={y + 1.2}
                  stroke="#F5D9A6"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={barH}
                  rx="4"
                  fill="none"
                  stroke="#452637"
                  strokeWidth={isSelected ? '1.5' : '1'}
                />
              </>
            )}

            {/* Precisely positioned numerical value right above the bar */}
            <text
              x={cx}
              y={Math.max(13, y - 7)}
              textAnchor="middle"
              fill={isActive ? '#452637' : '#8F6074'}
              fontSize={isActive ? '12.5' : '11'}
              fontWeight={isActive ? '700' : '500'}
              fontFamily="IBM Plex Mono, monospace"
              opacity={isActive ? 1 : isDimmed ? 0.35 : 0.72}
              className="transition-all duration-150"
            >
              {val}
            </text>

            {/* Category label on baseline */}
            <text
              x={cx}
              y={padTop + plotH + 17}
              textAnchor="middle"
              fill={isActive ? '#452637' : '#6E4458'}
              fontSize="11.5"
              fontWeight={isActive ? '700' : '500'}
              fontFamily="DM Sans, sans-serif"
            >
              {item[labelKey]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
