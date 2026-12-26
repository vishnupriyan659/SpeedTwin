import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { createApp } from '../../server/src/app.js';
import { seedDemoCorridors } from '../../scripts/seedDemoCorridors.mjs';
import { ScientificEvidenceObservation } from '../../server/src/models/index.js';

describe('SpeedTwin V11 Phase 4 — Offline Package, Licensing, Secure Sync & Benchmark Integration', () => {
  let app;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    app = createApp();
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('serves corridor offline package estimate & full SHA-256 verified ODbL 1.0 pack for NH-332 and SH-58', async () => {
    const est = await request(app).get('/api/v11/offline/packages/corridor/nh-332-koliyanur-valavanur?estimateOnly=true');
    expect(est.status).toBe(200);
    expect(est.body.offlinePack.estimateOnly).toBe(true);
    expect(est.body.offlinePack.estimatedSizeBytes).toBeGreaterThan(2000);

    const full = await request(app).get('/api/v11/offline/packages/corridor/nh-332-koliyanur-valavanur');
    expect(full.status).toBe(200);
    const pack = full.body.offlinePack;
    expect(pack.packageVersion).toBe('SpeedTwin-V11-OfflinePack-1.0');
    expect(pack.schemaVersion).toBe('SpeedTwin-V11-OfflinePack-2.0');
    expect(pack.integrityChecksum).toMatch(/^[a-f0-9]{64}$/);
    expect(pack.safetySegments.length).toBeGreaterThan(10);
    expect(pack.excludedThirdPartyData).toContain('TOMTOM_LIVE_PROBE_SPEEDS');

    // Verify valid package passes and tampered package returns 422
    const verOk = await request(app).post('/api/v11/offline/packages/verify').send({ offlinePack: pack });
    expect(verOk.status).toBe(200);
    expect(verOk.body.verification.status).toBe('VERIFIED_READY');

    const verBad = await request(app)
      .post('/api/v11/offline/packages/verify')
      .send({ offlinePack: { ...pack, hazards: [] } });
    expect(verBad.status).toBe(422);
    expect(verBad.body.verification.status).toBe('CORRUPTED');

    // Licensing matrix & benchmark endpoints
    const lic = await request(app).get('/api/v11/offline/licensing-matrix');
    expect(lic.status).toBe(200);
    expect(lic.body.providers.length).toBeGreaterThanOrEqual(7);

    const bench = await request(app).get('/api/v11/offline/benchmark?devCount=5&regCount=4&holdoutCount=5');
    expect(bench.status).toBe(200);
    expect(bench.body.benchmark.onlineVsOfflineParity.parityPct).toBe(100);
  }, 60000);

  it('enforces idempotency, consent, user ownership, expired-JWT rejection, demo quarantine, and reviewer-approved conflict preservation on offline sync', async () => {
    // 1. Seed a reviewer-approved VERIFIED observation to test conflict preservation
    await ScientificEvidenceObservation.create({
      observationId: 'OBS-VERIFIED-CONFLICT-BASE',
      dedupeHash: 'seed-verified-conflict-hash-1',
      corridorCode: 'NH-332',
      stableSegmentCode: 'NH332-010',
      domain: 'SPEED_INTELLIGENCE',
      observationType: 'POSTED_SPEED_LIMIT',
      location: { type: 'Point', coordinates: [79.52, 11.93] },
      latitude: 11.93,
      longitude: 79.52,
      observedAt: new Date('2026-12-20T09:00:00Z'),
      measurementValue: 50,
      measurementUnit: 'km/h',
      evidenceCategory: 'VERIFIED_FIELD_OBSERVATION',
      verificationStatus: 'VERIFIED',
      reviewerIdentity: 'Senior Safety Engineer',
      dataSource: 'FIELD_VERIFIED_SIGN'
    });

    // 2. Expired/invalid Bearer JWT must return 401 AUTH_EXPIRED
    const expiredRes = await request(app)
      .post('/api/v11/offline/sync/observations')
      .set('Authorization', 'Bearer invalid.expired.jwt')
      .send({
        ownerUserId: 'user-a',
        observations: [{ clientObservationId: 'obs-exp-1', latitude: 11.93, longitude: 79.52, consentGranted: true }]
      });
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.code).toBe('AUTH_EXPIRED');

    // 3. Batch sync containing: valid obs, conflict obs, missing consent, cross-user mismatch, and isolated demo obs
    const batch = {
      ownerUserId: 'user-a',
      deviceQueueId: 'test-device-1',
      observations: [
        {
          clientObservationId: 'obs-valid-001',
          ownerUserId: 'user-a',
          corridorCode: 'NH-332',
          stableSegmentCode: 'NH332-004',
          domain: 'SIGN_AUDIT',
          observationType: 'ROAD_SIGN_INSPECTION',
          latitude: 11.9301,
          longitude: 79.512,
          observedAt: '2026-12-22T10:10:00Z',
          measurementValue: 40,
          measurementUnit: 'km/h',
          consentGranted: true,
          notes: 'School zone warning sign visible'
        },
        {
          clientObservationId: 'obs-conflict-002',
          ownerUserId: 'user-a',
          corridorCode: 'NH-332',
          stableSegmentCode: 'NH332-010',
          domain: 'SPEED_INTELLIGENCE',
          observationType: 'POSTED_SPEED_LIMIT',
          latitude: 11.9302,
          longitude: 79.5201,
          observedAt: '2026-12-22T10:15:00Z',
          measurementValue: 60, // Conflicts with verified 50 km/h!
          measurementUnit: 'km/h',
          consentGranted: true,
          notes: 'Conflicting posted sign report'
        },
        {
          clientObservationId: 'obs-noconsent-003',
          ownerUserId: 'user-a',
          latitude: 11.93,
          longitude: 79.52,
          consentGranted: false
        },
        {
          clientObservationId: 'obs-wrongowner-004',
          ownerUserId: 'user-b',
          latitude: 11.93,
          longitude: 79.52,
          consentGranted: true
        },
        {
          clientObservationId: 'obs-demo-005',
          ownerUserId: 'user-a',
          corridorCode: 'NH-332',
          stableSegmentCode: 'NH332-005',
          domain: 'SIGN_AUDIT',
          observationType: 'ROAD_SIGN_INSPECTION',
          latitude: 11.9305,
          longitude: 79.515,
          observedAt: '2026-12-22T10:20:00Z',
          measurementValue: 30,
          measurementUnit: 'km/h',
          consentGranted: true,
          isSimulatedDemo: true
        }
      ]
    };

    const sync1 = await request(app).post('/api/v11/offline/sync/observations').send(batch);
    expect(sync1.status).toBe(200);
    expect(sync1.body.sync.syncedCount).toBe(2); // obs-valid-001 + obs-demo-005
    expect(sync1.body.sync.conflictCount).toBe(1); // obs-conflict-002
    expect(sync1.body.sync.failedCount).toBe(2); // noconsent + wrongowner

    const conflictItem = sync1.body.sync.results.find((r) => r.clientObservationId === 'obs-conflict-002');
    expect(conflictItem.syncStatus).toBe('CONFLICT_DETECTED');
    expect(conflictItem.originalVerifiedRecordPreserved).toBe(true);

    // Verify original reviewer-approved record was NEVER overwritten!
    const origVerified = await ScientificEvidenceObservation.findOne({ observationId: 'OBS-VERIFIED-CONFLICT-BASE' }).lean();
    expect(origVerified.measurementValue).toBe(50);
    expect(origVerified.verificationStatus).toBe('VERIFIED');

    // Verify demo observation is strictly quarantined from empirical eligibility
    const demoDoc = await ScientificEvidenceObservation.findOne({ 'structuredPayload.clientObservationId': 'obs-demo-005' }).lean();
    expect(demoDoc.evidenceCategory).toBe('DEMONSTRATION_FIXTURE');
    expect(demoDoc.isEmpiricalEligible).toBe(false);

    // 4. Retry exact same valid observation -> MUST be idempotent (0 new duplicates)
    const retry = await request(app)
      .post('/api/v11/offline/sync/observations')
      .send({ ownerUserId: 'user-a', observations: [batch.observations[0]] });
    expect(retry.status).toBe(200);
    expect(retry.body.sync.duplicateCount).toBe(1);
    expect(retry.body.sync.syncedCount).toBe(0);
  });
});
