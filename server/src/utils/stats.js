/**
 * Statistical & numeric utilities for SpeedTwin v7
 * Combines deterministic PRNG (seedrandom), jStat distributions, and mathjs helpers.
 */
import seedrandom from 'seedrandom';
import jStatPkg from 'jstat';

const jStat = jStatPkg.jStat || jStatPkg;

export function createSeededRng(seed = 42) {
  const rng = seedrandom(String(seed));
  return {
    uniform(min = 0, max = 1) {
      return min + (max - min) * rng();
    },
    normal(mean = 0, std = 1) {
      // Box-Muller transform using deterministic uniform draws
      const u1 = Math.max(1e-12, rng());
      const u2 = rng();
      const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
      return mean + z0 * std;
    },
    truncatedNormal(mean, std, min, max) {
      for (let i = 0; i < 8; i++) {
        const sample = this.normal(mean, std);
        if (sample >= min && sample <= max) return sample;
      }
      return clamp(this.normal(mean, std), min, max);
    },
    bernoulli(p) {
      return rng() < clamp(p, 0, 1);
    }
  };
}

export function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function roundTo(val, decimals = 2) {
  if (val === null || val === undefined || Number.isNaN(val)) return null;
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function quantileSorted(sortedArr, q) {
  if (!sortedArr || sortedArr.length === 0) return null;
  if (sortedArr.length === 1) return sortedArr[0];
  const pos = (sortedArr.length - 1) * clamp(q, 0, 1);
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedArr[base + 1] !== undefined) {
    return sortedArr[base] + rest * (sortedArr[base + 1] - sortedArr[base]);
  }
  return sortedArr[base];
}

export function computeDescriptiveStats(values = []) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length === 0) {
    return {
      count: 0,
      mean: null,
      median: null,
      p85: null,
      p15: null,
      std: null,
      min: null,
      max: null
    };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const mean = jStat.mean(sorted);
  const std = sorted.length > 1 ? jStat.stdev(sorted, true) : 0;
  return {
    count: sorted.length,
    mean: roundTo(mean, 2),
    median: roundTo(quantileSorted(sorted, 0.5), 2),
    p85: roundTo(quantileSorted(sorted, 0.85), 2),
    p15: roundTo(quantileSorted(sorted, 0.15), 2),
    std: roundTo(std, 2),
    min: roundTo(sorted[0], 2),
    max: roundTo(sorted[sorted.length - 1], 2)
  };
}

export function buildHistogram(values = [], binCount = 8, minVal = 0, maxVal = 100) {
  const bins = [];
  const step = (maxVal - minVal) / binCount;
  for (let i = 0; i < binCount; i++) {
    const low = roundTo(minVal + i * step, 1);
    const high = roundTo(minVal + (i + 1) * step, 1);
    bins.push({
      range: `${low}-${high}`,
      low,
      high,
      count: 0
    });
  }
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const idx = clamp(Math.floor((v - minVal) / step), 0, binCount - 1);
    bins[idx].count += 1;
  }
  return bins;
}
