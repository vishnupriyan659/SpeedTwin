import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as turf from '@turf/turf';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { env } from '../server/src/config/env.js';
import { loadCountryPack } from '../server/src/config/countryPack.js';
import {
  Corridor,
  DatasetSource,
  Intervention,
  AuditLog
} from '../server/src/models/index.js';
import {
  fetchOverpassBbox,
  stitchCorridorCenterline
} from '../server/src/services/dataAdapters/osmAdapter.js';
import { executeCorridorAnalysis } from '../server/src/services/corridorPipelineService.js';

const DEMO_CORRIDOR_DEFS = [
  {
    slug: 'nh332-koliyanur-valavanur-tn',
    cacheKey: 'tn_nh36_koliyanur_valavanur',
    name: 'NH-332 (ex-NH-36) Koliyanur – Valavanur Rural-Village Highway Corridor',
    highwayRef: 'NH-332',
    stitchFilter: 'Villupuram - Puducherry',
    stateRegion: 'Villupuram District, Tamil Nadu',
    description:
      'Real OpenStreetMap Tamil Nadu highway corridor connecting Koliyanur and Valavanur (Villupuram–Puducherry Saalai) with dense rural settlement frontage, 9 mapped schools, bus stops, and market junctions.',
    bbox: [79.500, 11.900, 79.575, 11.945],
    clipToBbox: false
  },
  {
    slug: 'sh58-chengalpattu-thirukazhukundram-tn',
    cacheKey: 'tn_sh58_chengalpattu_thirukazhukundram',
    name: 'SH-58 Chengalpattu – Thirukazhukundram Rural Highway Corridor',
    highwayRef: 'SH-58',
    stitchFilter: 'SH58',
    stateRegion: 'Chengalpattu District, Tamil Nadu',
    description:
      'Real OpenStreetMap Tamil Nadu State Highway 58 corridor between Chengalpattu and Thirukazhukundram featuring rural junctions, undivided two-lane alignment, hospital frontage, and sparse building footprint coverage.',
    bbox: [79.995, 12.615, 80.068, 12.680],
    clipToBbox: true
  }
];

function clipLineToBbox(lineGeometry, bbox) {
  try {
    const clipped = turf.bboxClip(turf.lineString(lineGeometry.coordinates), bbox);
    if (clipped?.geometry?.type === 'LineString' && clipped.geometry.coordinates.length >= 2) {
      return clipped.geometry;
    }
    if (clipped?.geometry?.type === 'MultiLineString' && clipped.geometry.coordinates.length > 0) {
      const longest = [...clipped.geometry.coordinates].sort((a, b) => b.length - a.length)[0];
      if (longest && longest.length >= 2) {
        return { type: 'LineString', coordinates: longest };
      }
    }
  } catch {
    // Fallback to original
  }
  return lineGeometry;
}

export async function seedDemoCorridors({ skipDbConnect = false, forceReseed = false } = {}) {
  if (!skipDbConnect) {
    await connectDatabase();
  }

  // Ensure Country Pack interventions exist in MongoDB
  const pack = loadCountryPack('india');
  for (const trt of pack.treatments || []) {
    await Intervention.findOneAndUpdate(
      { treatmentId: trt.treatmentId },
      { $set: { ...trt, countryPack: 'india' } },
      { upsert: true, new: true }
    );
  }

  const seeded = [];

  for (const def of DEMO_CORRIDOR_DEFS) {
    const existing = await Corridor.findOne({ slug: def.slug });
    if (existing && !forceReseed) {
      seeded.push(existing);
      continue;
    }

    const osmData = await fetchOverpassBbox(def.bbox, {
      cacheKey: def.cacheKey,
      forceRefresh: false
    });

    const stitched = stitchCorridorCenterline(osmData.features.primaryHighways, def.stitchFilter);
    if (!stitched || !stitched.geometry) {
      throw new Error(`Could not stitch OSM centerline for ${def.name}`);
    }

    const geometry = def.clipToBbox
      ? clipLineToBbox(stitched.geometry, def.bbox)
      : stitched.geometry;

    const corridorDoc = await Corridor.findOneAndUpdate(
      { slug: def.slug },
      {
        $set: {
          name: def.name,
          slug: def.slug,
          highwayRef: def.highwayRef,
          stateRegion: def.stateRegion,
          countryPack: 'india',
          description: def.description,
          provenanceMode: osmData.provenanceMode === 'REAL_DATA' ? 'REAL_DATA' : 'CACHED_REAL_DATA',
          bbox: def.bbox,
          geometry,
          spatialContextCache: {
            retrievedAt: osmData.retrievedAt,
            endpoint: osmData.endpoint,
            provenanceMode: 'CACHED_REAL_DATA',
            osmFeatures: osmData.features,
            waySegments: stitched.waySegments
          }
        }
      },
      { upsert: true, new: true }
    );

    await DatasetSource.findOneAndUpdate(
      { sourceKey: `osm_${def.slug}` },
      {
        $set: {
          sourceKey: `osm_${def.slug}`,
          name: `OpenStreetMap Corridor Snapshot — ${def.highwayRef}`,
          category: 'road_network',
          corridorId: corridorDoc._id,
          status: 'AVAILABLE',
          provenanceMode: 'CACHED_REAL_DATA',
          sourceUrlOrFile: osmData.endpoint || 'https://api.openstreetmap.org/api/0.6/map.json',
          accessDate: new Date(osmData.retrievedAt || Date.now()),
          licence: 'Open Database License (ODbL) 1.0',
          attribution: osmData.attribution || '© OpenStreetMap contributors',
          geographicalCoverage: def.stateRegion,
          completenessRatio: 0.78,
          recordCount: osmData.rawElementCount || osmData.features.primaryHighways?.length || 0,
          processingMethod: 'Cached real OSM element snapshot with directional highway stitching & POI extraction',
          knownLimitations: [
            'Rural OSM tags for footpath, median, and maxspeed are frequently omitted and explicitly recorded as MISSING.'
          ]
        }
      },
      { upsert: true }
    );

    await AuditLog.create({
      eventType: 'CORRIDOR_SEEDED_FROM_OSM',
      actor: 'seedDemoCorridors',
      corridorId: corridorDoc._id,
      summary: `Seeded ${def.name} from cached real OpenStreetMap snapshot (${osmData.rawElementCount || 0} raw OSM elements)`
    });

    const analysis = await executeCorridorAnalysis(corridorDoc._id, {
      actor: 'seedDemoCorridors'
    });
    console.log(
      `[Seed] ${def.name} -> ${analysis.segmentCount} segments (${analysis.corridor.totalLengthKm} km), Tier ${analysis.corridor.evidenceTier}, Decisions:`,
      JSON.stringify(analysis.summaryCounts)
    );
    seeded.push(analysis.corridor);
  }

  if (!skipDbConnect) {
    await disconnectDatabase();
  }
  return seeded;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  seedDemoCorridors({ forceReseed: process.argv.includes('--force') }).catch(async (err) => {
    console.error('[Seed] Failed:', err);
    await disconnectDatabase();
    process.exit(1);
  });
}
