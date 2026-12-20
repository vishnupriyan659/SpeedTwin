/**
 * Semantic risk-colour highlight helper for SpeedTwin geospatial maps.
 * Produces a subtly brighter, slightly more vibrant shade of a segment's own
 * risk colour for hover and selected states—preserving exact colour semantics
 * without white borders, dark casings, glow halos, or endpoint dots.
 */

const PRESET_HIGHLIGHT_MAP = {
  '#32D296': '#56E5B0',
  '#35E5AA': '#5DF5C3',
  '#35DFC0': '#5DF5D6',
  '#FFB547': '#FFC970',
  '#FF5267': '#FF7586',
  '#FF4D61': '#FF6E7E',
  '#FF4757': '#FF6B78',
  '#98A2B3': '#B5BDCB',
  '#A3AAB8': '#BCC4D0',
  '#8EA4AE': '#AEC2CC',
  '#4BA8FF': '#72BDFF',
  '#38BDF8': '#67D1FC',
  '#22C55E': '#4ADE80',
};

export function getHighlightedRiskColor(hex) {
  if (!hex || typeof hex !== 'string') return '#56E5B0';
  const upper = hex.trim().toUpperCase();
  if (PRESET_HIGHLIGHT_MAP[upper]) return PRESET_HIGHLIGHT_MAP[upper];

  const m = /^#([0-9A-F]{6})$/.exec(upper);
  if (!m) return hex;
  const intVal = parseInt(m[1], 16);
  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;

  const mix = 0.2;
  const nr = Math.min(255, Math.round(r + (255 - r) * mix));
  const ng = Math.min(255, Math.round(g + (255 - g) * mix));
  const nb = Math.min(255, Math.round(b + (255 - b) * mix));

  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb
    .toString(16)
    .padStart(2, '0')}`.toUpperCase();
}
