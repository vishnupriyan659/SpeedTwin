import { roundTo } from '../../utils/stats.js';

/**
 * Safe-Speed Benchmark Engine (Section 15)
 * Implements configurable India country-pack Safe System screening rules
 * with separation-gated scenario branching when pedestrian separation is unconfirmed.
 */
export function evaluateSafeSpeedBenchmark(segment, countryPack) {
  const rules = countryPack?.benchmarkRules || [];
  const contexts = segment.contexts || [segment.primaryContext];
  const inf = segment.infrastructure || {};
  const cf = segment.contextualFeatures || {};
  const sepStatus = inf.pedestrianSeparation || 'UNKNOWN';

  const matchedRules = [];
  for (const rule of rules) {
    const triggered = (rule.triggers || []).some((t) => contexts.includes(t));
    if (!triggered) continue;
    if (rule.requiresUndivided && inf.medianAvailable === 'YES') continue;
    matchedRules.push(rule);
  }

  // Fallback baseline rule if none matched
  if (matchedRules.length === 0) {
    const fallbackId = inf.medianAvailable === 'YES' ? 'RULE_DIVIDED_HIGHWAY' : 'RULE_UNDIVIDED_HEAD_ON';
    const fb = rules.find((r) => r.ruleId === fallbackId) || rules[rules.length - 1];
    if (fb) matchedRules.push(fb);
  }

  let candidateUnseparated = Infinity;
  let candidateSeparated = Infinity;
  let rangeLow = Infinity;
  let rangeHigh = Infinity;
  let anySeparationGated = false;

  const applicableRules = [];
  const guidelineReferences = new Set();

  for (const r of matchedRules) {
    applicableRules.push(`${r.ruleId}: ${r.name}`);
    if (r.guidelineReference) guidelineReferences.add(r.guidelineReference);
    if (r.separationGated) anySeparationGated = true;

    if (r.benchmarkUnseparatedKmh < candidateUnseparated) {
      candidateUnseparated = r.benchmarkUnseparatedKmh;
    }
    if (r.benchmarkSeparatedKmh < candidateSeparated) {
      candidateSeparated = r.benchmarkSeparatedKmh;
    }

    const activeRange =
      sepStatus === 'CONFIRMED_PRESENT' && r.separationGated
        ? r.benchmarkRangeSeparated
        : r.benchmarkRangeUnseparated;

    if (activeRange && activeRange.length === 2) {
      rangeLow = Math.min(rangeLow, activeRange[0]);
      rangeHigh = Math.min(rangeHigh, activeRange[1]);
    }
  }

  // Geometry-based horizontal curve screening override: V = sqrt(127 * R * (e + f)), e + f = 0.18
  if (contexts.includes('sharp_curve') && cf.estimatedCurveRadiusM && cf.estimatedCurveRadiusM > 15) {
    const geomSpeed = Math.max(25, Math.round(Math.sqrt(127 * cf.estimatedCurveRadiusM * 0.18) / 5) * 5);
    if (geomSpeed < candidateUnseparated) {
      candidateUnseparated = geomSpeed;
      candidateSeparated = Math.min(candidateSeparated, geomSpeed);
      rangeLow = Math.min(rangeLow, Math.max(20, geomSpeed - 5));
      rangeHigh = Math.min(rangeHigh, geomSpeed + 5);
    }
  }

  let candidateBenchmarkKmh = candidateUnseparated;
  if (sepStatus === 'CONFIRMED_PRESENT') {
    candidateBenchmarkKmh = candidateSeparated;
  }

  const missingAttributes = [];
  if (anySeparationGated && sepStatus === 'UNKNOWN') {
    missingAttributes.push('pedestrianSeparation');
  }
  if (inf.medianAvailable === 'UNKNOWN') {
    missingAttributes.push('medianAvailable');
  }
  if (inf.postedSpeedKmh == null) {
    missingAttributes.push('postedSpeedKmh');
  }
  if (contexts.includes('sharp_curve')) {
    missingAttributes.push('fieldSuperelevationAndCurveRadius');
  }

  const alternativeScenarios = anySeparationGated
    ? {
        ifPedestrianUnseparatedKmh: roundTo(candidateUnseparated, 0),
        ifPedestrianSeparatedKmh: roundTo(candidateSeparated, 0),
        activeAssumption:
          sepStatus === 'UNKNOWN'
            ? 'Conservative unseparated screening benchmark applied pending field confirmation of pedestrian separation.'
            : `Confirmed separation status: ${sepStatus}`
      }
    : {
        ifMedianPresentKmh: 80,
        ifMedianAbsentKmh: roundTo(candidateUnseparated, 0)
      };

  return {
    candidateBenchmarkKmh: Number.isFinite(candidateBenchmarkKmh) ? candidateBenchmarkKmh : 60,
    benchmarkRangeKmh: [
      Number.isFinite(rangeLow) ? rangeLow : 50,
      Number.isFinite(rangeHigh) ? Math.max(rangeLow, rangeHigh) : 70
    ],
    alternativeScenarios,
    applicableRules,
    guidelineReferences: Array.from(guidelineReferences),
    missingAttributes,
    engineeringReviewRequired: true,
    separationStatus: sepStatus
  };
}
