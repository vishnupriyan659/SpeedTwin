/**
 * Road-Aware Landmark Label Placement & Collision Engine
 *
 * Keeps every landmark icon strictly anchored at its true geographical coordinate while
 * placing compact, readable text labels beside or above the icon — strictly clear of the
 * projected coloured highway corridor, viewport edges, other labels, and neighbouring icons.
 *
 * When crowded or when no road-free slot exists at the current zoom, lower-priority labels
 * remain hidden (icon stays visible) and reveal cleanly on zoom-in or icon hover.
 */

const SLOT_CONFIGS = [
  { name: 'top', bonus: 6 },
  { name: 'right', bonus: 5.5 },
  { name: 'left', bonus: 5.5 },
  { name: 'top-right', bonus: 3.5 },
  { name: 'top-left', bonus: 3.5 },
  { name: 'bottom', bonus: 1.5 },
  { name: 'bottom-right', bonus: 0.5 },
  { name: 'bottom-left', bonus: 0.5 },
];

/**
 * Compact, scannable text for map labels without obscuring the corridor.
 */
export function formatCompactLandmarkLabel(rawText, kind = 'poi') {
  let clean = String(rawText || '')
    .replace(/,\s*Tamil Nadu\b/gi, '')
    .replace(/,\s*India\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return 'Landmark';
  const maxLen = kind === 'selected' ? 28 : kind === 'endpoint' ? 24 : 22;
  if (clean.length > maxLen) {
    clean = `${clean.slice(0, maxLen - 1).trimEnd()}…`;
  }
  return clean;
}

/**
 * Project the corridor's geographical polyline segments into compact screen-space segments
 * for fast road-clearance and collision checks.
 */
export function buildProjectedRoadSegments(bundle, projectFn, w, h) {
  if (!bundle || typeof projectFn !== 'function') return [];

  const pad = 120;
  const segments = [];

  const pushPolyline = (coords) => {
    if (!Array.isArray(coords) || coords.length < 2) return;
    let prev = null;
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (!Array.isArray(c) || c.length < 2) continue;
      const pt = projectFn(c);
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;

      if (prev) {
        const dx = pt.x - prev.x;
        const dy = pt.y - prev.y;
        const isLast = i === coords.length - 1;
        // Decimate sub-3px micro-steps for fast collision checking
        if (!isLast && dx * dx + dy * dy < 9) continue;

        const minX = Math.min(prev.x, pt.x);
        const maxX = Math.max(prev.x, pt.x);
        const minY = Math.min(prev.y, pt.y);
        const maxY = Math.max(prev.y, pt.y);

        if (maxX >= -pad && minX <= w + pad && maxY >= -pad && minY <= h + pad) {
          segments.push({
            x1: prev.x,
            y1: prev.y,
            x2: pt.x,
            y2: pt.y,
            minX,
            maxX,
            minY,
            maxY,
          });
        }
      }
      prev = pt;
    }
  };

  if (Array.isArray(bundle.segments) && bundle.segments.length > 0) {
    for (let i = 0; i < bundle.segments.length; i++) {
      pushPolyline(bundle.segments[i]?.coordinates);
    }
  } else if (Array.isArray(bundle.corridor?.routeCoordinates)) {
    pushPolyline(bundle.corridor.routeCoordinates);
  }

  return segments;
}

/**
 * Exact Liang-Barsky line-segment vs. expanded-rectangle intersection test.
 */
function segmentIntersectsRect(seg, rect, margin) {
  const minX = rect.left - margin;
  const maxX = rect.right + margin;
  const minY = rect.top - margin;
  const maxY = rect.bottom + margin;

  // Fast AABB reject
  if (seg.maxX < minX || seg.minX > maxX || seg.maxY < minY || seg.minY > maxY) {
    return false;
  }

  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;

  let t0 = 0;
  let t1 = 1;

  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    clip(-dx, seg.x1 - minX) &&
    clip(dx, maxX - seg.x1) &&
    clip(-dy, seg.y1 - minY) &&
    clip(dy, maxY - seg.y1)
  ) {
    return t0 <= t1;
  }
  return false;
}

function pointToSegmentDistSq(px, py, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) {
    const ex = px - seg.x1;
    const ey = py - seg.y1;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq));
  const projX = seg.x1 + t * dx;
  const projY = seg.y1 + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

function pointToRectDistSq(px, py, rect) {
  const dx = px < rect.left ? rect.left - px : px > rect.right ? px - rect.right : 0;
  const dy = py < rect.top ? rect.top - py : py > rect.bottom ? py - rect.bottom : 0;
  return dx * dx + dy * dy;
}

/**
 * Exact Euclidean squared distance between a line segment and an axis-aligned rectangle.
 */
function segmentToRectDistSq(seg, rect) {
  if (segmentIntersectsRect(seg, rect, 0)) return 0;

  let minSq = Math.min(
    pointToRectDistSq(seg.x1, seg.y1, rect),
    pointToRectDistSq(seg.x2, seg.y2, rect)
  );
  const c1 = pointToSegmentDistSq(rect.left, rect.top, seg);
  const c2 = pointToSegmentDistSq(rect.right, rect.top, seg);
  const c3 = pointToSegmentDistSq(rect.left, rect.bottom, seg);
  const c4 = pointToSegmentDistSq(rect.right, rect.bottom, seg);
  if (c1 < minSq) minSq = c1;
  if (c2 < minSq) minSq = c2;
  if (c3 < minSq) minSq = c3;
  if (c4 < minSq) minSq = c4;
  return minSq;
}

function rectClearanceToRoadPx(rect, roadSegments, rejectThresholdPx = 0) {
  if (!roadSegments.length) return 120;
  const thresholdSq = rejectThresholdPx * rejectThresholdPx;
  let minSq = Infinity;

  for (let i = 0; i < roadSegments.length; i++) {
    const seg = roadSegments[i];
    // Fast AABB prune against current best distance
    if (minSq < Infinity) {
      const bound = Math.sqrt(minSq);
      if (
        seg.maxX < rect.left - bound ||
        seg.minX > rect.right + bound ||
        seg.maxY < rect.top - bound ||
        seg.minY > rect.bottom + bound
      ) {
        continue;
      }
    }
    const dSq = segmentToRectDistSq(seg, rect);
    if (dSq < minSq) {
      minSq = dSq;
      if (thresholdSq > 0 && minSq < thresholdSq) {
        return Math.sqrt(minSq);
      }
    }
  }
  return Math.min(120, Math.sqrt(minSq));
}

function rectsOverlap(a, b, pad = 0) {
  return !(
    a.right + pad < b.left ||
    a.left - pad > b.right ||
    a.bottom + pad < b.top ||
    a.top - pad > b.bottom
  );
}

/**
 * Compute exact screen-space rectangle for a candidate placement slot anchored around (x, y).
 * Mirrors `getLandmarkLabelPositionStyle` pixel-for-pixel.
 */
function buildCandidateRect(slotName, x, y, labelW, labelH, iconR) {
  const gap = 8;
  const offset = iconR + gap;
  const diagY = iconR + 6;
  const diagX = 10;

  switch (slotName) {
    case 'top':
      return {
        left: x - labelW * 0.5,
        right: x + labelW * 0.5,
        top: y - offset - labelH,
        bottom: y - offset,
      };
    case 'bottom':
      return {
        left: x - labelW * 0.5,
        right: x + labelW * 0.5,
        top: y + offset,
        bottom: y + offset + labelH,
      };
    case 'right':
      return {
        left: x + offset,
        right: x + offset + labelW,
        top: y - labelH * 0.5,
        bottom: y + labelH * 0.5,
      };
    case 'left':
      return {
        left: x - offset - labelW,
        right: x - offset,
        top: y - labelH * 0.5,
        bottom: y + labelH * 0.5,
      };
    case 'top-right':
      return {
        left: x + diagX,
        right: x + diagX + labelW,
        top: y - diagY - labelH,
        bottom: y - diagY,
      };
    case 'top-left':
      return {
        left: x - diagX - labelW,
        right: x - diagX,
        top: y - diagY - labelH,
        bottom: y - diagY,
      };
    case 'bottom-right':
      return {
        left: x + diagX,
        right: x + diagX + labelW,
        top: y + diagY,
        bottom: y + diagY + labelH,
      };
    case 'bottom-left':
      return {
        left: x - diagX - labelW,
        right: x - diagX,
        top: y + diagY,
        bottom: y + diagY + labelH,
      };
    default:
      return {
        left: x - labelW * 0.5,
        right: x + labelW * 0.5,
        top: y - offset - labelH,
        bottom: y - offset,
      };
  }
}

/**
 * Returns exact CSS positioning for a label child inside a centered icon anchor at (item.x, item.y).
 * Guarantees the icon itself never shifts off its true geographical coordinate when labels toggle.
 */
export function getLandmarkLabelPositionStyle(placement, kind = 'poi') {
  const iconR = kind === 'endpoint' ? 13 : 12;
  const offset = iconR + 8;
  const diagY = iconR + 6;
  const diagX = 10;

  switch (placement) {
    case 'top':
      return {
        left: '50%',
        bottom: `calc(50% + ${offset}px)`,
        transform: 'translateX(-50%)',
      };
    case 'bottom':
      return {
        left: '50%',
        top: `calc(50% + ${offset}px)`,
        transform: 'translateX(-50%)',
      };
    case 'right':
      return {
        left: `calc(50% + ${offset}px)`,
        top: '50%',
        transform: 'translateY(-50%)',
      };
    case 'left':
      return {
        right: `calc(50% + ${offset}px)`,
        top: '50%',
        transform: 'translateY(-50%)',
      };
    case 'top-right':
      return {
        left: `calc(50% + ${diagX}px)`,
        bottom: `calc(50% + ${diagY}px)`,
      };
    case 'top-left':
      return {
        right: `calc(50% + ${diagX}px)`,
        bottom: `calc(50% + ${diagY}px)`,
      };
    case 'bottom-right':
      return {
        left: `calc(50% + ${diagX}px)`,
        top: `calc(50% + ${diagY}px)`,
      };
    case 'bottom-left':
      return {
        right: `calc(50% + ${diagX}px)`,
        top: `calc(50% + ${diagY}px)`,
      };
    default:
      return {
        left: '50%',
        bottom: `calc(50% + ${offset}px)`,
        transform: 'translateX(-50%)',
      };
  }
}

/**
 * Determine if a candidate landmark is eligible to display a persistent text label at the
 * current zoom & label mode (before road/collision filtering).
 */
function isEligibleForPersistentLabel(item, mode, zoom) {
  if (mode === 'hidden') return false;
  if (item.kind === 'selected') return true;
  if (item.kind === 'endpoint') {
    return mode === 'detailed' || (mode === 'minimal' && zoom >= 12.2);
  }
  if (mode === 'detailed') return true;
  if (mode === 'selected') return Boolean(item.isNearby);

  // Minimal / default overview mode: prioritize high-value safety landmarks first,
  // progressively revealing lower-priority labels as the user zooms in.
  if (item.isNearby) return true;
  const t = String(item.poiType || '').toLowerCase();
  if (t === 'hospital' || t === 'school' || t === 'college') {
    return zoom >= 13.0;
  }
  if (t === 'junction' || t === 'roundabout') {
    return zoom >= 13.8;
  }
  return zoom >= 14.6;
}

/**
 * Resolve all landmark icons and road-free label placements for a viewport frame.
 */
export function resolveRoadAwareScreenOverlays({
  candidates,
  roadSegments,
  viewportW,
  viewportH,
  zoom,
  mode,
  labelFontSize = 11,
}) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];

  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);

  // Exact Euclidean clearance from road centerline (road half-width ~4-7px + 7-9px breathing space)
  const roadClearancePx = Math.max(12, Math.min(17, Math.round(12 + Math.max(0, zoom - 12) * 1.1)));
  const compactFontPx = Math.max(10, Math.min(12, Math.round(labelFontSize || 11)));
  const charW = compactFontPx * 0.58;
  const labelH = compactFontPx + 9;
  const labelPad = 6;
  const iconPad = 4;

  // PASS 1: Anchor all in-viewport landmark icons at their exact geographical coordinates.
  // Keep almost every distinct landmark icon visible (only deduplicating icons stacked <12px apart).
  const keptItems = [];
  const iconBoxes = [];

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    if (
      item.x < 16 ||
      item.x > viewportW - 16 ||
      item.y < 20 ||
      item.y > viewportH - 32
    ) {
      continue;
    }

    if (item.kind === 'selected') {
      keptItems.push({
        ...item,
        compactText: formatCompactLandmarkLabel(item.text, 'selected'),
        iconBox: null,
      });
      continue;
    }

    const iconHalf = item.kind === 'endpoint' ? 9 : 6;
    const iconBox = {
      left: item.x - iconHalf,
      right: item.x + iconHalf,
      top: item.y - iconHalf,
      bottom: item.y + iconHalf,
      ownerId: item.id,
    };

    const overlapsExistingIcon = iconBoxes.some((b) => rectsOverlap(iconBox, b, 0));
    if (overlapsExistingIcon) {
      continue;
    }

    iconBoxes.push(iconBox);
    keptItems.push({
      ...item,
      compactText: formatCompactLandmarkLabel(item.text, item.kind),
      iconBox,
    });
  }

  // PASS 2: Assign road-free, collision-free label placements in strict priority order.
  // Even when a label is hidden due to crowding or zoom, compute its best road-free
  // `labelPlacement` so hovering the icon reveals compact text cleanly away from the highway.
  const acceptedLabelBoxes = [];
  const resolved = [];

  for (let i = 0; i < keptItems.length; i++) {
    const item = keptItems[i];
    const displayText = item.compactText;
    const maxW = item.kind === 'selected' ? 196 : 148;
    const labelW = Math.min(maxW, Math.max(46, Math.ceil(displayText.length * charW + 16)));
    const iconR = item.kind === 'selected' ? 14 : item.kind === 'endpoint' ? 13 : 12;

    if (item.kind === 'selected') {
      const box = {
        left: item.x - labelW * 0.5,
        right: item.x + labelW * 0.5,
        top: item.y - (item.stemHeight || 24) - labelH,
        bottom: item.y - (item.stemHeight || 24),
      };
      const inBounds =
        box.left >= 8 && box.right <= viewportW - 8 && box.top >= 8 && box.bottom <= viewportH - 28;
      if (inBounds) {
        acceptedLabelBoxes.push(box);
        resolved.push({
          ...item,
          displayText,
          showText: true,
          labelPlacement: 'top',
          flipLeft: false,
        });
      }
      continue;
    }

    const allowPersistent = isEligibleForPersistentLabel(item, mode, zoom);

    let bestPersistentSlot = null;
    let bestPersistentScore = -Infinity;

    let bestHoverSlot = null;
    let bestHoverScore = -Infinity;

    for (let s = 0; s < SLOT_CONFIGS.length; s++) {
      const slot = SLOT_CONFIGS[s];
      const rect = buildCandidateRect(slot.name, item.x, item.y, labelW, labelH, iconR);

      const inBounds =
        rect.left >= 8 &&
        rect.right <= viewportW - 8 &&
        rect.top >= 10 &&
        rect.bottom <= viewportH - 30;
      if (!inBounds) continue;

      const clearancePx = rectClearanceToRoadPx(rect, roadSegments);
      const hitsRoad = clearancePx < roadClearancePx;

      // Track the cleanest road-free slot for hover reveal (never obscure the highway!)
      const hoverScore = (hitsRoad ? -1000 : 0) + clearancePx + slot.bonus;
      if (hoverScore > bestHoverScore) {
        bestHoverScore = hoverScore;
        bestHoverSlot = { name: slot.name, rect };
      }

      if (!allowPersistent || hitsRoad) continue;

      // Must not overlap any already-placed label OR any other landmark's icon
      const hitsLabel = acceptedLabelBoxes.some((b) => rectsOverlap(rect, b, labelPad));
      if (hitsLabel) continue;

      const hitsOtherIcon = iconBoxes.some(
        (b) => b.ownerId !== item.id && rectsOverlap(rect, b, iconPad)
      );
      if (hitsOtherIcon) continue;

      // Prefer placements clearly separated from the highway, favouring above/beside
      const persistentScore = Math.min(48, clearancePx) + slot.bonus;
      if (persistentScore > bestPersistentScore) {
        bestPersistentScore = persistentScore;
        bestPersistentSlot = { name: slot.name, rect };
      }
    }

    if (bestPersistentSlot) {
      acceptedLabelBoxes.push(bestPersistentSlot.rect);
      resolved.push({
        ...item,
        displayText,
        showText: true,
        labelPlacement: bestPersistentSlot.name,
        flipLeft: bestPersistentSlot.name.includes('left'),
      });
    } else {
      const fallbackPlacement = bestHoverSlot?.name || 'top';
      resolved.push({
        ...item,
        displayText,
        showText: false,
        labelPlacement: fallbackPlacement,
        flipLeft: fallbackPlacement.includes('left'),
      });
    }
  }

  return resolved;
}
