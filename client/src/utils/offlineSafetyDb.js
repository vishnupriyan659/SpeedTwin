import { openDB } from 'idb';
import * as turf from '@turf/turf';

const DB_NAME = 'speedtwin-v9-rural-offline';
const DB_VERSION = 1;

async function getDb() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('corridorPacks')) {
        db.createObjectStore('corridorPacks', { keyPath: 'corridorId' });
      }
      if (!db.objectStoreNames.contains('queuedObservations')) {
        db.createObjectStore('queuedObservations', { keyPath: 'localId', autoIncrement: true });
      }
    }
  });
}

export async function saveOfflineCorridorPack(offlinePack) {
  if (!offlinePack?.corridor?._id) throw new Error('Invalid offline corridor package.');
  const db = await getDb();
  const record = {
    corridorId: String(offlinePack.corridor._id),
    corridorName: offlinePack.corridor.name,
    downloadedAt: offlinePack.downloadedAt || new Date().toISOString(),
    segmentCount: offlinePack.segments?.length || 0,
    transitionCount: offlinePack.transitionZones?.length || 0,
    payload: offlinePack
  };
  await db.put('corridorPacks', record);
  return record;
}

export async function listOfflineCorridorPacks() {
  const db = await getDb();
  return db.getAll('corridorPacks');
}

export async function getOfflineCorridorPack(corridorId) {
  const db = await getDb();
  return db.get('corridorPacks', String(corridorId));
}

export async function deleteOfflineCorridorPack(corridorId) {
  const db = await getDb();
  return db.delete('corridorPacks', String(corridorId));
}

/**
 * Evaluates local offline hazard proximity against cached rural corridor segments
 * during temporary rural network loss (licence-clean OSM + SpeedTwin benchmarks only).
 */
export async function lookupOfflineRuralAdvisory(latitude, longitude) {
  const packs = await listOfflineCorridorPacks();
  if (!packs.length) return null;

  const pt = turf.point([Number(longitude), Number(latitude)]);
  let bestSeg = null;
  let bestDistM = Infinity;
  let bestCorridor = null;

  for (const rec of packs) {
    for (const seg of rec.payload?.segments || []) {
      if (!seg.geometry?.coordinates) continue;
      const dM =
        turf.pointToLineDistance(pt, turf.lineString(seg.geometry.coordinates), { units: 'kilometers' }) * 1000;
      if (dM < bestDistM) {
        bestDistM = dM;
        bestSeg = seg;
        bestCorridor = rec.payload.corridor;
      }
    }
  }

  if (!bestSeg || bestDistM > 120) return null;

  return {
    source: 'INDEXEDDB_OFFLINE_SAFETY_PACK',
    corridorName: bestCorridor?.name,
    segmentCode: bestSeg.segmentCode,
    snapDistanceMetres: Math.round(bestDistM),
    primaryContext: bestSeg.primaryContext,
    verifiedPostedLimitKmh: bestSeg.infrastructure?.postedSpeedKmh ?? null,
    advisoryBenchmarkKmh: bestSeg.benchmark?.candidateBenchmarkKmh ?? null,
    decisionClass: bestSeg.quickSummary?.decisionClass
  };
}

export async function queueConsentedOfflineGpsPoint(journeyId, observation) {
  const db = await getDb();
  return db.add('queuedObservations', {
    journeyId,
    observation,
    queuedAt: new Date().toISOString()
  });
}

export async function drainOfflineGpsQueue(sendFn) {
  const db = await getDb();
  const all = await db.getAll('queuedObservations');
  let synced = 0;
  for (const item of all) {
    try {
      await sendFn(item.journeyId, item.observation);
      await db.delete('queuedObservations', item.localId);
      synced += 1;
    } catch {
      break;
    }
  }
  return { synced, remaining: all.length - synced };
}

export function registerOfflineServiceWorker() {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
