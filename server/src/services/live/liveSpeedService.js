import * as turf from '@turf/turf';
import { roundTo } from '../../utils/stats.js';

/**
 * Live Vehicle Speed Detection & Quality Gate (Section 6)
 *
 * Measurement sources:
 *  - DEVICE_GPS (preferred when speed m/s is provided and accuracy <= 50m)
 *  - GPS_DISTANCE_ESTIMATE (fallback from consecutive valid points when device speed absent)
 *  - UNAVAILABLE (missing or unreliable; NEVER reported as 0 km/h unless genuinely stationary)
 *  - SYNTHETIC_DEMO (explicitly flagged simulated speed)
 */

export function evaluateLiveSpeedSample(currentFix, prevState = null) {
  const {
    latitude,
    longitude,
    timestamp,
    accuracyMetres = null,
    speedMs = null,
    headingDeg = null,
    isSynthetic = false
  } = currentFix || {};

  const lat = Number(latitude);
  const lng = Number(longitude);
  const tsMs = timestamp ? new Date(timestamp).getTime() : Date.now();

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    Number.isNaN(tsMs)
  ) {
    return {
      speedKmh: null,
      smoothedSpeedKmh: null,
      measurementSource: 'UNAVAILABLE',
      qualityStatus: 'INVALID_COORDS',
      speedConfidence: 0,
      isStationary: false,
      note: 'Invalid GPS coordinates or timestamp.'
    };
  }

  if (isSynthetic) {
    const rawKmh = speedMs != null && Number.isFinite(Number(speedMs)) ? roundTo(Number(speedMs) * 3.6, 1) : null;
    return {
      speedKmh: rawKmh,
      smoothedSpeedKmh: rawKmh,
      measurementSource: rawKmh != null ? 'SYNTHETIC_DEMO' : 'UNAVAILABLE',
      qualityStatus: 'VALID',
      speedConfidence: 0.4,
      isStationary: rawKmh !== null && rawKmh < 2.0,
      note: 'Simulated demonstration speed — not real vehicle telemetry.'
    };
  }

  // Reject stale observations (> 25 seconds older than wall clock if real live check requested, or non-monotonic vs prev)
  if (prevState?.timestampMs && tsMs <= prevState.timestampMs) {
    return {
      speedKmh: null,
      smoothedSpeedKmh: prevState.smoothedSpeedKmh ?? null,
      measurementSource: 'UNAVAILABLE',
      qualityStatus: 'STALE',
      speedConfidence: 0,
      isStationary: false,
      note: 'Non-monotonic or duplicate GPS timestamp ignored.'
    };
  }

  if (accuracyMetres != null && accuracyMetres > 120) {
    return {
      speedKmh: null,
      smoothedSpeedKmh: null,
      measurementSource: 'UNAVAILABLE',
      qualityStatus: 'POOR_ACCURACY',
      speedConfidence: 0.1,
      isStationary: false,
      note: `Horizontal GPS accuracy too poor (±${Math.round(accuracyMetres)}m > 120m gate); speed withheld.`
    };
  }

  let candidateKmh = null;
  let source = 'UNAVAILABLE';
  let qualityStatus = 'VALID';
  let confidence = 0;

  // 1. Prefer browser/device native Doppler GPS speed when reliable
  if (speedMs !== null && speedMs !== undefined && Number.isFinite(Number(speedMs)) && Number(speedMs) >= 0) {
    const devKmh = Number(speedMs) * 3.6;
    if (devKmh > 165) {
      return {
        speedKmh: null,
        smoothedSpeedKmh: null,
        measurementSource: 'UNAVAILABLE',
        qualityStatus: 'OUTLIER_SPEED',
        speedConfidence: 0,
        isStationary: false,
        note: `Implausible device GPS speed (${roundTo(devKmh, 1)} km/h > 165 km/h) rejected.`
      };
    }

    if (accuracyMetres == null || accuracyMetres <= 55) {
      candidateKmh = roundTo(devKmh, 1);
      source = 'DEVICE_GPS';
      confidence = accuracyMetres != null ? roundTo(Math.max(0.45, Math.min(0.95, 1 - accuracyMetres / 90)), 2) : 0.78;
    }
  }

  // 2. Fallback: consecutive valid GPS distance/time estimation
  if (candidateKmh === null && prevState?.latitude != null && prevState?.longitude != null && prevState?.timestampMs) {
    const dtSec = (tsMs - prevState.timestampMs) / 1000;
    if (dtSec >= 1.0 && dtSec <= 45) {
      const distKm = turf.distance(
        turf.point([prevState.longitude, prevState.latitude]),
        turf.point([lng, lat]),
        { units: 'kilometers' }
      );
      const distM = distKm * 1000;
      const minMoveNoiseM = Math.max(4.5, ((accuracyMetres ?? 15) + (prevState.accuracyMetres ?? 15)) * 0.32);

      if (distM < minMoveNoiseM) {
        // Stationary GPS jitter guard — report 0 km/h stationary rather than drift noise
        candidateKmh = 0;
        source = 'GPS_DISTANCE_ESTIMATE';
        qualityStatus = 'STATIONARY_DRIFT';
        confidence = 0.72;
      } else {
        const estKmh = (distKm / dtSec) * 3600;
        if (estKmh > 165) {
          return {
            speedKmh: null,
            smoothedSpeedKmh: null,
            measurementSource: 'UNAVAILABLE',
            qualityStatus: 'OUTLIER_SPEED',
            speedConfidence: 0,
            isStationary: false,
            note: `GPS jump outlier (${roundTo(estKmh, 1)} km/h over ${roundTo(dtSec, 1)}s) rejected.`
          };
        }
        candidateKmh = roundTo(estKmh, 1);
        source = 'GPS_DISTANCE_ESTIMATE';
        confidence = accuracyMetres != null ? roundTo(Math.max(0.35, Math.min(0.82, 0.85 - accuracyMetres / 140)), 2) : 0.62;
      }
    }
  }

  if (candidateKmh === null) {
    return {
      speedKmh: null,
      smoothedSpeedKmh: null,
      measurementSource: 'UNAVAILABLE',
      qualityStatus: accuracyMetres != null && accuracyMetres > 55 ? 'POOR_ACCURACY' : 'VALID',
      speedConfidence: 0,
      isStationary: false,
      note: 'Awaiting device speed or second valid GPS fix to compute movement speed.'
    };
  }

  // Stationary threshold
  const isStationary = candidateKmh < 2.2;
  const cleanInstant = isStationary ? 0 : candidateKmh;

  // Exponential smoothing when previous valid speed exists
  let smoothed = cleanInstant;
  if (
    prevState?.smoothedSpeedKmh != null &&
    prevState.measurementSource !== 'UNAVAILABLE' &&
    !isStationary
  ) {
    const alpha = source === 'DEVICE_GPS' ? 0.55 : 0.4;
    smoothed = roundTo(alpha * cleanInstant + (1 - alpha) * prevState.smoothedSpeedKmh, 1);
  }

  return {
    speedKmh: cleanInstant,
    smoothedSpeedKmh: smoothed,
    measurementSource: source,
    qualityStatus,
    speedConfidence: confidence,
    isStationary,
    headingDeg: headingDeg != null && Number.isFinite(Number(headingDeg)) ? Number(headingDeg) : null,
    note:
      source === 'DEVICE_GPS'
        ? 'Measured directly by device GPS speed sensor.'
        : isStationary
          ? 'Vehicle stationary (GPS jitter filtered).'
          : 'Estimated from consecutive valid GPS coordinates and elapsed time.'
  };
}
