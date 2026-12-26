import * as turf from '@turf/turf';
import {
  Corridor,
  RoadSegment,
  SafetyZone,
  VerificationTask,
  SpeedObservation,
  BudgetPlan,
  DatasetSource,
  AuditLog
} from '../models/index.js';
import { env } from '../config/env.js';
import { executeCorridorAnalysis } from '../services/corridorPipelineService.js';
import { fetchOverpassBbox, stitchCorridorCenterline } from '../services/dataAdapters/osmAdapter.js';
import {
  generateCorridorPdfBuffer,
  generateCorridorCsv,
  generateCorridorGeoJson
} from '../services/reports/reportGeneratorService.js';
import { createSeededRng, roundTo } from '../utils/stats.js';

function sanitizeCorridor(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  if (obj.spatialContextCache) {
    const cache = { ...obj.spatialContextCache };
    if (cache.osmFeatures) {
      cache.osmFeatures = {
        schools: cache.osmFeatures.schools || [],
        hospitals: cache.osmFeatures.hospitals || [],
        busStops: cache.osmFeatures.busStops || [],
        marketsAndShops: cache.osmFeatures.marketsAndShops || [],
        crossings: cache.osmFeatures.crossings || [],
        junctions: (cache.osmFeatures.junctions || []).slice(0, 250),
        buildingCount: cache.osmFeatures.buildings?.length || 0
      };
    }
    obj.spatialContextCache = cache;
  }
  return obj;
}

export async function listCorridors(_req, res, next) {
  try {
    const corridors = await Corridor.find({}, { spatialContextCache: 0 })
      .sort({ createdAt: 1 })
      .lean();
    res.json({ success: true, corridors });
  } catch (err) {
    next(err);
  }
}

export async function getCorridorById(req, res, next) {
  try {
    const corridor = await Corridor.findById(req.params.id);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }
    res.json({ success: true, corridor: sanitizeCorridor(corridor) });
  } catch (err) {
    next(err);
  }
}

export async function getCorridorMapBundle(req, res, next) {
  try {
    const corridor = await Corridor.findById(req.params.id);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const [segments, safetyZones, verificationTasks] = await Promise.all([
      RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean(),
      SafetyZone.find({ corridorId: corridor._id }).sort({ chainageStartKm: 1 }).lean(),
      VerificationTask.find({ corridorId: corridor._id })
        .sort({ verificationPriorityScore: -1 })
        .lean()
    ]);

    const osm = corridor.spatialContextCache?.osmFeatures || {};
    const poiOverlays = {
      schools: osm.schools || [],
      hospitals: osm.hospitals || [],
      busStops: osm.busStops || [],
      marketsAndShops: osm.marketsAndShops || [],
      crossings: osm.crossings || [],
      junctions: (osm.junctions || []).filter((j) => j.isMajor).slice(0, 120),
      trafficAnchors: corridor.spatialContextCache?.trafficAnchors || [],
      blackspots: corridor.spatialContextCache?.blackspots || []
    };

    res.json({
      success: true,
      corridor: sanitizeCorridor(corridor),
      segments,
      safetyZones,
      verificationTasks,
      poiOverlays
    });
  } catch (err) {
    next(err);
  }
}

export async function createCorridor(req, res, next) {
  try {
    const { name, highwayRef, stateRegion, description, bbox, geometry, fetchLiveOsm } =
      req.validatedBody;

    let finalGeometry = geometry || null;
    let spatialContextCache = {};
    let provenanceMode = 'CACHED_REAL_DATA';

    if (bbox && bbox.length === 4) {
      const cacheKey = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 48);

      let osmData;
      try {
        osmData = await fetchOverpassBbox(bbox, {
          cacheKey,
          forceRefresh: Boolean(fetchLiveOsm)
        });
      } catch (osmErr) {
        osmErr.statusCode = 503;
        throw osmErr;
      }
      provenanceMode = osmData.provenanceMode || 'REAL_DATA';

      const stitched = stitchCorridorCenterline(osmData.features.primaryHighways, highwayRef || null);
      if (!finalGeometry && stitched) {
        finalGeometry = stitched.geometry;
      }
      spatialContextCache = {
        retrievedAt: osmData.retrievedAt,
        provenanceMode,
        osmFeatures: osmData.features,
        waySegments: stitched?.waySegments || []
      };
    }

    if (!finalGeometry) {
      return res.status(400).json({
        success: false,
        error: 'Unable to resolve corridor LineString geometry from input or OSM bounding box.'
      });
    }

    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString(36)}`;

    const computedBbox =
      bbox && bbox.length === 4 ? bbox : turf.bbox(finalGeometry).map((v) => roundTo(v, 5));

    const corridor = await Corridor.create({
      name,
      slug,
      highwayRef,
      stateRegion,
      description,
      provenanceMode,
      bbox: computedBbox,
      geometry: finalGeometry,
      spatialContextCache
    });

    if (spatialContextCache.osmFeatures) {
      await DatasetSource.create({
        sourceKey: `osm_${slug}`,
        name: `OpenStreetMap Corridor Snapshot — ${name}`,
        category: 'road_network',
        corridorId: corridor._id,
        status: 'AVAILABLE',
        provenanceMode,
        sourceUrlOrFile: 'OpenStreetMap API / Overpass',
        accessDate: new Date(spatialContextCache.retrievedAt || Date.now()),
        licence: 'Open Database License (ODbL) 1.0',
        attribution: '© OpenStreetMap contributors',
        geographicalCoverage: stateRegion,
        completenessRatio: 0.75,
        recordCount: spatialContextCache.osmFeatures.primaryHighways?.length || 1,
        processingMethod: 'Geospatial highway centerline stitching and POI extraction',
        knownLimitations: [
          'OSM rural building footprints and maxspeed tags can be incomplete and are never assumed absent without verification.'
        ]
      });
    }

    const analysis = await executeCorridorAnalysis(corridor._id, {
      actor: req.actorName || 'engineer'
    });

    res.status(201).json({
      success: true,
      corridor: sanitizeCorridor(analysis.corridor),
      segmentCount: analysis.segmentCount,
      summaryCounts: analysis.summaryCounts
    });
  } catch (err) {
    next(err);
  }
}

export async function analyseCorridor(req, res, next) {
  try {
    const result = await executeCorridorAnalysis(req.params.id, {
      ...(req.body || {}),
      actor: req.actorName || 'engineer'
    });
    res.json({
      success: true,
      corridor: sanitizeCorridor(result.corridor),
      segmentCount: result.segmentCount,
      summaryCounts: result.summaryCounts,
      verificationTaskCount: result.verificationTaskCount,
      safetyZoneCount: result.safetyZoneCount
    });
  } catch (err) {
    next(err);
  }
}

export async function toggleSyntheticDemo(req, res, next) {
  try {
    if (!env.ALLOW_SYNTHETIC_DEMO) {
      return res.status(403).json({
        success: false,
        error: 'Synthetic demo generation is disabled by server configuration (ALLOW_SYNTHETIC_DEMO=false).'
      });
    }

    const corridor = await Corridor.findById(req.params.id);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const action = req.body?.action === 'clear' ? 'clear' : 'enable';

    if (action === 'clear') {
      await SpeedObservation.deleteMany({
        corridorId: corridor._id,
        provenanceStatus: 'SYNTHETIC'
      });
      await AuditLog.create({
        eventType: 'SYNTHETIC_DEMO_CLEARED',
        actor: req.actorName || 'engineer',
        corridorId: corridor._id,
        summary: `Cleared synthetic demo speed observations for ${corridor.name}; restored authentic OSM/real-data tier.`
      });
      const result = await executeCorridorAnalysis(corridor._id, {
        actor: req.actorName || 'engineer'
      });
      return res.json({
        success: true,
        syntheticActive: false,
        corridor: sanitizeCorridor(result.corridor),
        summaryCounts: result.summaryCounts
      });
    }

    let segments = await RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean();
    if (segments.length === 0) {
      await executeCorridorAnalysis(corridor._id, { actor: req.actorName || 'engineer' });
      segments = await RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean();
    }

    await SpeedObservation.deleteMany({
      corridorId: corridor._id,
      provenanceStatus: 'SYNTHETIC'
    });

    const rng = createSeededRng(env.RANDOM_SEED + 99);
    const synthDocs = [];
    const now = Date.now();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      // Generate sample probes on ~75% of segments to still exercise Bayesian fusion on sparse segments
      if (i % 4 === 3) continue;
      const isBuilt = ['school_zone', 'hospital_zone', 'market_zone', 'village_core'].includes(
        seg.primaryContext
      );
      const isTrunkOrPrimary = ['trunk', 'primary'].includes(seg.roadClassification);
      const baseMean = isBuilt ? (isTrunkOrPrimary ? 54 : 46) : isTrunkOrPrimary ? 73 : 60;
      const sampleCount = i % 3 === 0 ? 16 : 6;

      for (let k = 0; k < sampleCount; k++) {
        const speedKmh = roundTo(rng.truncatedNormal(baseMean, 8.5, 22, 112), 1);
        synthDocs.push({
          corridorId: corridor._id,
          segmentId: seg._id,
          location: {
            type: 'Point',
            coordinates: seg.centroid.coordinates
          },
          timestamp: new Date(now - (k + i) * 45000),
          speedKmh,
          vehicleCategory: k % 3 === 0 ? 'two_wheeler' : k % 4 === 0 ? 'heavy_truck_bus' : 'car_m1',
          observationSource: 'SYNTHETIC_DEMO_PROBE_SIMULATOR',
          provenanceStatus: 'SYNTHETIC',
          snapDistanceMetres: 0,
          qualityFlags: ['SYNTHETIC_DEMONSTRATION_ONLY'],
          acceptedForAnalysis: true
        });
      }
    }

    if (synthDocs.length > 0) {
      await SpeedObservation.insertMany(synthDocs);
    }

    await AuditLog.create({
      eventType: 'SYNTHETIC_DEMO_ENABLED',
      actor: req.actorName || 'engineer',
      corridorId: corridor._id,
      summary: `Loaded ${synthDocs.length} clearly labelled SYNTHETIC demo speed probes for ${corridor.name}.`
    });

    const result = await executeCorridorAnalysis(corridor._id, {
      actor: req.actorName || 'engineer'
    });

    res.json({
      success: true,
      syntheticActive: true,
      syntheticObservationCount: synthDocs.length,
      corridor: sanitizeCorridor(result.corridor),
      summaryCounts: result.summaryCounts
    });
  } catch (err) {
    next(err);
  }
}

export async function listCorridorSegments(req, res, next) {
  try {
    const filter = { corridorId: req.params.id };
    if (req.query.decisionClass) {
      filter['quickSummary.decisionClass'] = req.query.decisionClass;
    }
    if (req.query.primaryContext) {
      filter.primaryContext = req.query.primaryContext;
    }
    if (req.query.minScore !== undefined) {
      filter['quickSummary.safetyPriorityScore'] = { $gte: Number(req.query.minScore) };
    }

    const sortField =
      req.query.sortBy === 'score'
        ? { 'quickSummary.safetyPriorityScore': -1 }
        : { sequenceIndex: 1 };

    const segments = await RoadSegment.find(filter).sort(sortField).lean();
    res.json({ success: true, count: segments.length, segments });
  } catch (err) {
    next(err);
  }
}

export async function listCorridorZones(req, res, next) {
  try {
    const zones = await SafetyZone.find({ corridorId: req.params.id })
      .sort({ chainageStartKm: 1 })
      .lean();
    res.json({ success: true, count: zones.length, zones });
  } catch (err) {
    next(err);
  }
}

export async function exportCorridorReport(req, res, next) {
  try {
    const format = (req.params.format || 'pdf').toLowerCase();
    const corridor = await Corridor.findById(req.params.id).lean();
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const [segments, verificationTasks, zones, latestBudgetPlan] = await Promise.all([
      RoadSegment.find({ corridorId: corridor._id }).sort({ sequenceIndex: 1 }).lean(),
      VerificationTask.find({ corridorId: corridor._id })
        .sort({ verificationPriorityScore: -1 })
        .lean(),
      SafetyZone.find({ corridorId: corridor._id }).sort({ chainageStartKm: 1 }).lean(),
      BudgetPlan.findOne({ corridorId: corridor._id }).sort({ createdAt: -1 }).lean()
    ]);

    const safeSlug = (corridor.slug || 'corridor').replace(/[^a-zA-Z0-9-_]/g, '');

    if (format === 'csv') {
      const csv = generateCorridorCsv({ corridor, segments });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="speedtwin-${safeSlug}.csv"`);
      return res.send(csv);
    }

    if (format === 'geojson') {
      const gj = generateCorridorGeoJson({ corridor, segments, zones });
      res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="speedtwin-${safeSlug}.geojson"`);
      return res.json(gj);
    }

    if (format === 'pdf') {
      const pdfBuf = await generateCorridorPdfBuffer({
        corridor,
        segments,
        verificationTasks,
        zones,
        latestBudgetPlan
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="speedtwin-${safeSlug}.pdf"`);
      return res.send(pdfBuf);
    }

    return res.status(400).json({ success: false, error: `Unsupported export format: ${format}` });
  } catch (err) {
    next(err);
  }
}
