import React, { useCallback, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { DECISION_META } from '../../adapters/previewDataAdapter.js';
import { CONCEPT_BY_ID } from '../../adapters/strategyAdapter.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';

function detectContextTraits(segment) {
  const ctx = String(segment?.roadContext || '').toLowerCase();
  const lms = (segment?.nearbyLandmarks || []).map((l) => String(l.type || l.label || '').toLowerCase());
  const hasSchool = ctx.includes('school') || lms.some((t) => t.includes('school'));
  const hasVillage =
    ctx.includes('village') ||
    ctx.includes('settlement') ||
    ctx.includes('market') ||
    ctx.includes('ribbon') ||
    ctx.includes('town');
  const hasJunction = ctx.includes('junction') || lms.some((t) => t.includes('junction'));
  const hasCrossing = lms.some((t) => t.includes('crossing'));
  const hasCurve = Number(segment?.curvatureDeg || 0) >= 14 || ctx.includes('curve') || ctx.includes('bend');
  return { hasSchool, hasVillage, hasJunction, hasCrossing, hasCurve };
}

/**
 * Reusable miniature rural highway cross-section + perspective scene.
 * Pure SVG + CSS animation (zero extra WebGL contexts).
 * Clearly labelled as a schematic engineering preview (not surveyed geometry).
 */
function RoadSceneLayer({
  segment,
  traits,
  activeIds = [],
  previewId = null,
  scenarioMods = null,
  isProposedLayer = false,
  reducedMotion = false,
  onClickDraft = null,
}) {
  const has = (id) => activeIds.includes(id) || previewId === id;
  const isNew = (id) => previewId === id && !activeIds.includes(id);

  // Determine visual road features either from drafted concepts (Planner) or Scenario Simulator overrides
  const showShoulder =
    scenarioMods
      ? scenarioMods.pavedShoulder === 'YES'
      : has('concept-shoulder-improvements');
  const showPedWalkway =
    scenarioMods
      ? scenarioMods.pedestrianSeparation === 'CONFIRMED_PRESENT'
      : has('concept-ped-separation');
  const showMedian =
    scenarioMods
      ? scenarioMods.medianAvailable === 'YES'
      : has('concept-median-provision');
  const showCrossing =
    scenarioMods
      ? scenarioMods.crossingFacility === 'MARKED' || scenarioMods.crossingFacility === 'CONTROLLED'
      : has('concept-crossing-facilities') || (!isProposedLayer && traits.hasCrossing);
  const showControlledCrossing =
    scenarioMods ? scenarioMods.crossingFacility === 'CONTROLLED' : has('concept-crossing-facilities');

  const showSpeedSign =
    has('concept-speed-zones') ||
    has('concept-speed-transitions') ||
    has('concept-speed-limit-review') ||
    has('concept-missing-sign-verification') ||
    (scenarioMods && scenarioMods.postedSpeedKmh !== null);
  const showRadarDisplay = has('concept-speed-feedback');
  const showGateway = has('concept-gateway-treatments');
  const showRumbleStrips = has('concept-traffic-calming');
  const showJunctionIsland = has('concept-junction-improvements');
  const showCheckpoint =
    has('concept-virtual-checkpoints') ||
    has('concept-targeted-monitoring') ||
    has('concept-enforcement-planning') ||
    has('concept-compliance-assessment');
  const showSchoolSign = has('concept-school-warning-signs');
  const showChevrons = has('concept-curve-warnings');
  const showDirectionalSign = has('concept-directional-signage');
  const showLighting =
    has('concept-lighting-assessments') ||
    has('concept-visibility-verification') ||
    has('concept-night-inspection-priorities');
  const showReflectors = has('concept-reflective-delineators');
  const showFreshMarkings = has('concept-road-markings') || isProposedLayer;

  const displayedPostedLimit =
    scenarioMods && scenarioMods.postedSpeedKmh !== null
      ? scenarioMods.postedSpeedKmh
      : segment?.recordedPostedLimitKmh ?? (showSpeedSign ? 50 : null);

  const displayedOpSpeed =
    scenarioMods && scenarioMods.hypotheticalOperatingSpeedKmh !== null
      ? scenarioMods.hypotheticalOperatingSpeedKmh
      : segment?.operatingSpeedKmh;

  const isNightAccent = showLighting || showReflectors;

  return (
    <g>
      {/* Sky & Rural Horizon */}
      <rect
        x="0"
        y="0"
        width="820"
        height="310"
        fill={isNightAccent ? 'url(#stRoadSkyDusk)' : 'url(#stRoadSkyDay)'}
      />

      {/* Soft rural fields & distant hills */}
      <path
        d="M0 108 Q160 88 330 104 T650 96 T820 106 V310 H0 Z"
        fill={isNightAccent ? '#E7D5D9' : '#F4E5DF'}
      />
      <path
        d="M0 124 Q220 112 410 122 T820 118 V310 H0 Z"
        fill={isNightAccent ? '#E0CCD1' : '#EFE0D9'}
      />

      {/* Rural trees & context silhouettes */}
      <g opacity="0.82">
        <circle cx="72" cy="112" r="14" fill="#D5B5BE" />
        <rect x="70" y="122" width="4" height="10" fill="#8C6574" />
        <circle cx="110" cy="118" r="10" fill="#DEC1C8" />
        <circle cx="732" cy="110" r="15" fill="#D5B5BE" />
        <rect x="730" y="122" width="4" height="11" fill="#8C6574" />
        <circle cx="696" cy="118" r="10" fill="#DEC1C8" />
      </g>

      {/* Village frontage or School building cues based on real segment context */}
      {(traits.hasVillage || traits.hasSchool) && (
        <g>
          {/* Left rural frontage / school compound */}
          <rect x="46" y="138" width="84" height="46" rx="3" fill="#FFFDFB" stroke="#B98A95" strokeWidth="1.4" />
          <polygon points="40,140 88,116 136,140" fill="#E3A7AF" stroke="#8F5E6F" strokeWidth="1.3" />
          <rect x="64" y="156" width="16" height="28" rx="1.5" fill="#F5D9A6" stroke="#8F5E6F" strokeWidth="1.1" />
          <rect x="92" y="154" width="22" height="15" rx="1.5" fill="#FFE5E5" stroke="#8F5E6F" strokeWidth="1.1" />
          {traits.hasSchool && (
            <g>
              <rect x="52" y="126" width="72" height="12" rx="2" fill="#452637" />
              <text x="88" y="135" textAnchor="middle" fill="#F5D9A6" fontSize="7.5" fontWeight="700" fontFamily="monospace">
                SCHOOL ZONE
              </text>
            </g>
          )}
        </g>
      )}

      {traits.hasVillage && (
        <g>
          {/* Right rural shop / bus shelter */}
          <rect x="684" y="146" width="82" height="38" rx="3" fill="#FFFDFB" stroke="#B98A95" strokeWidth="1.4" />
          <path d="M678 148 L725 130 L772 148 Z" fill="#E9C2C7" stroke="#8F5E6F" strokeWidth="1.2" />
          <rect x="700" y="160" width="20" height="24" fill="#FCE7EA" stroke="#8F5E6F" strokeWidth="1" />
          <rect x="730" y="160" width="22" height="14" fill="#F5D9A6" opacity="0.7" stroke="#8F5E6F" strokeWidth="1" />
        </g>
      )}

      {/* Paved Shoulders (left & right verges) */}
      <polygon
        points="318,122 140,310 218,310 344,122"
        fill={showShoulder ? '#F5D9A6' : '#E5CFD1'}
        stroke={showShoulder ? '#B83F59' : 'none'}
        strokeWidth={showShoulder ? '1.2' : '0'}
        opacity={showShoulder ? 0.92 : 0.72}
      />
      <polygon
        points="502,122 680,310 602,310 476,122"
        fill={showShoulder ? '#F5D9A6' : '#E5CFD1'}
        stroke={showShoulder ? '#B83F59' : 'none'}
        strokeWidth={showShoulder ? '1.2' : '0'}
        opacity={showShoulder ? 0.92 : 0.72}
      />

      {/* Segregated Pedestrian Footpath (left side) */}
      {showPedWalkway && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.34 }}
        >
          <polygon
            points="296,122 84,310 140,310 318,122"
            fill="#FFE5E5"
            stroke="#B83F59"
            strokeWidth="1.6"
          />
          {/* Protective kerb guardrail posts */}
          {[0, 1, 2, 3].map((i) => {
            const x = 148 + i * 44;
            const y = 294 - i * 44;
            return (
              <line
                key={i}
                x1={x}
                y1={y}
                x2={x}
                y2={y - 12}
                stroke="#452637"
                strokeWidth="2"
                strokeLinecap="round"
              />
            );
          })}
          {/* Miniature pedestrian silhouette */}
          <circle cx="145" cy="252" r="4" fill="#452637" />
          <path d="M145 256 V268 M140 261 H150 M145 268 L141 276 M145 268 L149 276" stroke="#452637" strokeWidth="2" strokeLinecap="round" />
        </motion.g>
      )}

      {/* Side-road Junction apron when context includes junction or junction treatment */}
      {(traits.hasJunction || showJunctionIsland) && (
        <g>
          <polygon points="564,204 820,214 820,256 618,248" fill="#5D4050" opacity="0.88" />
          <line x1="600" y1="227" x2="788" y2="234" stroke="#FFFDFB" strokeWidth="2" strokeDasharray="8 7" opacity="0.7" />
          {showJunctionIsland && (
            <motion.polygon
              initial={reducedMotion ? false : { scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.32 }}
              points="586,214 646,225 604,244"
              fill="#F5D9A6"
              stroke="#B83F59"
              strokeWidth="2"
            />
          )}
        </g>
      )}

      {/* Main Highway Carriageway */}
      <polygon
        points={traits.hasCurve ? '364,122 212,310 608,310 478,122' : '344,122 218,310 602,310 476,122'}
        fill="#4A3240"
      />
      {/* Subtle asphalt crown sheen */}
      <polygon
        points="376,122 302,310 518,310 444,122"
        fill="#573B4B"
        opacity="0.55"
      />

      {/* Edge lines — crisp animated thermoplastic when markings improved */}
      <motion.line
        x1="348"
        y1="122"
        x2="228"
        y2="310"
        stroke={showFreshMarkings ? '#FFFDFB' : '#D9C3C9'}
        strokeWidth={showFreshMarkings ? '3' : '1.8'}
        initial={reducedMotion || !isNew('concept-road-markings') ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
      />
      <motion.line
        x1="472"
        y1="122"
        x2="592"
        y2="310"
        stroke={showFreshMarkings ? '#FFFDFB' : '#D9C3C9'}
        strokeWidth={showFreshMarkings ? '3' : '1.8'}
        initial={reducedMotion || !isNew('concept-road-markings') ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
      />

      {/* Centreline OR Physical Median Provision */}
      {showMedian ? (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, scaleY: 0.7 }}
          animate={{ opacity: 1, scaleY: 1 }}
          transition={{ duration: 0.35 }}
        >
          <polygon points="404,122 396,310 424,310 416,122" fill="#B83F59" stroke="#F5D9A6" strokeWidth="1.4" />
          <line x1="410" y1="130" x2="410" y2="304" stroke="#F5D9A6" strokeWidth="2" strokeDasharray="8 6" />
        </motion.g>
      ) : (
        <line
          x1="410"
          y1="126"
          x2="410"
          y2="306"
          stroke={showFreshMarkings ? '#F5D9A6' : '#C9B3BA'}
          strokeWidth={showFreshMarkings ? '3.2' : '2.2'}
          strokeDasharray="12 10"
          strokeLinecap="round"
        />
      )}

      {/* Traffic Calming / Transverse Rumble Strips */}
      {showRumbleStrips && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          {[250, 262, 274].map((y, idx) => {
            const spread = 148 + idx * 11;
            return (
              <line
                key={y}
                x1={410 - spread}
                y1={y}
                x2={410 + spread}
                y2={y}
                stroke={idx === 1 ? '#F5D9A6' : '#FFFDFB'}
                strokeWidth="4.2"
                strokeLinecap="round"
                opacity="0.92"
              />
            );
          })}
        </motion.g>
      )}

      {/* Raised / Marked Pedestrian Crossing */}
      {showCrossing && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, scaleX: 0.5 }}
          animate={{ opacity: 1, scaleX: 1 }}
          style={{ transformOrigin: '410px 214px' }}
          transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Subtle raised table edge when controlled/proposed */}
          {showControlledCrossing && (
            <polygon points="282,201 538,201 552,229 268,229" fill="#B83F59" opacity="0.28" />
          )}
          {[-95, -62, -29, 4, 37, 70].map((dx, i) => (
            <polygon
              key={dx}
              points={`${410 + dx},204 ${428 + dx},204 ${433 + dx},226 ${406 + dx},226`}
              fill={i % 2 === 0 ? '#FFFDFB' : '#F5D9A6'}
              opacity="0.96"
            />
          ))}
        </motion.g>
      )}

      {/* Gateway Portal Treatment */}
      {showGateway && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36 }}
        >
          <rect x="252" y="138" width="16" height="62" rx="2.5" fill="#FFFDFB" stroke="#B83F59" strokeWidth="2" />
          <rect x="252" y="148" width="16" height="10" fill="#B83F59" />
          <rect x="252" y="170" width="16" height="10" fill="#F5D9A6" />
          <rect x="552" y="138" width="16" height="62" rx="2.5" fill="#FFFDFB" stroke="#B83F59" strokeWidth="2" />
          <rect x="552" y="148" width="16" height="10" fill="#B83F59" />
          <rect x="552" y="170" width="16" height="10" fill="#F5D9A6" />
        </motion.g>
      )}

      {/* Virtual Enforcement Checkpoint / SpeedGuard Zone */}
      {showCheckpoint && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
        >
          <polygon
            points="318,164 502,164 524,196 296,196"
            fill="#B83F59"
            opacity="0.16"
            stroke="#B83F59"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
          {/* Overhead mast & sensor */}
          <path d="M566 200 V112 H458" stroke="#452637" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <rect x="444" y="106" width="28" height="12" rx="2.5" fill="#452637" stroke="#F5D9A6" strokeWidth="1.2" />
          <circle cx="454" cy="112" r="2.2" fill="#F5D9A6" />
          <circle cx="464" cy="112" r="1.8" fill="#B83F59" />
        </motion.g>
      )}

      {/* Street Lighting Lamps & Warm Illumination Cones */}
      {showLighting && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.42 }}
        >
          {[
            { x: 244, y: 242, dir: 1, scale: 1 },
            { x: 304, y: 170, dir: 1, scale: 0.72 },
            { x: 576, y: 242, dir: -1, scale: 1 },
          ].map((lamp, idx) => (
            <g key={idx}>
              <path
                d={`M${lamp.x} ${lamp.y} V${lamp.y - 78 * lamp.scale} Q${lamp.x} ${lamp.y - 88 * lamp.scale} ${lamp.x + 28 * lamp.dir * lamp.scale} ${lamp.y - 88 * lamp.scale}`}
                stroke="#452637"
                strokeWidth={2.6 * lamp.scale}
                fill="none"
                strokeLinecap="round"
              />
              <polygon
                points={`${lamp.x + 26 * lamp.dir * lamp.scale},${lamp.y - 85 * lamp.scale} ${lamp.x + (26 * lamp.dir - 28) * lamp.scale},${lamp.y + 8} ${lamp.x + (26 * lamp.dir + 42) * lamp.scale},${lamp.y + 8}`}
                fill="url(#stLampCone)"
              />
              <ellipse
                cx={lamp.x + 26 * lamp.dir * lamp.scale}
                cy={lamp.y - 87 * lamp.scale}
                rx={6 * lamp.scale}
                ry={2.8 * lamp.scale}
                fill="#F5D9A6"
                stroke="#452637"
                strokeWidth="1"
              />
            </g>
          ))}
        </motion.g>
      )}

      {/* Reflective Delineators / Cat-Eye Studs illuminating sequentially */}
      {showReflectors && (
        <g>
          {[0, 1, 2, 3, 4].map((i) => {
            const t = i / 4;
            const y = 136 + t * 148;
            const leftX = 338 - t * 110;
            const rightX = 482 + t * 110;
            return (
              <motion.g
                key={i}
                initial={reducedMotion ? false : { opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.24, delay: reducedMotion ? 0 : i * 0.06 }}
              >
                <circle cx={leftX} cy={y} r="3.4" fill="#F5D9A6" stroke="#452637" strokeWidth="1" />
                <circle cx={rightX} cy={y} r="3.4" fill="#B83F59" stroke="#FFFDFB" strokeWidth="1" />
              </motion.g>
            );
          })}
        </g>
      )}

      {/* Curve Chevrons */}
      {showChevrons && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32 }}
        >
          {[0, 1, 2].map((i) => {
            const x = 516 + i * 34;
            const y = 148 + i * 16;
            return (
              <g key={i}>
                <line x1={x + 11} y1={y + 15} x2={x + 11} y2={y + 30} stroke="#452637" strokeWidth="2" />
                <rect x={x} y={y} width="22" height="16" rx="2" fill="#F5D9A6" stroke="#452637" strokeWidth="1.4" />
                <path d={`M${x + 6} ${y + 3.5} L${x + 11} ${y + 8} L${x + 6} ${y + 12.5} M${x + 12.5} ${y + 3.5} L${x + 17.5} ${y + 8} L${x + 12.5} ${y + 12.5}`} stroke="#452637" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            );
          })}
        </motion.g>
      )}

      {/* Speed Limit Signboard (Rising onto Post) */}
      {showSpeedSign && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
          className={onClickDraft ? 'cursor-pointer' : ''}
          data-interactive={onClickDraft ? 'true' : undefined}
          onClick={() => onClickDraft?.('concept-speed-zones')}
        >
          <line x1="612" y1="196" x2="612" y2="262" stroke="#452637" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="612" cy="182" r="20" fill="#FFFDFB" stroke="#B83F59" strokeWidth="4.2" />
          <text
            x="612"
            y="187"
            textAnchor="middle"
            fill="#452637"
            fontSize="13.5"
            fontWeight="800"
            fontFamily="monospace"
          >
            {displayedPostedLimit ?? '?'}
          </text>
        </motion.g>
      )}

      {/* Solar Radar Speed Feedback Display */}
      {showRadarDisplay && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        >
          <line x1="204" y1="210" x2="204" y2="274" stroke="#452637" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M188 158 L220 152" stroke="#B83F59" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="180" y="164" width="48" height="44" rx="4" fill="#452637" stroke="#F5D9A6" strokeWidth="1.5" />
          <text x="204" y="177" textAnchor="middle" fill="#FFE5E5" fontSize="6.5" fontWeight="700" fontFamily="monospace">
            YOUR SPEED
          </text>
          <text x="204" y="198" textAnchor="middle" fill="#F5D9A6" fontSize="16" fontWeight="800" fontFamily="monospace">
            {displayedOpSpeed ?? '--'}
          </text>
        </motion.g>
      )}

      {/* School Warning Assembly */}
      {showSchoolSign && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26 }}
        >
          <line x1="162" y1="226" x2="162" y2="282" stroke="#452637" strokeWidth="2.8" strokeLinecap="round" />
          <polygon points="162,190 183,226 141,226" fill="#F5D9A6" stroke="#B83F59" strokeWidth="3.2" strokeLinejoin="round" />
          <circle cx="162" cy="206" r="2.8" fill="#452637" />
          <path d="M157 219 L162 210 L167 219" stroke="#452637" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </motion.g>
      )}

      {/* Directional Advance Signboard */}
      {showDirectionalSign && (
        <motion.g
          initial={reducedMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34 }}
        >
          <line x1="664" y1="184" x2="664" y2="246" stroke="#452637" strokeWidth="2.6" />
          <rect x="630" y="152" width="68" height="32" rx="3" fill="#452637" stroke="#FFFDFB" strokeWidth="1.5" />
          <path d="M642 164 H682 M676 159 L683 164 L676 169" stroke="#F5D9A6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="642" y1="175" x2="668" y2="175" stroke="#FFE5E5" strokeWidth="1.6" strokeLinecap="round" />
        </motion.g>
      )}

      {/* Signature Miniature Car travelling cleanly along carriageway */}
      <g transform={isProposedLayer ? 'translate(352, 232)' : 'translate(332, 236)'}>
        {/* Soft ground shadow */}
        <ellipse cx="26" cy="24" rx="22" ry="6" fill="#2A1622" opacity="0.28" />
        {/* Pastel strawberry miniature car silhouette */}
        <path
          d="M6 19 L11 8 C12.4 5.5 14.8 4.2 18 4.2 H34 C37.2 4.2 39.6 5.5 41 8 L46 19 C47.5 19.5 48.5 21 48.5 22.8 V24.5 H3.5 V22.8 C3.5 21 4.5 19.5 6 19 Z"
          fill={isProposedLayer ? '#B83F59' : '#6E4458'}
          stroke="#452637"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <path d="M13.5 10.5 L16 6.8 H36 L38.5 10.5 Z" fill="#F5D9A6" opacity="0.88" />
        {/* Tail / reflector lamps */}
        <rect x="6.5" y="16" width="6" height="3" rx="1" fill="#F5D9A6" />
        <rect x="39.5" y="16" width="6" height="3" rx="1" fill="#F5D9A6" />
        {/* Wheels */}
        <rect x="8" y="23" width="8" height="4.5" rx="1.5" fill="#2A1622" />
        <rect x="36" y="23" width="8" height="4.5" rx="1.5" fill="#2A1622" />
      </g>
    </g>
  );
}

export default function StrategyRoadScene({
  mode = 'planner', // 'planner' | 'simulator'
  segment,
  corridorCode = '',
  draftedConcepts = [],
  previewConceptId = null,
  baselineScenario = null,
  proposedScenario = null,
  selectedTreatmentIds = [],
  onSelectPlacedConcept = null,
}) {
  const reducedMotion = useReducedMotionPref();
  const [dividerPct, setDividerPct] = useState(50);
  const svgWrapRef = useRef(null);
  const draggingRef = useRef(false);

  const traits = detectContextTraits(segment);
  const decMeta = DECISION_META[segment?.decision] || DECISION_META.CANNOT_ASSESS;

  const updateDividerFromClientX = useCallback((clientX) => {
    const rect = svgWrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setDividerPct(Math.max(6, Math.min(94, Math.round(pct))));
  }, []);

  const handlePointerDown = (e) => {
    if (mode !== 'simulator') return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateDividerFromClientX(e.clientX);
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    updateDividerFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const draftedIds = draftedConcepts.map((d) => d.conceptId);
  const previewConcept = previewConceptId ? CONCEPT_BY_ID[previewConceptId] : null;
  const clipX = (dividerPct / 100) * 820;

  return (
    <div className="relative overflow-hidden rounded-[22px] border border-[#E3A7AF] bg-[#FFFDFB] shadow-[0_14px_34px_rgba(69,38,55,0.06)]">
      {/* Subtle Top Engineering Caption Strip (Zero pill clusters) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E3A7AF]/65 bg-[#FFF9F6] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="font-sign text-xs font-bold tracking-[0.06em] text-[#452637]">
            {corridorCode} · SEG {segment?.segmentNumber ?? '—'}
          </span>
          <span className="text-[#E3A7AF]" aria-hidden="true">/</span>
          <span className="truncate font-medium text-[#6E4458]">
            {segment?.roadContext || 'Rural highway segment'}
          </span>
          {segment && (
            <>
              <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
              <span className="font-mono text-[11px] tabular-nums text-[#6E4458]">
                {segment.startKm.toFixed(2)}–{segment.endKm.toFixed(2)} km
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          <span className="font-semibold" style={{ color: decMeta.color }}>
            {decMeta.label}
          </span>
          <span className="text-[#E3A7AF]" aria-hidden="true">·</span>
          <span className="text-[#9A687A]">
            Schematic preview — not surveyed geometry
          </span>
        </div>
      </div>

      {/* Main Interactive Miniature Road Engineering Canvas */}
      <div
        ref={svgWrapRef}
        onPointerDown={mode === 'simulator' ? handlePointerDown : undefined}
        onPointerMove={mode === 'simulator' ? handlePointerMove : undefined}
        onPointerUp={mode === 'simulator' ? handlePointerUp : undefined}
        onPointerCancel={mode === 'simulator' ? handlePointerUp : undefined}
        data-interactive={mode === 'simulator' ? 'true' : undefined}
        className={`relative w-full select-none ${mode === 'simulator' ? 'cursor-ew-resize touch-none' : ''}`}
      >
        <svg
          viewBox="0 0 820 310"
          className="block h-[240px] w-full sm:h-[285px] lg:h-[310px]"
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label={
            mode === 'simulator'
              ? `Before and after schematic road preview for Segment ${segment?.segmentNumber}`
              : `Interactive schematic road studio for Segment ${segment?.segmentNumber}`
          }
        >
          <defs>
            <linearGradient id="stRoadSkyDay" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFF7F4" />
              <stop offset="55%" stopColor="#FCEAE8" />
              <stop offset="100%" stopColor="#F5DCD9" />
            </linearGradient>
            <linearGradient id="stRoadSkyDusk" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#EAD2DA" />
              <stop offset="60%" stopColor="#F1DCE1" />
              <stop offset="100%" stopColor="#E4CBD3" />
            </linearGradient>
            <linearGradient id="stLampCone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F5D9A6" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#F5D9A6" stopOpacity="0.02" />
            </linearGradient>
            <clipPath id="stSimBeforeClip">
              <rect x="0" y="0" width={clipX} height="310" />
            </clipPath>
            <clipPath id="stSimAfterClip">
              <rect x={clipX} y="0" width={820 - clipX} height="310" />
            </clipPath>
          </defs>

          {mode === 'simulator' ? (
            <>
              {/* Left Layer: Existing Baseline Conditions */}
              <g clipPath="url(#stSimBeforeClip)">
                <RoadSceneLayer
                  segment={segment}
                  traits={traits}
                  activeIds={[]}
                  scenarioMods={baselineScenario}
                  isProposedLayer={false}
                  reducedMotion={reducedMotion}
                />
              </g>

              {/* Right Layer: Proposed Hypothetical Scenario */}
              <g clipPath="url(#stSimAfterClip)">
                <RoadSceneLayer
                  segment={segment}
                  traits={traits}
                  activeIds={selectedTreatmentIds}
                  scenarioMods={proposedScenario}
                  isProposedLayer={true}
                  reducedMotion={reducedMotion}
                />
              </g>

              {/* Draggable Champagne & Berry Mechanical Split Line */}
              <line x1={clipX} y1="0" x2={clipX} y2="310" stroke="#452637" strokeWidth="2.5" />
              <line x1={clipX} y1="0" x2={clipX} y2="310" stroke="#F5D9A6" strokeWidth="1" strokeDasharray="5 4" />
              <g transform={`translate(${clipX}, 155)`}>
                <circle r="16" fill="#452637" stroke="#F5D9A6" strokeWidth="2.2" />
                <path d="M-6 0 L-2.5 -3.5 M-6 0 L-2.5 3.5 M6 0 L2.5 -3.5 M6 0 L2.5 3.5" stroke="#FFFDFB" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </>
          ) : (
            <RoadSceneLayer
              segment={segment}
              traits={traits}
              activeIds={draftedIds}
              previewId={previewConceptId}
              isProposedLayer={draftedIds.length > 0 || Boolean(previewConceptId)}
              reducedMotion={reducedMotion}
              onClickDraft={onSelectPlacedConcept}
            />
          )}
        </svg>

        {/* Left / Right Comparison Labels & Accessible Keyboard Controls for Simulator */}
        {mode === 'simulator' && (
          <>
            <div className="pointer-events-none absolute left-3.5 top-3 rounded-lg border border-[#E3A7AF] bg-[#FFFDFB]/94 px-2.5 py-1 text-[11px] font-semibold text-[#452637] shadow-xs">
              Existing Condition ·{' '}
              <span className="font-mono tabular-nums text-[#6E4458]">
                {baselineScenario?.hypotheticalOperatingSpeedKmh ?? '—'} km/h
              </span>
            </div>
            <div className="pointer-events-none absolute right-3.5 top-3 rounded-lg border border-[#452637] bg-[#452637]/92 px-2.5 py-1 text-[11px] font-semibold text-[#FFFDFB] shadow-xs">
              Proposed Scenario ·{' '}
              <span className="font-mono tabular-nums text-[#F5D9A6]">
                {proposedScenario?.hypotheticalOperatingSpeedKmh ?? '—'} km/h
              </span>
            </div>

            {/* Accessible Split Position Controls (Touch + Keyboard friendly) */}
            <div
              className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[#E3A7AF] bg-[#FFFDFB]/95 p-1 shadow-[0_8px_20px_rgba(69,38,55,0.14)]"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {[
                { label: 'Before', val: 88 },
                { label: '50 / 50 Split', val: 50 },
                { label: 'Proposed', val: 12 },
              ].map((preset) => {
                const active = Math.abs(dividerPct - preset.val) <= 8;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setDividerPct(preset.val)}
                    className={`st-focus-ring rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#B83F59] text-[#FFFDFB]'
                        : 'text-[#6E4458] hover:bg-[#FFE5E5] hover:text-[#452637]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <input
                type="range"
                min={6}
                max={94}
                value={dividerPct}
                onChange={(e) => setDividerPct(Number(e.target.value))}
                aria-label="Slide before and after road comparison divider"
                className="sr-only"
              />
            </div>
          </>
        )}

        {/* Active Preview Overlay Note in Planner Mode */}
        {mode === 'planner' && previewConcept && (
          <div className="pointer-events-none absolute bottom-3 left-3.5 z-10 max-w-md rounded-xl border border-[#452637]/80 bg-[#452637]/92 px-3 py-1.5 text-[11px] text-[#FFFDFB] shadow-md">
            <span className="text-[#F5D9A6] font-semibold">Live schematic placement:</span>{' '}
            {previewConcept.title}
          </div>
        )}
      </div>
    </div>
  );
}
