import React from 'react';

/* ============================================================================
 * 1. FLOATING NAVIGATION STRIP — FIVE HANDCRAFTED MINIATURE ILLUSTRATIONS
 * ============================================================================ */

export function ReportsNavIllustration({ id, active = false, className = 'h-5 w-5' }) {
  const stroke = active ? '#452637' : '#6E4458';
  const accent = active ? '#B83F59' : '#B83F59';
  const paper = active ? '#FFFDF9' : '#FFF8F6';
  const champagne = '#F5D9A6';

  if (id === 'studio') {
    // Illustrated engineering document with miniature highway line & folded corner
    return (
      <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
        <path
          d="M5.5 3.5H16.2L20.5 7.8V21.5C20.5 22.3 19.8 23 19 23H5.5C4.7 23 4 22.3 4 21.5V5C4 4.2 4.7 3.5 5.5 3.5Z"
          fill={paper}
          stroke={stroke}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M16 3.5V8H20.5"
          fill={champagne}
          stroke={stroke}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <path
          d="M7.5 11.2C9.5 11.2 9.4 14.4 11.8 14.4C14.2 14.4 14.3 11.5 16.8 11.5"
          stroke={accent}
          strokeWidth="1.65"
          strokeLinecap="round"
        />
        <path
          d="M7.5 17.6H16.8M7.5 20H13.5"
          stroke={stroke}
          strokeOpacity="0.6"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (id === 'exports') {
    // Stacked files with download arrow moving into tray
    return (
      <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
        <rect
          x="7.5"
          y="3.5"
          width="13"
          height="14.5"
          rx="2"
          fill={champagne}
          fillOpacity="0.55"
          stroke={stroke}
          strokeWidth="1.2"
        />
        <rect
          x="4.5"
          y="5.8"
          width="13"
          height="14.5"
          rx="2"
          fill={paper}
          stroke={stroke}
          strokeWidth="1.35"
        />
        <g className="st-icon-download-arrow">
          <path
            d="M11 9.5V15.5M8.6 13.4L11 15.8L13.4 13.4"
            stroke={accent}
            strokeWidth="1.55"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        <path
          d="M7.8 18.2H14.2"
          stroke={stroke}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (id === 'evidence') {
    // Magnifying glass over a segmented road strip
    return (
      <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
        <path
          d="M3.5 18.5C7 15.6 10.2 19.6 14 16.8C16.8 14.8 19.5 15.4 22.5 13.5"
          stroke={stroke}
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeOpacity="0.22"
        />
        <path
          d="M3.5 18.5C7 15.6 10.2 19.6 14 16.8"
          stroke={accent}
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M14.5 16.5C17.2 14.8 19.6 15.3 22.5 13.5"
          stroke="#0D9488"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <g className="st-icon-magnifier">
          <circle
            cx="12.2"
            cy="10.4"
            r="5.1"
            fill={paper}
            fillOpacity="0.88"
            stroke={stroke}
            strokeWidth="1.4"
          />
          <circle cx="12.2" cy="10.4" r="2.2" fill={champagne} fillOpacity="0.65" />
          <path
            d="M16.1 14.2L20.5 18.6"
            stroke={stroke}
            strokeWidth="1.85"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  if (id === 'validation') {
    // Measuring instrument / drafting ruler with plotted observations
    return (
      <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
        <rect
          x="3.5"
          y="4.5"
          width="19"
          height="17"
          rx="2.5"
          fill={paper}
          stroke={stroke}
          strokeWidth="1.35"
        />
        <path
          d="M6.8 17.8H19.4M6.8 8V17.8"
          stroke={stroke}
          strokeOpacity="0.55"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
        <path
          d="M7.4 16.8L18.4 9.2"
          stroke={champagne}
          strokeWidth="1.5"
          strokeDasharray="2.2 2"
          strokeLinecap="round"
        />
        <circle cx="9.6" cy="14.9" r="1.45" fill={accent} />
        <circle cx="13.2" cy="13.2" r="1.45" fill="#0D9488" />
        <circle cx="16.4" cy="10.1" r="1.45" fill={accent} />
        <path d="M13.2 10.6V15.7" stroke={stroke} strokeWidth="0.9" strokeOpacity="0.65" />
      </svg>
    );
  }

  // History — archived documents with miniature clock dial
  return (
    <svg viewBox="0 0 26 26" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 7.2C4 6.2 4.8 5.4 5.8 5.4H10.2L11.8 7.2H18.4C19.4 7.2 20.2 8 20.2 9V17.5C20.2 18.5 19.4 19.3 18.4 19.3H5.8C4.8 19.3 4 18.5 4 17.5V7.2Z"
        fill={paper}
        stroke={stroke}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M7 11.3H14.5M7 14.1H12" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="18" cy="18" r="5" fill={champagne} stroke={stroke} strokeWidth="1.3" />
      <g className="st-icon-clock-hand">
        <path d="M18 15.4V18L19.9 19" stroke={accent} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/* ============================================================================
 * 2. HANDCRAFTED MINIATURE A4 REPORT TEMPLATE PREVIEWS (7 UNIQUE IDENTITIES)
 * ============================================================================ */

export function TemplateThumbnailSvg({ templateId, active = false, locked = false }) {
  const border = active ? '#B83F59' : '#D9A7AE';
  const ink = '#452637';
  const accent = '#B83F59';
  const champagne = '#F5D9A6';
  const teal = '#0D9488';

  return (
    <svg
      viewBox="0 0 64 82"
      fill="none"
      className="h-[68px] w-[54px] shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {/* Subtle archival paper stack shadow */}
      <rect x="6" y="6" width="54" height="72" rx="4" fill="#452637" fillOpacity={active ? '0.12' : '0.07'} />
      {/* Main miniature A4 sheet */}
      <path
        d="M5 4H46L57 15V74C57 75.6 55.6 77 54 77H5C3.4 77 2 75.6 2 74V7C2 5.4 3.4 4 5 4Z"
        fill="#FFFEFC"
        stroke={border}
        strokeWidth={active ? '1.6' : '1.2'}
      />
      {/* Top engineering rule */}
      <rect x="7" y="9" width="32" height="2.4" rx="1.2" fill={locked ? '#94A3B8' : accent} />

      {/* Template-specific miniature visual identity */}
      {templateId === 'executive' && (
        <g>
          {/* Compact KPI band + corridor ribbon */}
          <rect x="7" y="15" width="13.5" height="9" rx="1.5" fill="#FFF3EF" stroke="#E3A7AF" strokeWidth="0.7" />
          <rect x="23" y="15" width="13.5" height="9" rx="1.5" fill="#FFF3EF" stroke="#E3A7AF" strokeWidth="0.7" />
          <rect x="39" y="15" width="13" height="9" rx="1.5" fill={champagne} fillOpacity="0.45" stroke="#D4A373" strokeWidth="0.7" />
          {/* Winding corridor line */}
          <rect x="7" y="28" width="45" height="21" rx="2" fill="#FFF9F7" stroke="#E8C6CB" strokeWidth="0.8" />
          <path d="M11 43C18 42 20 33 29 35C38 37 40 31 48 33" stroke={teal} strokeWidth="2.2" strokeLinecap="round" />
          <path d="M25 34.8C29 35 33 36.2 37 34.4" stroke={accent} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="11" cy="43" r="1.8" fill={ink} />
          <circle cx="48" cy="33" r="1.8" fill={accent} />
          {/* Summary lines */}
          <path d="M7 55H46M7 60H50M7 65H36" stroke={ink} strokeOpacity="0.42" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}

      {templateId === 'detailed' && (
        <g>
          {/* Full alignment with segment ticks + structured inventory table */}
          <rect x="7" y="15" width="45" height="22" rx="2" fill="#FFF9F7" stroke="#E8C6CB" strokeWidth="0.8" />
          <path d="M10 31L19 25L29 27L39 20L49 23" stroke={teal} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M19 25L29 27" stroke="#D97706" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M39 20L49 23" stroke={accent} strokeWidth="2.3" strokeLinecap="round" />
          {[14, 24, 34, 44].map((tx) => (
            <line key={tx} x1={tx} y1="18" x2={tx} y2="34" stroke="#E3A7AF" strokeWidth="0.6" strokeDasharray="1.5 1.5" />
          ))}
          {/* Mini data table */}
          <rect x="7" y="42" width="45" height="5" rx="1" fill={ink} />
          <path d="M7 51H52M7 56H52M7 61H52M7 66H42" stroke={ink} strokeOpacity="0.35" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="48" cy="51" r="1.4" fill={accent} />
          <circle cx="48" cy="56" r="1.4" fill="#D97706" />
          <circle cx="48" cy="61" r="1.4" fill={teal} />
        </g>
      )}

      {templateId === 'speed' && (
        <g>
          {/* Miniature chainage speed profile chart */}
          <rect x="7" y="16" width="45" height="31" rx="2" fill="#FFF9F7" stroke="#E8C6CB" strokeWidth="0.8" />
          <path d="M11 42H49M11 20V42" stroke="#B98D9C" strokeWidth="0.9" />
          <path d="M12 31L19 27L26 30L33 23L41 26L48 22" stroke="#0284C7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 35L19 33L26 36L33 31L41 34L48 30" stroke={teal} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 38H24M33 36H48" stroke={ink} strokeWidth="1.2" strokeDasharray="2.5 2" />
          {/* Differential bars */}
          <rect x="7" y="53" width="28" height="3.2" rx="1" fill={accent} />
          <rect x="7" y="59" width="38" height="3.2" rx="1" fill={teal} />
          <rect x="7" y="65" width="18" height="3.2" rx="1" fill={champagne} />
        </g>
      )}

      {templateId === 'field_verification' && (
        <g>
          {/* Illustrated inspection clipboard with checkboxes */}
          <rect x="19" y="13" width="21" height="4.5" rx="2" fill={champagne} stroke={ink} strokeWidth="0.9" />
          {[24, 34, 44, 54].map((ry, i) => (
            <g key={ry}>
              <rect x="8" y={ry} width="6.5" height="6.5" rx="1.2" fill={i === 0 ? '#FFE5E5' : '#FFFFFF'} stroke={i === 0 ? accent : '#B98D9C'} strokeWidth="1" />
              {i === 0 && (
                <path d="M9.6 27.3L11 28.8L13.3 25.8" stroke={accent} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
              )}
              <path d={`M18 ${ry + 2.2}H48`} stroke={ink} strokeOpacity="0.55" strokeWidth="1.35" strokeLinecap="round" />
              <path d={`M18 ${ry + 5.2}H38`} stroke={ink} strokeOpacity="0.25" strokeWidth="1.1" strokeLinecap="round" />
            </g>
          ))}
          <path d="M8 67H48" stroke="#D4A373" strokeWidth="1.2" strokeDasharray="2.5 2" />
        </g>
      )}

      {templateId === 'intervention_budget' && (
        <g>
          {/* Miniature engineering plan + stacked Indian-rupee allocation bars */}
          <rect x="7" y="16" width="45" height="16" rx="2" fill="#FFF3EF" stroke="#E3A7AF" strokeWidth="0.8" />
          <rect x="11" y="21" width="17" height="6" rx="1.2" fill={accent} />
          <rect x="30" y="21" width="11" height="6" rx="1.2" fill={champagne} />
          <rect x="43" y="21" width="5" height="6" rx="1.2" fill={teal} />
          {/* Intervention ledger lines */}
          <rect x="7" y="37" width="45" height="4.5" rx="1" fill={ink} />
          {[46, 52, 58, 64].map((ry, i) => (
            <g key={ry}>
              <circle cx="10" cy={ry} r="1.5" fill={i % 2 === 0 ? accent : teal} />
              <path d={`M14 ${ry}H38`} stroke={ink} strokeOpacity="0.45" strokeWidth="1.35" strokeLinecap="round" />
              <path d={`M42 ${ry}H51`} stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
            </g>
          ))}
        </g>
      )}

      {templateId === 'validation_research' && (
        <g>
          {/* Plotted observations & uncertainty interval whiskers */}
          <rect x="7" y="16" width="45" height="30" rx="2" fill="#FFF9F7" stroke="#E8C6CB" strokeWidth="0.8" />
          <path d="M12 42L47 21" stroke="#D4A373" strokeWidth="1.2" strokeDasharray="2 2" />
          {[
            { cx: 16, cy: 36, err: 5 },
            { cx: 25, cy: 32, err: 6 },
            { cx: 34, cy: 27, err: 4.5 },
            { cx: 43, cy: 23, err: 5.5 },
          ].map((pt) => (
            <g key={pt.cx}>
              <line x1={pt.cx} y1={pt.cy - pt.err} x2={pt.cx} y2={pt.cy + pt.err} stroke={ink} strokeWidth="0.9" strokeOpacity="0.65" />
              <line x1={pt.cx - 2} y1={pt.cy - pt.err} x2={pt.cx + 2} y2={pt.cy - pt.err} stroke={ink} strokeWidth="0.9" strokeOpacity="0.65" />
              <line x1={pt.cx - 2} y1={pt.cy + pt.err} x2={pt.cx + 2} y2={pt.cy + pt.err} stroke={ink} strokeWidth="0.9" strokeOpacity="0.65" />
              <circle cx={pt.cx} cy={pt.cy} r="2" fill={accent} />
            </g>
          ))}
          <path d="M7 53H48M7 58H42M7 63H50" stroke={ink} strokeOpacity="0.38" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {templateId === 'specialised' && (
        <g>
          {/* Locked survey dossier with subtle archival seal */}
          <rect x="7" y="16" width="45" height="32" rx="2" fill="#F8F1EE" stroke="#D8C3C7" strokeWidth="0.8" strokeDasharray="2.5 2" />
          <rect x="23" y="29" width="13" height="10" rx="2" fill={champagne} stroke={ink} strokeWidth="1.15" />
          <path d="M26 29V26.2C26 24.3 27.6 22.8 29.5 22.8C31.4 22.8 33 24.3 33 26.2V29" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="29.5" cy="34" r="1.2" fill={ink} />
          <path d="M11 55H48M11 61H38" stroke="#9A687A" strokeOpacity="0.4" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {/* Lifting folded paper corner */}
      <g className="st-paper-corner">
        <path
          d="M46 4L57 15H48.5C47.1 15 46 13.9 46 12.5V4Z"
          fill={active ? champagne : '#FFE5E5'}
          stroke={border}
          strokeWidth="1.15"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/* ============================================================================
 * 3. DATA EXPORTS — THREE HANDCRAFTED MINIATURE FILE FORMAT ILLUSTRATIONS
 * ============================================================================ */

export function FileFormatIllustration({ format, selected = false }) {
  const ink = '#452637';
  const accent = '#B83F59';
  const champagne = '#F5D9A6';
  const teal = '#0D9488';

  return (
    <div className="relative overflow-hidden rounded-xl">
      <svg viewBox="0 0 86 98" fill="none" className="h-[82px] w-[72px] shrink-0" aria-hidden="true">
        {/* Soft shadow */}
        <rect x="10" y="9" width="66" height="82" rx="6" fill="#452637" fillOpacity={selected ? '0.14' : '0.07'} />
        {/* File body */}
        <path
          d="M9 5H57L73 21V85C73 87.8 70.8 90 68 90H9C6.2 90 4 87.8 4 85V10C4 7.2 6.2 5 9 5Z"
          fill="#FFFEFC"
          stroke={selected ? accent : '#DCADB4'}
          strokeWidth={selected ? '1.8' : '1.3'}
        />
        {/* Folded corner */}
        <path
          d="M57 5L73 21H61C58.8 21 57 19.2 57 17V5Z"
          fill={selected ? champagne : '#FFE5E5'}
          stroke={selected ? accent : '#DCADB4'}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />

        {format === 'pdf' && (
          <g>
            {/* Dossier top bar + route map + table lines */}
            <rect x="12" y="13" width="34" height="3.5" rx="1.75" fill={accent} />
            <rect x="12" y="22" width="52" height="24" rx="3" fill="#FFF7F4" stroke="#E5BCC2" strokeWidth="1" />
            <path d="M17 39C25 38 28 28 38 30C47 32 51 26 59 29" stroke={teal} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M33 29.6C39 30.2 44 31 49 28.4" stroke={accent} strokeWidth="2.7" strokeLinecap="round" />
            <circle cx="17" cy="39" r="2.2" fill={ink} />
            <circle cx="59" cy="29" r="2.2" fill={accent} />
            <path d="M12 54H64M12 60H54M12 66H46" stroke={ink} strokeOpacity="0.4" strokeWidth="1.8" strokeLinecap="round" />
            <rect x="12" y="74" width="26" height="9" rx="2.5" fill={accent} />
            <text x="25" y="80.8" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#FFFDF9" fontFamily="monospace">
              PDF
            </text>
          </g>
        )}

        {format === 'csv' && (
          <g>
            {/* Spreadsheet header + structured columns */}
            <rect x="12" y="13" width="32" height="3.5" rx="1.75" fill="#D4A373" />
            <rect x="12" y="23" width="52" height="44" rx="2.5" fill="#FFFDF9" stroke="#E3C49A" strokeWidth="1" />
            <rect x="12" y="23" width="52" height="9" rx="2" fill={champagne} fillOpacity="0.65" />
            <path d="M28 23V67M45 23V67M12 39H64M12 48H64M12 57H64" stroke="#E3A7AF" strokeOpacity="0.7" strokeWidth="0.9" />
            <path d="M16 36H24M32 36H41M49 36H59M16 45H23M32 45H40M49 45H56M16 54H24M32 54H39M49 54H58" stroke={ink} strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" />
            <rect x="12" y="74" width="26" height="9" rx="2.5" fill={ink} />
            <text x="25" y="80.8" textAnchor="middle" fontSize="6.5" fontWeight="700" fill={champagne} fontFamily="monospace">
              CSV
            </text>
          </g>
        )}

        {format === 'geojson' && (
          <g>
            {/* Cartographic graticule + WGS-84 polyline with coordinate nodes */}
            <rect x="12" y="13" width="34" height="3.5" rx="1.75" fill={teal} />
            <rect x="12" y="23" width="52" height="44" rx="3" fill="#F8FBF9" stroke="#B7DDD7" strokeWidth="1" />
            <path d="M25 23V67M38 23V67M51 23V67M12 37H64M12 52H64" stroke="#CBD5E1" strokeWidth="0.7" strokeDasharray="2 2" />
            <path d="M17 57L29 45L42 47L56 31" stroke={teal} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            {[
              [17, 57],
              [29, 45],
              [42, 47],
              [56, 31],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r="2.6" fill="#FFFFFF" stroke={idx === 3 ? accent : ink} strokeWidth="1.5" />
            ))}
            <rect x="12" y="74" width="38" height="9" rx="2.5" fill={teal} />
            <text x="31" y="80.8" textAnchor="middle" fontSize="6" fontWeight="700" fill="#FFFFFF" fontFamily="monospace">
              GEOJSON
            </text>
          </g>
        )}
      </svg>

      {/* Brief champagne reflection sweep when selected */}
      <span
        aria-hidden="true"
        className="st-file-glint pointer-events-none absolute inset-y-0 left-0 w-9 opacity-0"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(245,217,166,0.75) 50%, transparent 100%)',
        }}
      />
    </div>
  );
}

/* ============================================================================
 * 4. SCIENTIFIC VALIDATION — BESPOKE ILLUSTRATIONS FOR EACH OF THE 7 DOMAINS
 * ============================================================================ */

export function ValidationDomainIllustration({ domainId, className = 'h-9 w-9' }) {
  const ink = '#452637';
  const accent = '#B83F59';
  const champagne = '#F5D9A6';
  const teal = '#0D9488';

  return (
    <svg viewBox="0 0 38 38" fill="none" className={`${className} shrink-0`} aria-hidden="true">
      <rect x="2" y="2" width="34" height="34" rx="9" fill="#FFF9F7" stroke="#E3A7AF" strokeWidth="1.2" />

      {domainId === 'operating_speed' && (
        <g>
          {/* Spot-speed dial & radar wave */}
          <path d="M10 25A10 10 0 0 1 28 25" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M13 25A7 7 0 0 1 24 19.5" stroke={champagne} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M19 25L24.5 17.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="19" cy="25" r="2.2" fill={ink} />
          <path d="M12 11.5C15.5 9.2 22.5 9.2 26 11.5" stroke={teal} strokeWidth="1.2" strokeLinecap="round" strokeDasharray="2 2" />
        </g>
      )}

      {(domainId === 'gps_validation' || domainId === 'gps_drive_telemetry') && (
        <g>
          {/* Calibrated GNSS trace + checkpoint pins */}
          <path d="M8 26C13 25 14 16 19 17C24 18 25 12 30 12" stroke={teal} strokeWidth="2" strokeLinecap="round" />
          <circle cx="10" cy="25.5" r="2.3" fill={champagne} stroke={ink} strokeWidth="1.2" />
          <circle cx="19" cy="17" r="2.3" fill={accent} stroke="#FFFFFF" strokeWidth="1" />
          <circle cx="29" cy="12" r="2.3" fill={champagne} stroke={ink} strokeWidth="1.2" />
        </g>
      )}

      {(domainId === 'road_geometry' || domainId === 'road_geometry_audit') && (
        <g>
          {/* Curved highway alignment + radius arc */}
          <path d="M10 28C10 17 18 11 28 11" stroke={ink} strokeWidth="4.5" strokeOpacity="0.16" strokeLinecap="round" />
          <path d="M10 28C10 17 18 11 28 11" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M27 27L16.5 16.5" stroke={ink} strokeWidth="1.2" strokeDasharray="2 2" />
          <circle cx="27" cy="27" r="1.8" fill={champagne} stroke={ink} strokeWidth="1.1" />
        </g>
      )}

      {(domainId === 'signage_validation' || domainId === 'traffic_sign_audit') && (
        <g>
          {/* IRC:67 warning triangle sign on pole */}
          <path d="M19 22V30M15 30H23" stroke={ink} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M19 8.5L28 23H10L19 8.5Z" fill={champagne} fillOpacity="0.6" stroke={accent} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M19 14.5V18.2" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="19" cy="20.6" r="1" fill={ink} />
        </g>
      )}

      {domainId === 'night_visibility' && (
        <g>
          {/* Crescent moon + headlight cone & sightline */}
          <path d="M25.5 10.5A5 5 0 1 1 20 16A4 4 0 0 0 25.5 10.5Z" fill={champagne} stroke={ink} strokeWidth="1.2" />
          <path d="M9 24L25 19V29L9 24Z" fill={champagne} fillOpacity="0.55" />
          <path d="M9 24H26" stroke={accent} strokeWidth="1.4" strokeDasharray="2.5 2" strokeLinecap="round" />
          <circle cx="9.5" cy="24" r="2.2" fill={ink} />
        </g>
      )}

      {domainId === 'historical_crash_risk' && (
        <g>
          {/* Georeferenced road axis + scatter markers */}
          <path d="M9 27H29M9 11V27" stroke={ink} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M11 25L27 13" stroke={champagne} strokeWidth="1.4" strokeDasharray="2 2" />
          <circle cx="14" cy="22" r="2" fill={accent} />
          <circle cx="19" cy="18.5" r="2" fill={ink} />
          <circle cx="24" cy="14.5" r="2.3" fill={accent} />
        </g>
      )}

      {domainId === 'intervention_effectiveness' && (
        <g>
          {/* Before / After comparison bars with arrow */}
          <rect x="9" y="13" width="6" height="15" rx="1.5" fill={accent} fillOpacity="0.82" />
          <rect x="23" y="20" width="6" height="8" rx="1.5" fill={teal} />
          <path d="M17 17H21.5M19.8 15L22 17L19.8 19" stroke={ink} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 28.5H31" stroke={ink} strokeOpacity="0.5" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/* ============================================================================
 * 5. REPORT HISTORY — EMPTY FOLDER ARTWORK & MINIATURE TIMELINE FILE GLYPH
 * ============================================================================ */

export function HistoryEmptyFolderIllustration({ className = 'h-28 w-36' }) {
  return (
    <svg viewBox="0 0 156 120" fill="none" className={className} aria-hidden="true">
      {/* Soft warm shadow */}
      <ellipse cx="78" cy="107" rx="54" ry="7" fill="#452637" fillOpacity="0.08" />
      {/* Back engineering folder leaf */}
      <path
        d="M22 36C22 31.6 25.6 28 30 28H60L68 38H126C130.4 38 134 41.6 134 46V94C134 98.4 130.4 102 126 102H30C25.6 102 22 98.4 22 94V36Z"
        fill="#F5D9A6"
        fillOpacity="0.72"
        stroke="#452637"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Protruding A4 highway document inside folder */}
      <g transform="rotate(-4 78 58)">
        <rect x="40" y="14" width="76" height="72" rx="5" fill="#FFFEFC" stroke="#B83F59" strokeWidth="1.4" />
        {/* Winding highway with champagne centreline */}
        <path
          d="M52 64C64 62 66 36 80 39C94 42 96 27 106 28"
          stroke="#452637"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <path
          d="M52 64C64 62 66 36 80 39C94 42 96 27 106 28"
          stroke="#F5D9A6"
          strokeWidth="1.5"
          strokeDasharray="4 3.5"
          strokeLinecap="round"
        />
        <circle cx="52" cy="64" r="3.2" fill="#0D9488" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle cx="106" cy="28" r="3.2" fill="#B83F59" stroke="#FFFFFF" strokeWidth="1.2" />
      </g>
      {/* Front pastel folder pocket */}
      <path
        d="M18 54C18 50.7 20.7 48 24 48H132C135.3 48 138 50.7 138 54L133 95C132.6 99 129.3 102 125.2 102H30.8C26.7 102 23.4 99 23 95L18 54Z"
        fill="#FFD5D5"
        fillOpacity="0.94"
        stroke="#452637"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Folder label plaque */}
      <rect x="54" y="69" width="48" height="16" rx="4" fill="#FFFDF9" stroke="#E3A7AF" strokeWidth="1.2" />
      <path d="M63 75.5H93M68 80H88" stroke="#B83F59" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.7" />
    </svg>
  );
}

export function MiniatureFileGlyph({ format = 'PDF', className = 'h-9 w-8' }) {
  const upper = String(format || 'PDF').toUpperCase();
  const accent = upper === 'GEOJSON' ? '#0D9488' : upper === 'CSV' ? '#452637' : '#B83F59';
  const badgeText = upper === 'GEOJSON' ? 'GEO' : upper;

  return (
    <svg viewBox="0 0 34 40" fill="none" className={`${className} shrink-0`} aria-hidden="true">
      <path
        d="M5 3H22L29 10V35C29 36.7 27.7 38 26 38H5C3.3 38 2 36.7 2 35V6C2 4.3 3.3 3 5 3Z"
        fill="#FFFEFC"
        stroke="#DCA8B0"
        strokeWidth="1.3"
      />
      <path d="M22 3L29 10H24C22.9 10 22 9.1 22 8V3Z" fill="#F5D9A6" stroke="#DCA8B0" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M7 15H23M7 19.5H19" stroke="#452637" strokeOpacity="0.45" strokeWidth="1.3" strokeLinecap="round" />
      <rect x="5.5" y="25" width="20" height="8.5" rx="2" fill={accent} />
      <text
        x="15.5"
        y="31.2"
        textAnchor="middle"
        fontSize="5.8"
        fontWeight="700"
        fill={upper === 'CSV' ? '#F5D9A6' : '#FFFDF9'}
        fontFamily="monospace"
      >
        {badgeText}
      </text>
    </svg>
  );
}

/* ============================================================================
 * 6. HANDCRAFTED STUDIO TOOLBAR & STATUS GLYPHS
 * ============================================================================ */

export function FitPageGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <rect x="4" y="2.5" width="10" height="13" rx="1.6" stroke="currentColor" strokeWidth="1.35" />
      <path d="M6.8 6.2H11.2M6.8 9H11.2M6.8 11.8H9.5" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeOpacity="0.65" />
    </svg>
  );
}

export function FitWidthGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <path d="M2.5 4V14M15.5 4V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M5.5 9H12.5M7.4 7L5.2 9L7.4 11M10.6 7L12.8 9L10.6 11" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ThumbnailsRailGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <rect x="2.5" y="2.5" width="4.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="2.5" y="10" width="4.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <rect x="9.5" y="2.5" width="6" height="13" rx="1.4" stroke="currentColor" strokeWidth="1.3" strokeOpacity="0.7" />
    </svg>
  );
}

export function DownloadTrayGlyph({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
      <g className="st-icon-download-arrow">
        <path d="M9 2.8V11.2M6 8.6L9 11.6L12 8.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path d="M3.2 12.6V14.2C3.2 14.9 3.8 15.5 4.5 15.5H13.5C14.2 15.5 14.8 14.9 14.8 14.2V12.6" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
    </svg>
  );
}

export function EvidenceStatusGlyph({ status = 'verify', className = 'h-4 w-4' }) {
  if (status === 'ready') {
    return (
      <svg viewBox="0 0 18 18" fill="none" className={`${className} shrink-0`} aria-hidden="true">
        <circle cx="9" cy="9" r="7" fill="#0D9488" fillOpacity="0.14" stroke="#0D9488" strokeWidth="1.35" />
        <path d="M6 9.2L8.1 11.3L12.2 6.8" stroke="#0D9488" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (status === 'sparse') {
    return (
      <svg viewBox="0 0 18 18" fill="none" className={`${className} shrink-0`} aria-hidden="true">
        <circle cx="9" cy="9" r="7" fill="#64748B" fillOpacity="0.14" stroke="#64748B" strokeWidth="1.35" strokeDasharray="3 2" />
        <path d="M6.5 9H11.5" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 18 18" fill="none" className={`${className} shrink-0`} aria-hidden="true">
      <path d="M9 2.5L15.8 14.2H2.2L9 2.5Z" fill="#F5D9A6" fillOpacity="0.7" stroke="#B45309" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9 7V10.2" stroke="#9A5209" strokeWidth="1.45" strokeLinecap="round" />
      <circle cx="9" cy="12.2" r="0.85" fill="#9A5209" />
    </svg>
  );
}
