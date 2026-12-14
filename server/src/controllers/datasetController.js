import {
  Corridor,
  RoadSegment,
  SpeedObservation,
  DatasetSource,
  AuditLog
} from '../models/index.js';
import {
  parseAndMatchGpsObservations,
  parseExternalBuildingFootprints,
  parseTrafficVolumeAnchors,
  parseVerifiedBlackspots,
  fetchMapillaryObservations
} from '../services/dataAdapters/supplementaryAdapters.js';
import { executeCorridorAnalysis } from '../services/corridorPipelineService.js';

export async function listDatasets(req, res, next) {
  try {
    const filter = {};
    if (req.query.corridorId) filter.corridorId = req.query.corridorId;

    const datasets = await DatasetSource.find(filter).sort({ createdAt: -1 }).lean();
    const mapillaryCheck = await fetchMapillaryObservations([79.99, 12.61, 80.07, 12.68]);

    res.json({
      success: true,
      datasets,
      mapillaryStatus: {
        status: mapillaryCheck.status,
        note: mapillaryCheck.note
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function importSpeedObservations(req, res, next) {
  try {
    const corridorId = req.body.corridorId;
    const csvContent = req.file ? req.file.buffer.toString('utf-8') : req.body.csvContent;
    const provenanceStatus = req.body.provenanceStatus === 'SYNTHETIC' ? 'SYNTHETIC' : 'OBSERVED';
    const reanalyseAfterImport =
      req.body.reanalyseAfterImport === false || req.body.reanalyseAfterImport === 'false'
        ? false
        : true;

    if (!corridorId || !csvContent) {
      return res.status(400).json({
        success: false,
        error: 'Both corridorId and GPS probe CSV content (or uploaded .csv file) are required.'
      });
    }

    const corridor = await Corridor.findById(corridorId);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    let segments = await RoadSegment.find({ corridorId: corridor._id }).lean();
    if (segments.length === 0) {
      await executeCorridorAnalysis(corridor._id, { actor: req.actorName || 'engineer' });
      segments = await RoadSegment.find({ corridorId: corridor._id }).lean();
    }

    const parsed = parseAndMatchGpsObservations(csvContent, segments, { provenanceStatus });

    const obsDocs = parsed.observations.map((o) => ({
      ...o,
      corridorId: corridor._id
    }));

    if (obsDocs.length > 0) {
      await SpeedObservation.insertMany(obsDocs);
    }

    await DatasetSource.create({
      sourceKey: `gps_${corridor.slug}_${Date.now().toString(36)}`,
      name: req.file?.originalname || `GPS Probe Upload (${provenanceStatus})`,
      category: 'gps_probe',
      corridorId: corridor._id,
      status: obsDocs.length > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      provenanceMode: provenanceStatus === 'SYNTHETIC' ? 'SYNTHETIC_DEMO' : 'REAL_DATA',
      sourceUrlOrFile: req.file?.originalname || 'Direct CSV import',
      accessDate: new Date(),
      licence: 'User / Agency Supplied Mobility Data',
      attribution: req.actorName || 'Highway Safety Engineer',
      geographicalCoverage: corridor.name,
      completenessRatio: Math.min(1, obsDocs.length / Math.max(1, segments.length * 10)),
      recordCount: obsDocs.length,
      processingMethod: 'Turf.js point-to-segment snapping (<=45m) & outlier validation',
      knownLimitations: [
        `Rejected ${parsed.rejectedCount} of ${parsed.totalRows} rows (drift >45m, impossible speed, or duplicates).`
      ]
    });

    await AuditLog.create({
      eventType: 'SPEED_OBSERVATIONS_IMPORTED',
      actor: req.actorName || 'engineer',
      corridorId: corridor._id,
      summary: `Imported ${obsDocs.length} ${provenanceStatus} GPS speed observations (${parsed.rejectedCount} rejected) into ${corridor.name}`
    });

    let updatedCorridor = null;
    if (reanalyseAfterImport && obsDocs.length > 0) {
      const analysis = await executeCorridorAnalysis(corridor._id, {
        actor: req.actorName || 'engineer'
      });
      updatedCorridor = analysis.corridor;
    }

    res.status(201).json({
      success: true,
      totalRows: parsed.totalRows,
      acceptedCount: parsed.acceptedCount,
      rejectedCount: parsed.rejectedCount,
      rejectedSample: parsed.rejectedSample,
      provenanceStatus,
      reanalysed: Boolean(updatedCorridor),
      corridorSummary: updatedCorridor?.summaryCounts || null
    });
  } catch (err) {
    next(err);
  }
}

export async function importBuildings(req, res, next) {
  try {
    const corridorId = req.body.corridorId;
    const rawContent = req.file ? req.file.buffer.toString('utf-8') : req.body.content;
    const format =
      req.body.format ||
      (req.file?.originalname?.toLowerCase().endsWith('.csv') ? 'csv' : 'geojson');
    const sourceName = req.body.sourceName || 'Google Open Buildings / Overture Import';

    if (!corridorId || !rawContent) {
      return res.status(400).json({
        success: false,
        error: 'corridorId and GeoJSON/CSV building content are required.'
      });
    }

    const corridor = await Corridor.findById(corridorId);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const imported = parseExternalBuildingFootprints(rawContent, format, sourceName);
    const cache = corridor.spatialContextCache || {};
    const osmFeatures = cache.osmFeatures || {};
    const existingBuildings = osmFeatures.buildings || [];

    corridor.spatialContextCache = {
      ...cache,
      hasExternalBuildings: imported.length > 0,
      osmFeatures: {
        ...osmFeatures,
        buildings: [...existingBuildings, ...imported]
      }
    };
    corridor.markModified('spatialContextCache');
    await corridor.save();

    await DatasetSource.create({
      sourceKey: `buildings_${corridor.slug}_${Date.now().toString(36)}`,
      name: sourceName,
      category: 'buildings',
      corridorId: corridor._id,
      status: imported.length > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      provenanceMode: 'REAL_DATA',
      sourceUrlOrFile: req.file?.originalname || sourceName,
      accessDate: new Date(),
      licence: 'CC BY 4.0 / ODbL',
      attribution: sourceName,
      geographicalCoverage: corridor.name,
      completenessRatio: 0.85,
      recordCount: imported.length,
      processingMethod: 'Centroid extraction and roadside corridor frontage matching'
    });

    await AuditLog.create({
      eventType: 'EXTERNAL_BUILDINGS_IMPORTED',
      actor: req.actorName || 'engineer',
      corridorId: corridor._id,
      summary: `Imported ${imported.length} building footprints from ${sourceName} for ${corridor.name}`
    });

    const analysis = await executeCorridorAnalysis(corridor._id, {
      actor: req.actorName || 'engineer'
    });

    res.status(201).json({
      success: true,
      importedCount: imported.length,
      totalBuildingsNow: existingBuildings.length + imported.length,
      summaryCounts: analysis.summaryCounts
    });
  } catch (err) {
    next(err);
  }
}

export async function importTrafficAnchors(req, res, next) {
  try {
    const corridorId = req.body.corridorId;
    const rawContent = req.file ? req.file.buffer.toString('utf-8') : req.body.content;
    const format =
      req.body.format ||
      (req.file?.originalname?.toLowerCase().endsWith('.csv') ? 'csv' : 'json');

    if (!corridorId || !rawContent) {
      return res.status(400).json({
        success: false,
        error: 'corridorId and traffic anchor JSON/CSV content are required.'
      });
    }

    const corridor = await Corridor.findById(corridorId);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const anchors = parseTrafficVolumeAnchors(rawContent, format);
    const cache = corridor.spatialContextCache || {};
    const existing = cache.trafficAnchors || [];
    corridor.spatialContextCache = {
      ...cache,
      trafficAnchors: [...existing, ...anchors]
    };
    corridor.markModified('spatialContextCache');
    await corridor.save();

    await DatasetSource.create({
      sourceKey: `traffic_${corridor.slug}_${Date.now().toString(36)}`,
      name: 'FASTag / NHAI Toll-Plaza Traffic Anchors',
      category: 'traffic_volume',
      corridorId: corridor._id,
      status: anchors.length > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      provenanceMode: 'REAL_DATA',
      sourceUrlOrFile: req.file?.originalname || 'Imported Traffic Anchor Payload',
      accessDate: new Date(),
      licence: 'Official / Open Transport Data',
      attribution: 'NHAI / State Highway Traffic Census',
      geographicalCoverage: corridor.name,
      completenessRatio: anchors.length >= 2 ? 0.9 : 0.5,
      recordCount: anchors.length,
      processingMethod: 'Spatial anchor matching within 25km corridor radius'
    });

    const analysis = await executeCorridorAnalysis(corridor._id, {
      actor: req.actorName || 'engineer'
    });

    res.status(201).json({
      success: true,
      importedCount: anchors.length,
      anchors,
      evidenceTier: analysis.corridor.evidenceTier
    });
  } catch (err) {
    next(err);
  }
}

export async function importBlackspots(req, res, next) {
  try {
    const corridorId = req.body.corridorId;
    const rawContent = req.file ? req.file.buffer.toString('utf-8') : req.body.content;
    const format =
      req.body.format ||
      (req.file?.originalname?.toLowerCase().endsWith('.csv') ? 'csv' : 'json');

    if (!corridorId || !rawContent) {
      return res.status(400).json({
        success: false,
        error: 'corridorId and blackspot JSON/CSV content are required.'
      });
    }

    const corridor = await Corridor.findById(corridorId);
    if (!corridor) {
      return res.status(404).json({ success: false, error: 'Corridor not found' });
    }

    const blackspots = parseVerifiedBlackspots(rawContent, format);
    const cache = corridor.spatialContextCache || {};
    const existing = cache.blackspots || [];
    corridor.spatialContextCache = {
      ...cache,
      blackspots: [...existing, ...blackspots]
    };
    corridor.markModified('spatialContextCache');
    await corridor.save();

    await DatasetSource.create({
      sourceKey: `blackspots_${corridor.slug}_${Date.now().toString(36)}`,
      name: 'Verified Official Crash Blackspot Records',
      category: 'blackspots',
      corridorId: corridor._id,
      status: blackspots.length > 0 ? 'AVAILABLE' : 'UNAVAILABLE',
      provenanceMode: 'REAL_DATA',
      sourceUrlOrFile: req.file?.originalname || 'Imported Blackspot Record',
      accessDate: new Date(),
      licence: 'Official Road Safety Authority Record',
      attribution: 'State Police / MoRTH iRAD / PWD',
      geographicalCoverage: corridor.name,
      completenessRatio: blackspots.length > 0 ? 0.8 : 0,
      recordCount: blackspots.length,
      processingMethod: 'Verified coordinate overlay (never fabricated)'
    });

    res.status(201).json({
      success: true,
      importedCount: blackspots.length,
      blackspots
    });
  } catch (err) {
    next(err);
  }
}
