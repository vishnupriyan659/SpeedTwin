/**
 * Passive Browser Geolocation Permissions API Helper & Granted-State Reuse
 *
 * - Uses `navigator.permissions.query({ name: 'geolocation' })` strictly read-only
 *   so inspecting permission state NEVER triggers an automatic browser prompt.
 * - Automatically reuses an already-'granted' permission and recent fix across
 *   location-dependent features (Live Drive GPS & Journey Planner) without
 *   redundant prompts.
 * - Never requests location on Overview startup and never attempts to bypass
 *   browser security policies when permission is 'denied'.
 */

let lastKnownPermissionState = 'unknown';
let cachedGeoFix = null;

/**
 * Passively check browser geolocation permission via the Permissions API.
 * Never prompts the user.
 * @returns {Promise<'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown'>}
 */
export async function queryGeolocationPermission() {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    lastKnownPermissionState = 'unsupported';
    return 'unsupported';
  }
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return lastKnownPermissionState;
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    const state = status?.state || 'unknown';
    lastKnownPermissionState = state;
    if (state !== 'granted') {
      cachedGeoFix = null;
    }
    return state;
  } catch {
    return lastKnownPermissionState;
  }
}

export function getLastKnownGeolocationPermission() {
  return lastKnownPermissionState;
}

/**
 * Passively subscribe to browser geolocation permission changes.
 * Never prompts the user.
 */
export function subscribeGeolocationPermission(onChange) {
  let disposed = false;
  let permStatusRef = null;

  const notify = (state) => {
    lastKnownPermissionState = state;
    if (state !== 'granted') {
      cachedGeoFix = null;
    }
    if (!disposed) {
      onChange?.(state);
    }
  };

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    notify('unsupported');
    return () => {
      disposed = true;
    };
  }

  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    notify(lastKnownPermissionState);
    return () => {
      disposed = true;
    };
  }

  const handleStatusChange = () => {
    if (permStatusRef?.state) {
      notify(permStatusRef.state);
    }
  };

  try {
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((status) => {
        if (disposed || !status) return;
        permStatusRef = status;
        notify(status.state || 'unknown');
        if (typeof status.addEventListener === 'function') {
          status.addEventListener('change', handleStatusChange);
        } else {
          status.onchange = handleStatusChange;
        }
      })
      .catch(() => {
        notify('unknown');
      });
  } catch {
    notify('unknown');
  }

  return () => {
    disposed = true;
    if (permStatusRef) {
      if (typeof permStatusRef.removeEventListener === 'function') {
        permStatusRef.removeEventListener('change', handleStatusChange);
      } else if (permStatusRef.onchange === handleStatusChange) {
        permStatusRef.onchange = null;
      }
      permStatusRef = null;
    }
  };
}

/**
 * Store a genuine GPS fix acquired while permission is granted so location-dependent
 * tools can reuse it immediately without redundant requests.
 */
export function setCachedGeoPosition(fix) {
  if (
    !fix ||
    typeof fix.lat !== 'number' ||
    typeof fix.lon !== 'number' ||
    !Number.isFinite(fix.lat) ||
    !Number.isFinite(fix.lon)
  ) {
    return;
  }
  lastKnownPermissionState = 'granted';
  cachedGeoFix = {
    lat: fix.lat,
    lon: fix.lon,
    accuracyMeters: fix.accuracyMeters ?? null,
    headingDeg: fix.headingDeg ?? null,
    speedKmh: fix.speedKmh ?? null,
    timestamp: fix.timestamp || Date.now(),
  };
}

export function getCachedGeoPosition(maxAgeMs = 15000) {
  if (!cachedGeoFix) return null;
  if (Date.now() - cachedGeoFix.timestamp > maxAgeMs) return null;
  return cachedGeoFix;
}

export function clearCachedGeoPosition() {
  cachedGeoFix = null;
}

/**
 * Silently acquire a position ONLY if the Permissions API already reports 'granted'.
 * Guarantees zero automatic browser permission prompts.
 */
export async function getCurrentPositionIfGranted(options = {}) {
  const state = await queryGeolocationPermission();
  if (state !== 'granted') {
    return { status: state, fix: null };
  }

  const cached = getCachedGeoPosition(options.maxAgeMs ?? 15000);
  if (cached) {
    return { status: 'granted', fix: cached };
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { status: 'unsupported', fix: null };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const fix = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters:
            typeof pos.coords.accuracy === 'number' ? Math.round(pos.coords.accuracy) : null,
          headingDeg:
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null,
          speedKmh:
            typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0
              ? Math.round(pos.coords.speed * 3.6)
              : null,
          timestamp: pos.timestamp || Date.now(),
        };
        setCachedGeoPosition(fix);
        resolve({ status: 'granted', fix });
      },
      () => {
        resolve({ status: lastKnownPermissionState, fix: null });
      },
      {
        enableHighAccuracy: options.enableHighAccuracy ?? true,
        timeout: options.timeout ?? 7000,
        maximumAge: options.maximumAge ?? 10000,
      }
    );
  });
}
