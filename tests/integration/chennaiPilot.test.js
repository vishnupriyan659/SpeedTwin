import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { connectDatabase, disconnectDatabase } from '../../server/src/config/database.js';
import { TrafficObservation, ChennaiIncident } from '../../server/src/models/index.js';
import { classifyCongestionLevel } from '../../server/src/services/chennai/trafficProviderService.js';
import { evaluateUpcomingRoadHazards } from '../../server/src/services/live/hazardAlertService.js';

describe('SpeedTwin v8 Chennai City Pilot Integration & Validation Suite', () => {
  let app;

  beforeAll(async () => {
    await connectDatabase({ forceMemory: true });
    app = createApp();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  it('classifies TomTom congestion bands cleanly and defaults to GREY when speed data is missing', () => {
    expect(classifyCongestionLevel(45, 50).level).toBe('GREEN');
    expect(classifyCongestionLevel(32, 50).level).toBe('YELLOW');
    expect(classifyCongestionLevel(22, 50).level).toBe('ORANGE');
    expect(classifyCongestionLevel(12, 50).level).toBe('RED');
    expect(classifyCongestionLevel(40, 50, true).level).toBe('RED');
    expect(classifyCongestionLevel(null, 50).level).toBe('GREY');
  });

  it('loads real cached Anna Salai road network, 8 hubs, mapped OSM signals, and genuine statistics', async () => {
    const res = await request(app).get('/api/chennai/viewport?hub=anna-salai');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.hubs.length).toBe(8);
    expect(res.body.layers.roads.length).toBeGreaterThan(200);
    expect(res.body.layers.trafficSignals.length).toBeGreaterThan(10);
    expect(res.body.statistics.mappedRoads).toBe(res.body.layers.roads.length);
    expect(res.body.statistics.mappedTrafficSignals).toBe(res.body.layers.trafficSignals.length);
    expect(res.body.signalFeedStatus.status).toBe('LIVE_SIGNAL_STATUS_UNAVAILABLE');
  });

  it('inspects a mapped Chennai traffic signal with honest LIVE_SIGNAL_STATUS_UNAVAILABLE notice', async () => {
    const vp = await request(app).get('/api/chennai/viewport?hub=guindy');
    const signal = vp.body.layers.trafficSignals[0];
    expect(signal).toBeTruthy();

    const realInspect = await request(app).post('/api/chennai/inspect-signal').send({
      signal,
      roads: vp.body.layers.roads.slice(0, 60),
      osmFeatures: vp.body.layers,
      simulatePhaseDemo: false
    });
    expect(realInspect.status).toBe(200);
    expect(realInspect.body.signal.signalTiming.status).toBe('LIVE_SIGNAL_STATUS_UNAVAILABLE');
    expect(realInspect.body.signal.signalTiming.currentPhase).toBeNull();
    expect(realInspect.body.signal.simulatedDemoPhase).toBeNull();

    const simInspect = await request(app).post('/api/chennai/inspect-signal').send({
      signal,
      roads: vp.body.layers.roads.slice(0, 60),
      osmFeatures: vp.body.layers,
      simulatePhaseDemo: true
    });
    expect(simInspect.status).toBe(200);
    expect(simInspect.body.signal.simulatedDemoPhase.isSimulatedDemo).toBe(true);
    expect(simInspect.body.signal.simulatedDemoPhase.banner).toContain('NOT REAL CHENNAI SIGNAL TIMING');
  });

  it('inspects any clicked Chennai road and submits unverified crowdsourced incident cleanly', async () => {
    const vp = await request(app).get('/api/chennai/viewport?hub=t-nagar');
    const road = vp.body.layers.roads.find((r) => r.highwayName) || vp.body.layers.roads[0];
    expect(road).toBeTruthy();

    const inspectRes = await request(app).post('/api/chennai/inspect-road').send({
      road,
      osmFeatures: vp.body.layers
    });
    expect(inspectRes.status).toBe(200);
    expect(inspectRes.body.assessment.highwayName).toBeTruthy();
    expect(inspectRes.body.assessment.benchmark.candidateBenchmarkKmh).toBeGreaterThan(0);
    expect(['MONITORED_LIVE_FLOW', 'NO_FLOW_DATA_AT_ROAD']).toContain(inspectRes.body.coverageStatus);

    const invalidTile = await request(app).get('/api/chennai/traffic-tile/relative0/99/0/0.png');
    expect(invalidTile.status).toBe(204);

    const mid = road.geometry.coordinates[0];
    const incRes = await request(app)
      .post('/api/chennai/incidents')
      .set('x-speedtwin-session', 'anon-chennai-test-session')
      .send({
        incidentType: 'ROADWORKS',
        title: 'Stormwater drain excavation lane narrowing',
        roadName: road.highwayName,
        latitude: mid[1],
        longitude: mid[0],
        severity: 'MODERATE'
      });
    expect(incRes.status).toBe(201);
    expect(incRes.body.incident.sourceType).toBe('CROWDSOURCED_USER');
    expect(incRes.body.incident.verificationStatus).toBe('UNVERIFIED_USER_REPORT');

    await ChennaiIncident.deleteOne({ _id: incRes.body.incident._id });
  });

  it('keeps speed validation NOT_EVALUATED below threshold and calculates exact MAE/RMSE on >=10 held-out flow points', async () => {
    await TrafficObservation.deleteMany({});
    const emptyVal = await request(app).get('/api/chennai/speed-validation');
    expect(emptyVal.status).toBe(200);
    expect(emptyVal.body.validation.status).toBe('NOT_EVALUATED');
    expect(emptyVal.body.validation.maeKmh).toBeNull();

    const docs = Array.from({ length: 10 }, (_, i) => ({
      provider: 'TOMTOM_TRAFFIC_FLOW_V4',
      roadKey: `way/test-${i}`,
      roadName: `Anna Salai Segment ${i}`,
      coordinates: { type: 'Point', coordinates: [80.252, 13.056] },
      currentSpeedKmh: 36,
      freeFlowSpeedKmh: 50,
      predictedOperatingSpeedKmh: 40,
      holdoutSplit: 'HELD_OUT_VALIDATION',
      expiresAt: new Date(Date.now() + 3600 * 1000)
    }));
    await TrafficObservation.insertMany(docs);

    const evalRes = await request(app).get('/api/chennai/speed-validation');
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.validation.status).toBe('EVALUATED_WITH_PROVIDER_FLOW_HOLDOUT');
    expect(evalRes.body.validation.maeKmh).toBe(4);
    expect(evalRes.body.validation.rmseKmh).toBe(4);
    await TrafficObservation.deleteMany({});
  });

  it('alerts drivers ahead of mapped Chennai traffic signals, speed breakers, and incidents', () => {
    const hazards = evaluateUpcomingRoadHazards({
      position: [80.252, 13.056],
      headingDeg: 0, // Northbound
      osmFeatures: {
        trafficSignals: [{ osmId: 'node/sig1', name: 'Gemini Signal', coordinates: [80.252, 13.0575] }],
        speedBreakers: [{ osmId: 'node/sb1', kind: 'bump', coordinates: [80.252, 13.057] }]
      },
      incidents: [
        {
          incidentKey: 'inc-1',
          incidentType: 'ROADWORKS',
          verificationStatus: 'PROVIDER_REPORTED',
          severity: 'MAJOR',
          title: 'Metro barricade',
          location: { type: 'Point', coordinates: [80.252, 13.058] }
        }
      ],
      lookAheadMetres: 400
    });
    const types = hazards.alerts.map((a) => a.alertType);
    expect(types).toContain('TRAFFIC_SIGNAL');
    expect(types).toContain('SPEED_BREAKER');
    expect(types).toContain('REPORTED_INCIDENT');
  });
});
