import React from 'react';

const CATEGORY_COPY = {
  SPEED_MANAGEMENT: {
    beforeLabel: 'Unbuffered village approach',
    afterLabel: 'Gateway, rumble bars & radar feedback',
    note: 'Visual narrowing and transverse markings cue gradual deceleration before frontages.',
  },
  ROAD_DESIGN: {
    beforeLabel: 'Unseparated edge & crossing exposure',
    afterLabel: 'Paved shoulders & raised zebra crossing',
    note: 'Physical separation protects pedestrians and two-wheelers along active frontages.',
  },
  LOW_COST_ENFORCEMENT: {
    beforeLabel: 'Unmonitored high-differential stretch',
    afterLabel: 'Virtual audit zone & safe pull-off bay',
    note: 'Targeted compliance bays anchor periodic speed checks once statutory limits are verified.',
  },
  SIGNAGE: {
    beforeLabel: 'Missing regulatory & bend warning cues',
    afterLabel: 'IRC regulatory plates & curve chevrons',
    note: 'Clear regulatory and advance hazard boards establish legible driver expectations.',
  },
  NIGHT_VISIBILITY: {
    beforeLabel: 'Low-contrast dusk edge & curve',
    afterLabel: 'Solar lighting, edge lines & cat-eye studs',
    note: 'Retroreflective delineation and frontage lighting clarify road alignment after dusk.',
  },
};

function renderBeforeScene(categoryId) {
  if (categoryId === 'NIGHT_VISIBILITY') {
    return (
      <g>
        {/* Dusk sky & dark verge */}
        <rect x="0" y="0" width="160" height="86" rx="8" fill="#322030" />
        <circle cx="136" cy="18" r="5" fill="#F5D9A6" fillOpacity="0.45" />
        {/* Faint unlit curved asphalt */}
        <path d="M 18 86 Q 55 46, 114 34 L 146 34 Q 98 52, 84 86 Z" fill="#463544" />
        <path
          d="M 52 86 Q 78 52, 129 35"
          stroke="#A3AAB8"
          strokeWidth="1.2"
          strokeDasharray="4 5"
          strokeOpacity="0.35"
          fill="none"
        />
        {/* Dim vehicle headlamp */}
        <rect x="52" y="64" width="12" height="17" rx="3" fill="#B83F59" stroke="#F5D9A6" strokeWidth="0.7" />
        <polygon points="55,64 61,64 74,47 46,47" fill="#F5D9A6" fillOpacity="0.14" />
        {/* Warning indicator */}
        <circle cx="116" cy="24" r="6" fill="#FF4D61" fillOpacity="0.22" stroke="#FF4D61" strokeWidth="1" />
        <text x="116" y="27" textAnchor="middle" fill="#FF4D61" fontSize="8" fontWeight="700">
          ?
        </text>
      </g>
    );
  }

  return (
    <g>
      {/* Pastel blush landscape */}
      <rect x="0" y="0" width="160" height="86" rx="8" fill="#FBE9E7" />
      {/* Soft trees / village frontage */}
      <circle cx="20" cy="22" r="9" fill="#E8C6C8" />
      <circle cx="140" cy="24" r="8" fill="#E8C6C8" />
      <rect x="118" y="42" width="26" height="18" rx="3" fill="#F3D6D4" stroke="#D59BA3" strokeWidth="1" />
      <polygon points="115,43 131,32 147,43" fill="#E3A7AF" />

      {/* Unmarked asphalt carriageway */}
      <path d="M 46 86 L 56 8 L 104 8 L 114 86 Z" fill="#4A3846" />
      <line x1="80" y1="12" x2="80" y2="82" stroke="#D5C6CD" strokeWidth="1.2" strokeDasharray="5 5" strokeOpacity="0.55" />

      {categoryId === 'ROAD_DESIGN' && (
        <>
          {/* Exposed edge drop-off & pedestrians close to carriageway */}
          <line x1="104" y1="10" x2="114" y2="86" stroke="#FF4D61" strokeWidth="1.5" strokeDasharray="3 3" />
          <circle cx="110" cy="52" r="3.2" fill="#FF4D61" />
          <circle cx="114" cy="60" r="2.8" fill="#FFB547" />
        </>
      )}

      {categoryId === 'SIGNAGE' && (
        <>
          {/* Empty rusted / missing sign post */}
          <line x1="34" y1="36" x2="34" y2="56" stroke="#9A687A" strokeWidth="1.6" />
          <circle cx="34" cy="30" r="6.5" fill="none" stroke="#FF4D61" strokeWidth="1.2" strokeDasharray="2.5 2" />
          <text x="34" y="33" textAnchor="middle" fill="#D12E47" fontSize="8" fontWeight="700">
            ?
          </text>
        </>
      )}

      {categoryId === 'LOW_COST_ENFORCEMENT' && (
        <>
          {/* Fast unmonitored velocity streaks */}
          <path d="M 67 66 L 67 24" stroke="#FF4D61" strokeWidth="1.8" strokeDasharray="4 3" />
          <polygon points="67,19 63.5,26 70.5,26" fill="#FF4D61" />
          <path d="M 93 24 L 93 66" stroke="#FFB547" strokeWidth="1.6" strokeDasharray="4 3" />
          <polygon points="93,71 89.5,64 96.5,64" fill="#FFB547" />
        </>
      )}

      {(categoryId === 'SPEED_MANAGEMENT' || !CATEGORY_COPY[categoryId]) && (
        <>
          {/* High speed approach arrow */}
          <path d="M 69 72 L 69 24" stroke="#FF4D61" strokeWidth="2" />
          <polygon points="69,18 64.5,26 73.5,26" fill="#FF4D61" />
        </>
      )}

      {/* Vehicle */}
      <rect x="63" y="54" width="12" height="19" rx="3.5" fill="#B83F59" stroke="#FFF9F7" strokeWidth="1" />
      <rect x="65.5" y="58" width="7" height="4.5" rx="1" fill="#F5D9A6" />
    </g>
  );
}

function renderAfterScene(categoryId) {
  if (categoryId === 'NIGHT_VISIBILITY') {
    return (
      <g>
        {/* Twilight sky with illuminated corridor */}
        <rect x="0" y="0" width="160" height="86" rx="8" fill="#322030" />
        {/* Curved asphalt with high-contrast thermoplastic lines */}
        <path d="M 18 86 Q 55 46, 114 34 L 146 34 Q 98 52, 84 86 Z" fill="#4B3849" />
        <path d="M 19 86 Q 56 46, 114 34" stroke="#FFF9F7" strokeWidth="1.6" fill="none" />
        <path d="M 83 86 Q 98 52, 145 34" stroke="#FFF9F7" strokeWidth="1.6" fill="none" />
        <path
          d="M 52 86 Q 78 52, 129 35"
          stroke="#F5D9A6"
          strokeWidth="1.5"
          strokeDasharray="5 4"
          fill="none"
        />
        {/* Solar street lamp cones */}
        <ellipse cx="48" cy="52" rx="22" ry="11" fill="#F5D9A6" fillOpacity="0.22" />
        <ellipse cx="106" cy="39" rx="20" ry="9" fill="#F5D9A6" fillOpacity="0.24" />
        <line x1="25" y1="30" x2="25" y2="54" stroke="#E3A7AF" strokeWidth="1.8" />
        <circle cx="28" cy="30" r="3" fill="#F5D9A6" />
        <line x1="92" y1="18" x2="92" y2="38" stroke="#E3A7AF" strokeWidth="1.8" />
        <circle cx="95" cy="18" r="3" fill="#F5D9A6" />
        {/* Retroreflective cat-eye studs */}
        {[
          [32, 74],
          [46, 61],
          [64, 49],
          [86, 40],
          [110, 35],
        ].map(([cx, cy], idx) => (
          <circle key={idx} cx={cx} cy={cy} r="1.8" fill="#35E5AA" />
        ))}
        {/* Vehicle */}
        <rect x="52" y="64" width="12" height="17" rx="3" fill="#B83F59" stroke="#FFF9F7" strokeWidth="0.9" />
      </g>
    );
  }

  return (
    <g>
      {/* Warm blush landscape */}
      <rect x="0" y="0" width="160" height="86" rx="8" fill="#FFF2EE" />
      {/* Frontage school / village building */}
      <circle cx="19" cy="21" r="9" fill="#DDF3E8" />
      <circle cx="141" cy="22" r="8" fill="#DDF3E8" />
      <rect x="122" y="42" width="24" height="18" rx="3" fill="#FFF9F7" stroke="#D59BA3" strokeWidth="1" />
      <polygon points="119,43 134,32 149,43" fill="#B83F59" />

      {/* Paved shoulders (especially prominent in ROAD_DESIGN) */}
      <path
        d={
          categoryId === 'ROAD_DESIGN'
            ? 'M 36 86 L 48 8 L 112 8 L 124 86 Z'
            : 'M 43 86 L 54 8 L 106 8 L 117 86 Z'
        }
        fill="#E9D7D2"
      />
      {/* Main carriageway */}
      <path d="M 48 86 L 57 8 L 103 8 L 112 86 Z" fill="#4A3846" />
      {/* Crisp white edge lines */}
      <line x1="49" y1="86" x2="58" y2="8" stroke="#FFF9F7" strokeWidth="1.3" />
      <line x1="111" y1="86" x2="102" y2="8" stroke="#FFF9F7" strokeWidth="1.3" />
      <line x1="80" y1="10" x2="80" y2="84" stroke="#F5D9A6" strokeWidth="1.2" strokeDasharray="5 4" />

      {categoryId === 'ROAD_DESIGN' && (
        <>
          {/* Raised zebra pedestrian crossing with central refuge */}
          <rect x="52" y="34" width="56" height="14" rx="2" fill="#634B5D" />
          {[56, 63, 70, 84, 91, 98].map((x) => (
            <rect key={x} x={x} y="36" width="4" height="10" rx="0.8" fill="#FFF9F7" />
          ))}
          <rect x="77.5" y="35" width="5" height="12" rx="2" fill="#35E5AA" />
          {/* Segregated pedestrian walkway */}
          <path d="M 114 86 L 106 8 L 112 8 L 122 86 Z" fill="#F5D9A6" fillOpacity="0.65" />
          <circle cx="116" cy="48" r="2.8" fill="#0E7A56" />
          <circle cx="117" cy="56" r="2.5" fill="#0E7A56" />
        </>
      )}

      {categoryId === 'SIGNAGE' && (
        <>
          {/* IRC Regulatory circle sign + advance warning triangle */}
          <line x1="32" y1="38" x2="32" y2="62" stroke="#452637" strokeWidth="1.8" />
          <circle cx="32" cy="30" r="8" fill="#FFF9F7" stroke="#D12E47" strokeWidth="2.4" />
          <line x1="28.5" y1="30" x2="35.5" y2="30" stroke="#452637" strokeWidth="2" strokeLinecap="round" />
          {/* Advance chevron markers */}
          <rect x="118" y="18" width="12" height="7" rx="1.5" fill="#F5D9A6" stroke="#452637" strokeWidth="0.9" />
          <path d="M 121 19.5 L 124 21.5 L 121 23.5 M 125 19.5 L 128 21.5 L 125 23.5" stroke="#452637" strokeWidth="1.1" fill="none" />
        </>
      )}

      {categoryId === 'LOW_COST_ENFORCEMENT' && (
        <>
          {/* Virtual SpeedGuard audit zone + safe pull-off bay */}
          <rect x="51" y="26" width="58" height="22" rx="3" fill="#35E5AA" fillOpacity="0.22" stroke="#35E5AA" strokeWidth="1.2" strokeDasharray="3 2" />
          <path d="M 107 48 L 120 46 L 122 68 L 110 70 Z" fill="#634B5D" stroke="#35E5AA" strokeWidth="1" />
          <circle cx="33" cy="36" r="6.5" fill="#FFF9F7" stroke="#B83F59" strokeWidth="1.5" />
          <circle cx="33" cy="36" r="2.4" fill="#B83F59" />
        </>
      )}

      {(categoryId === 'SPEED_MANAGEMENT' || !CATEGORY_COPY[categoryId]) && (
        <>
          {/* Gateway portal pillars */}
          <rect x="34" y="25" width="14" height="7" rx="2" fill="#B83F59" />
          <rect x="112" y="25" width="14" height="7" rx="2" fill="#B83F59" />
          {/* Transverse rumble bars */}
          {[40, 46, 52].map((y) => (
            <line key={y} x1="54" y1={y} x2="106" y2={y} stroke="#F5D9A6" strokeWidth="2" strokeDasharray="8 4" />
          ))}
          {/* Solar speed feedback board */}
          <line x1="28" y1="48" x2="28" y2="66" stroke="#452637" strokeWidth="1.6" />
          <rect x="20" y="38" width="16" height="11" rx="2" fill="#452637" stroke="#F5D9A6" strokeWidth="1.2" />
          <circle cx="25" cy="43.5" r="1.5" fill="#35E5AA" />
          <circle cx="31" cy="43.5" r="1.5" fill="#35E5AA" />
        </>
      )}

      {/* Calmed vehicle */}
      <rect x="63" y="57" width="12" height="18" rx="3.5" fill="#0E7A56" stroke="#FFF9F7" strokeWidth="1" />
      <rect x="65.5" y="61" width="7" height="4" rx="1" fill="#F5D9A6" />
    </g>
  );
}

export default function InterventionBeforeAfterSvg({ categoryId, title }) {
  const meta = CATEGORY_COPY[categoryId] || CATEGORY_COPY.SPEED_MANAGEMENT;

  return (
    <div className="rounded-[14px] border border-[#E3A7AF]/75 bg-[#FFF9F7] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6E4458]">
          Physical Road Treatment Preview
        </span>
        <span className="text-[9.5px] font-medium text-[#9A687A]">Illustrative concept</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <svg
            viewBox="0 0 160 86"
            className="w-full h-auto rounded-lg border border-[#E3A7AF]/60"
            role="img"
            aria-label={`Before treatment: ${meta.beforeLabel}`}
          >
            {renderBeforeScene(categoryId)}
          </svg>
          <div className="px-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#9A687A]">
              Before
            </div>
            <div className="text-[10.5px] leading-tight font-medium text-[#6E4458]">
              {meta.beforeLabel}
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <svg
            viewBox="0 0 160 86"
            className="w-full h-auto rounded-lg border border-[#35E5AA]/55"
            role="img"
            aria-label={`After ${title || 'treatment'}: ${meta.afterLabel}`}
          >
            {renderAfterScene(categoryId)}
          </svg>
          <div className="px-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#0E7A56]">
              After
            </div>
            <div className="text-[10.5px] leading-tight font-medium text-[#452637]">
              {meta.afterLabel}
            </div>
          </div>
        </div>
      </div>

      <p className="text-[10.5px] leading-relaxed text-[#6E4458] border-t border-[#E3A7AF]/45 pt-1.5">
        {meta.note}
      </p>
    </div>
  );
}
