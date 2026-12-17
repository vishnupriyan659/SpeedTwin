import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import mongoose from 'mongoose';
import { GPSObservation } from '../../server/src/models/index.js';
import { computeCorridorComplianceAnalytics } from '../../server/src/services/v9/speedGuardService.js';

let app;
let corridorId;
let segments = [];

describe('SpeedTwin v9 Rural Pilot — Integration Suite (5 PS1 modules)', () => {
  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
    const seeded = await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });
    corridorId = String(seeded[0]._id);
    const bundle = await request(app).get(`/api/corridors/${corridorId}/map-bundle`);
    segments = bundle.body.segments;
  }, 120000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('reports v9 health and serves the cached real Villupuram rural network with alignment roles', async () => {
    const h = await request(app).get('/api/health');
    expect(h.body.version).toBe('v9.0.0');

    const net = await request(app).get('/api/v9/rural-pilot/network');
    expect(net.status).toBe(200);
    if (net.body.available) {
      expect(net.body.totalMappedRoadsInBbox).toBeGreaterThan(100);
      expect(net.body.alignmentRoleLengthsKm.CURRENT_NH332_4LANE_BYPASS).toBeGreaterThan(0);
      expect(net.body.alignmentRoleLengthsKm.BYPASSED_OLD_HIGHWAY_SETTLEMENT).toBeGreaterThan(0);
      expect(net.body.attribution).toMatch(/OpenStreetMap/i);
    }
  });

  it('builds speed zones and transition zones from real seeded segments', async () => {
    const res = await request(app).get(`/api/v9/speed/zones/${corridorId}`);
    expect(res.status).toBe(200);
    expect(res.body.continuousSpeedZones.length).toBeGreaterThan(0);
    expect(res.body.continuousSpeedZones.length).toBeLessThan(segments.length);
    const covered = res.body.continuousSpeedZones.reduce((a, z) => a + z.segmentCodes.length, 0);
    expect(covered).toBe(segments.length);
  });

  it('creates a virtual checkpoint, computes average speed on a clean trace and rejects a gappy/deviating trace', async () => {
    const cp = await request(app)
      .post('/api/v9/speedguard/checkpoints')
      .send({
        corridorId,
        entrySegmentCode: segments[0].segmentCode,
        exitSegmentCode: segments[3].segmentCode,
        verifiedLimitOverrideKmh: 60
      });
    expect(cp.status).toBe(201);
    const route = cp.body.checkpoint.routeGeometry.coordinates;
    const dist = cp.body.checkpoint.sectionDistanceMetres;
    const t0 = Date.now() - 120000;
    const elapsedSec = 24;
    const step = elapsedSec / (route.length - 1);
    const cleanTrace = route.map((c, i) => ({
      longitude: c[0],
      latitude: c[1],
      timestamp: t0 + Math.round(i * step * 1000),
      accuracyMetres: 8
    }));

    const ok = await request(app)
      .post(`/api/v9/speedguard/checkpoints/${cp.body.checkpoint._id}/evaluate`)
      .send({ journeyId: 'jrn-clean', gpsPoints: cleanTrace, provenanceMode: 'SYNTHETIC_DEMO' });
    expect(ok.status).toBe(200);
    expect(ok.body.observation.qualityValidation.validForAnalytics).toBe(true);
    const expectedKmh = Math.round(((dist / ((cleanTrace.at(-1).timestamp - cleanTrace[0].timestamp) / 1000)) * 3.6) * 10) / 10;
    expect(ok.body.observation.averageSpeedKmh).toBeCloseTo(expectedKmh, 1);

    const badTrace = [
      { ...cleanTrace[0] },
      { longitude: route[0][0] + 0.01, latitude: route[0][1] + 0.01, timestamp: cleanTrace[0].timestamp + 60000, accuracyMetres: 90 }
    ];
    const bad = await request(app)
      .post(`/api/v9/speedguard/checkpoints/${cp.body.checkpoint._id}/evaluate`)
      .send({ journeyId: 'jrn-bad', gpsPoints: badTrace, provenanceMode: 'SYNTHETIC_DEMO' });
    expect(bad.body.observation.complianceStatus).toBe('REJECTED_QUALITY_GATE');
    const flags = bad.body.observation.qualityValidation.rejectionFlags;
    expect(flags).toContain('EXCESSIVE_GPS_GAP');
    expect(flags).toContain('INADEQUATE_LOCATION_ACCURACY');
  });

  it('deduplicates many pings from one journey into one independent journey and stays INSUFFICIENT below 3 journeys', async () => {
    const seg = segments[5];
    const singleJourneyId = new mongoose.Types.ObjectId();
    const docs = Array.from({ length: 20 }, (_, i) => ({
      journeyId: singleJourneyId,
      anonymousSessionId: 'anon-test',
      timestamp: new Date(Date.now() - i * 1000),
      location: { type: 'Point', coordinates: seg.centroid.coordinates },
      accuracyMetres: 6,
      speedKmh: 70 + (i % 3),
      measurementSource: 'DEVICE_GPS',
      matchedSegmentCode: seg.segmentCode,
      provenanceMode: 'REAL_GPS',
      qualityStatus: 'VALID'
    }));
    await GPSObservation.insertMany(docs);
    const inserted = await GPSObservation.countDocuments({ journeyId: singleJourneyId });
    expect(inserted).toBe(20);

    const analytics = await computeCorridorComplianceAnalytics(corridorId);
    const cell = analytics.segmentHeatmap.find((h) => h.segmentCode === seg.segmentCode);
    expect(cell.independentJourneyCount).toBe(1);
    expect(cell.sufficientCoverage).toBe(false);
    expect(cell.displayState).toBe('INSUFFICIENT_DATA_NEUTRAL');
    expect(analytics.v85ObservedSpeedKmh).toBeNull();
    await GPSObservation.deleteMany({ journeyId: singleJourneyId });
  });

  it('optimises enforcement beats within team limits and reports 3 baselines', async () => {
    const res = await request(app)
      .post('/api/v9/speedguard/enforcement-optimise')
      .send({ corridorId, availableTeams: 3, availableHoursPerShift: 6 });
    expect(res.status).toBe(200);
    expect(res.body.proposed.allocations.length).toBeLessThanOrEqual(3);
    const b = res.body.plan.baselineComparisons;
    expect(b.speedGuardOptimal).toBeGreaterThanOrEqual(b.uniformAllocationBaseline);
    expect(b).toHaveProperty('highestObservedSpeedingBaseline');
    expect(b).toHaveProperty('highestInfrastructureRiskBaseline');
  });

  it('builds a licence-clean offline pack without third-party traffic tiles', async () => {
    const res = await request(app).get(`/api/v9/speedguard/offline-pack/${corridorId}`);
    expect(res.status).toBe(200);
    expect(res.body.offlinePack.segments.length).toBe(segments.length);
    expect(res.body.offlinePack.licenceNotice).toMatch(/No restricted third-party TomTom/i);
  });

  it('requires human verification before a sign updates posted limits; screens gaps honestly; exports PDF/CSV', async () => {
    const before = await request(app).get(`/api/v9/signaudit/gap-audit/${corridorId}`);
    expect(before.status).toBe(200);
    expect(before.body.labelSummary.SIGN_VERIFIED || 0).toBe(0);
    expect(before.body.labelSummary.POSSIBLE_SIGNAGE_GAP || 0).toBe(0); // no surveys -> cannot claim gaps

    const target = segments[2];
    const preDetail = await request(app).get(`/api/segments/${target._id}`);
    const postedBefore = preDetail.body.segment?.infrastructure?.postedSpeedKmh ?? null;
    const signValue = postedBefore === 35 ? 45 : 35;
    const ins = await request(app)
      .post('/api/v9/signaudit/inspect')
      .send({ corridorId, segmentId: target._id, signType: 'SPEED_LIMIT', observedValue: String(signValue), condition: 'FADED' });
    expect(ins.status).toBe(201);
    expect(ins.body.signObservation.verificationStatus).toBe('PENDING_HUMAN_VERIFICATION');
    expect(ins.body.signObservation.numericSpeedLimitKmh).toBe(signValue);

    // Unverified detection must NOT change the segment's posted limit
    const bundleBefore = await request(app).get(`/api/segments/${target._id}`);
    expect(bundleBefore.body.segment?.infrastructure?.postedSpeedKmh ?? null).toBe(postedBefore);

    const ver = await request(app).post(`/api/v9/signaudit/${ins.body.signObservation._id}/verify`).send({ action: 'verify', confirmedValue: String(signValue) });
    expect(ver.status).toBe(200);
    expect(ver.body.signObservation.verificationStatus).toBe('SIGN_VERIFIED');
    const after = await request(app).get(`/api/segments/${target._id}`);
    expect(after.body.segment.infrastructure.postedSpeedKmh).toBe(signValue);

    const inv = await request(app).get('/api/v9/signaudit/inventory').query({ corridorId });
    expect(inv.body.maintenanceTasks.length).toBeGreaterThan(0);

    const pdf = await request(app).get(`/api/v9/signaudit/export/${corridorId}/pdf`);
    expect(pdf.headers['content-type']).toContain('application/pdf');
    const csv = await request(app).get(`/api/v9/signaudit/export/${corridorId}/csv`);
    expect(csv.text).toContain('SegmentCode,AuditLabel');
    const ra = await request(app).get(`/api/v9/roadaudit/report/${corridorId}?format=csv`);
    expect(ra.text).toContain('AlignmentRole');
  });

  it('keeps sample-demo sign images isolated from real rural segments', async () => {
    const res = await request(app)
      .post('/api/v9/signaudit/inspect')
      .send({ isSampleDemo: true, segmentId: segments[0]._id, signType: 'STOP' });
    expect(res.status).toBe(201);
    expect(res.body.signObservation.isSampleDemo).toBe(true);
    expect(res.body.signObservation.segmentCode).toBeNull();
    const inv = await request(app).get('/api/v9/signaudit/inventory').query({ corridorId });
    expect(inv.body.signs.every((s) => !s.isSampleDemo)).toBe(true);
  });

  it('returns stopping distance via API and lighting defaults to unknown/inspection — never assumed unlit', async () => {
    const ssd = await request(app).post('/api/v9/nightsight/stopping-distance').send({ speedKmh: 60 });
    expect(ssd.body.stoppingDistance.totalStoppingDistanceM).toBeGreaterThan(70);

    const uni = await request(app).get(`/api/v9/segments/${segments[1]._id}/unified`).query({ probeTraffic: 'false', daylightScenario: 'NIGHTTIME' });
    expect(uni.status).toBe(200);
    const ls = uni.body.tabs?.nightVisibility?.lightingStatus;
    expect(['LIGHTING_UNKNOWN', 'LIGHTING_REQUIRES_INSPECTION', 'LIGHTING_CONFIRMED', 'UNLIT_CONFIRMED']).toContain(ls);
    expect(ls).not.toBe('UNLIT_CONFIRMED');
  }, 60000);

  it('imports authorised historical crashes, snaps to segments and never counts synthetic records', async () => {
    const seg = segments[4];
    const imp = await request(app)
      .post('/api/v9/crashes/import')
      .send({
        corridorId,
        records: [
          { latitude: seg.centroid.coordinates[1], longitude: seg.centroid.coordinates[0], reportedSeverity: 'FATAL' },
          { latitude: 'bad', longitude: 1 }
        ]
      });
    expect(imp.status).toBe(201);
    expect(imp.body.importedCount).toBe(1);
    const list = await request(app).get('/api/v9/crashes').query({ corridorId });
    expect(list.body.crashes[0].segmentCode).toBe(seg.segmentCode);
    expect(list.body.comparison.methodologicalNote).toMatch(/NOT proof/i);
  });

  it('runs scientific validation including the PS1 five-module matrix with NOT_EVALUATED field statuses', async () => {
    const val = await request(app).post('/api/validation/run').send({ corridorId });
    expect(val.status).toBe(201);
    const ps1 = val.body.validationResult.ps1FiveModuleValidation;
    expect(ps1).toBeTruthy();
    expect(ps1.speedGuard.alertDifferentiationPass).toBe(true);
    expect(ps1.nightSight.solarDayNightPass).toBe(true);
    expect(ps1.speedIntelligence.fieldReferenceStatus).toBe('NOT_EVALUATED');
    expect(ps1.signAuditAi.labelledFieldBenchmarkStatus).toBe('NOT_EVALUATED');
  }, 90000);
});
