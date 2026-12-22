import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { Corridor, RoadSegment, ScientificEvidenceObservation } from '../../server/src/models/index.js';

describe('SpeedTwin V11 Phase 2 — Real-World Dataset Registry, Enrichment, Crashes, Planner & 8 Experiments Integration Suite', () => {
  let app;
  let engineerToken;
  let nh332;
  let nh332Seg0;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    app = createApp();

    nh332 = await Corridor.findOne({ slug: 'nh332-koliyanur-valavanur-tn' }).lean();
    nh332Seg0 = await RoadSegment.findOne({ corridorId: nh332._id }).sort({ sequenceIndex: 1 }).lean();

    const bootstrapKey = process.env.ADMIN_BOOTSTRAP_KEY || 'speedtwin-local-bootstrap-dev';
    const reg = await request(app)
      .post('/api/auth/register')
      .set('x-speedtwin-admin-key', bootstrapKey)
      .send({
        name: 'Phase 2 Data Engineer',
        email: 'phase2-eng@speedtwin.test',
        password: 'TestPassword!123',
        role: 'engineer'
      });
    engineerToken = reg.body.token;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('registers datasets with SHA-256 checksums, blocks restricted imports, and executes dry-run -> import -> rollback cleanly', async () => {
    const regRes = await request(app).get('/api/v11/phase2/datasets');
    expect(regRes.status).toBe(200);
    expect(regRes.body.data.totalDatasets).toBeGreaterThanOrEqual(15);
    expect(regRes.body.data.downloadedLocallyCount).toBeGreaterThanOrEqual(8);

    // Blocked dataset (REQUIRES_PERMISSION) cannot be imported
    const blocked = await request(app)
      .post('/api/v11/phase2/datasets/import')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({
        datasetId: 'DS-IRAD-EDAR-TN-POLICE',
        dryRun: true,
        records: [{ domain: 'ROAD_AUDIT', observationType: 'ROAD_GEOMETRY_SURVEY', latitude: 11.92, longitude: 79.54, observedAt: '2026-12-20T10:00:00Z' }]
      });
    expect(blocked.status).toBe(400);

    const sampleRows = [
      {
        domain: 'ROAD_AUDIT',
        observationType: 'ROAD_GEOMETRY_SURVEY',
        corridorId: String(nh332._id),
        stableSegmentCode: nh332Seg0.segmentCode,
        latitude: nh332Seg0.centroid.coordinates[1],
        longitude: nh332Seg0.centroid.coordinates[0],
        observedAt: '2026-12-20T10:00:00Z',
        measurementValue: 7.2,
        measurementUnit: 'm',
        evidenceCategory: 'UNVERIFIED_FIELD_OBSERVATION'
      },
      // Exact duplicate in batch
      {
        domain: 'ROAD_AUDIT',
        observationType: 'ROAD_GEOMETRY_SURVEY',
        corridorId: String(nh332._id),
        stableSegmentCode: nh332Seg0.segmentCode,
        latitude: nh332Seg0.centroid.coordinates[1],
        longitude: nh332Seg0.centroid.coordinates[0],
        observedAt: '2026-12-20T10:00:00Z',
        measurementValue: 7.2,
        measurementUnit: 'm',
        evidenceCategory: 'UNVERIFIED_FIELD_OBSERVATION'
      }
    ];

    // 1. Dry-run writes 0 observations
    const dryRes = await request(app)
      .post('/api/v11/phase2/datasets/import')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ datasetId: 'DS-OSM-V06-ENRICH-NH332', dryRun: true, records: sampleRows });
    expect(dryRes.status).toBe(200);
    expect(dryRes.body.data.dryRun).toBe(true);
    expect(dryRes.body.data.validSchemaCount).toBe(1);
    expect(dryRes.body.data.duplicateCount).toBe(1);
    expect(dryRes.body.data.importedCount).toBe(0);
    expect(await ScientificEvidenceObservation.countDocuments()).toBe(0);

    // 2. Real staged import writes 1 observation and returns rollback token
    const realRes = await request(app)
      .post('/api/v11/phase2/datasets/import')
      .set('Authorization', `Bearer ${engineerToken}`)
      .send({ datasetId: 'DS-OSM-V06-ENRICH-NH332', dryRun: false, records: sampleRows });
    expect(realRes.status).toBe(201);
    expect(realRes.body.data.importedCount).toBe(1);
    expect(realRes.body.data.rollbackSupported).toBe(true);
    expect(await ScientificEvidenceObservation.countDocuments()).toBe(1);

    // 3. Rollback removes the imported record cleanly
    const rbRes = await request(app)
      .post(`/api/v11/phase2/datasets/rollback/${realRes.body.data.importToken}`)
      .set('Authorization', `Bearer ${engineerToken}`);
    expect(rbRes.status).toBe(200);
    expect(rbRes.body.data.deletedCount).toBe(1);
    expect(await ScientificEvidenceObservation.countDocuments()).toBe(0);
  });

  it('runs 182-segment rural road enrichment without fabricating missing attributes and keeps crash intelligence strictly honest', async () => {
    const enrichRes = await request(app).get('/api/v11/phase2/enrichment/coverage');
    expect(enrichRes.status).toBe(200);
    expect(enrichRes.body.data.totals.totalSegments).toBe(182);
    expect(enrichRes.body.data.totals.enrichedSegmentsCount).toBeGreaterThan(0);
    // Operating speeds MUST remain 0% from OSM (never fabricated!)
    const opSpdRow = enrichRes.body.data.combinedAttributeCoverage.find((a) => a.attribute === 'operatingSpeedKmh');
    expect(opSpdRow.afterCount).toBe(0);

    // Crash intelligence: insert a DISTRICT_AGGREGATE_ONLY record and verify it is NOT allocated to segments
    await request(app).post('/api/v11/validation/observations').send({
      domain: 'ROAD_AUDIT',
      observationType: 'HISTORICAL_CRASH_REFERENCE',
      corridorId: String(nh332._id),
      stableSegmentCode: nh332Seg0.segmentCode,
      latitude: nh332Seg0.centroid.coordinates[1],
      longitude: nh332Seg0.centroid.coordinates[0],
      observedAt: '2025-05-01T10:00:00Z',
      evidenceCategory: 'AUTHORITATIVE_DATA',
      dataSource: 'MORTH_DISTRICT_AGGREGATE',
      structuredPayload: { locationPrecision: 'DISTRICT_AGGREGATE_ONLY', severity: 'FATAL' }
    });

    const crashRes = await request(app).get('/api/v11/phase2/crashes/intelligence');
    expect(crashRes.status).toBe(200);
    expect(crashRes.body.data.totals.segmentLevelVerifiedCrashes).toBe(0);
    expect(crashRes.body.data.totals.rejectedDistrictAggregateFromSegmentAllocation).toBe(1);
    expect(crashRes.body.data.contextualStateEvidence.evidenceCategory).toBe('CONTEXTUAL_EVIDENCE_ONLY');

    // Historical weather & NightSight checklist
    const weatherRes = await request(app).get('/api/v11/phase2/weather/historical');
    expect(weatherRes.status).toBe(200);
    expect(weatherRes.body.data.available).toBe(true);
    expect(weatherRes.body.data.corridors.length).toBe(2);
  });

  it('serves inspection planner JSON & CSV, CIT template, mobile offline sync (idempotent + pending review), all 8 experiments & academic demo', async () => {
    const planJson = await request(app).get('/api/v11/phase2/inspection-planner?budgetMinutes=240&maxSites=15');
    expect(planJson.status).toBe(200);
    expect(planJson.body.data.totalSegmentsEvaluated).toBe(182);
    expect(planJson.body.data.rankedItinerary.length).toBe(15);
    expect(planJson.body.data.baselineComparison.clusteredEvidenceGapPriority.sitesCovered).toBeGreaterThan(0);

    const planCsv = await request(app).get('/api/v11/phase2/inspection-planner?format=csv');
    expect(planCsv.status).toBe(200);
    expect(planCsv.text).toContain('inspectionPriorityScore');

    const citTpl = await request(app).get('/api/v11/phase2/field/cit-template.csv');
    expect(citTpl.status).toBe(200);
    expect(citTpl.text).toContain('CIT_KUNDRATHUR_STUDENT_PILOT');

    // Offline mobile sync: first sync accepts 1, second identical sync detects duplicate, stays PENDING_REVIEW
    const offlinePayload = {
      deviceQueueId: 'android-field-01',
      pilotScope: 'CIT_KUNDRATHUR_STUDENT_PILOT',
      observations: [
        {
          clientLocalId: 'cit-local-1',
          domain: 'ROAD_AUDIT',
          observationType: 'SCHOOL_ZONE_VERIFICATION',
          corridorCode: 'CIT-KUNDRATHUR',
          latitude: 12.9715,
          longitude: 80.0431,
          observedAt: '2026-12-20T11:00:00Z',
          measurementValue: 1,
          measurementUnit: 'count',
          consentGranted: true
        }
      ]
    };
    const sync1 = await request(app).post('/api/v11/phase2/field/offline-sync').send(offlinePayload);
    expect(sync1.status).toBe(201);
    expect(sync1.body.data.syncedCount).toBe(1);
    expect(sync1.body.data.synced[0].verificationStatus).toBe('PENDING_REVIEW');
    expect(sync1.body.data.synced[0].isEmpiricalEligible).toBe(false);

    const sync2 = await request(app).post('/api/v11/phase2/field/offline-sync').send(offlinePayload);
    expect(sync2.status).toBe(201);
    expect(sync2.body.data.syncedCount).toBe(0);
    expect(sync2.body.data.duplicateCount).toBe(1);

    // All 8 scientific experiments
    const expRes = await request(app).get('/api/v11/phase2/experiments?seed=2027');
    expect(expRes.status).toBe(200);
    expect(expRes.body.data.experiments.length).toBe(8);
    expect(expRes.body.data.experiments.find((e) => e.experimentId === 'EXP-01').status).toBe('COMPLETED');
    expect(expRes.body.data.experiments.find((e) => e.experimentId === 'EXP-03').status).toBe('REQUIRES_FIELD_COLLECTION');
    expect(expRes.body.data.experiments.find((e) => e.experimentId === 'EXP-04').status).toBe('REQUIRES_FIELD_COLLECTION');

    // Academic demo mode strictly marked non-empirical
    const demoRes = await request(app).get('/api/v11/phase2/academic-demo');
    expect(demoRes.status).toBe(200);
    expect(demoRes.body.data.isEmpiricalEligible).toBe(false);
    expect(demoRes.body.data.controlledSyntheticScenarios.every((s) => s.isEmpiricalEligible === false)).toBe(true);
  }, 60000);
});
