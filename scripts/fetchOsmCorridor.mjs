import fs from 'fs';
import path from 'path';
import { fetchOverpassBbox, stitchCorridorCenterline } from '../server/src/services/dataAdapters/osmAdapter.js';
import { env } from '../server/src/config/env.js';

const CANDIDATE_CORRIDORS = [
  {
    cacheKey: 'tn_sh58_chengalpattu_thirukazhukundram',
    name: 'SH-58 Chengalpattu – Thirukazhukundram Rural Highway Corridor',
    highwayRef: 'SH-58',
    stateRegion: 'Chengalpattu District, Tamil Nadu',
    bbox: [79.995, 12.615, 80.068, 12.680],
    highwayRegex: 'primary|secondary|trunk'
  },
  {
    cacheKey: 'tn_nh36_koliyanur_valavanur',
    name: 'NH-36 Koliyanur – Valavanur Rural-Village Highway Corridor',
    highwayRef: 'NH-36',
    stateRegion: 'Villupuram District, Tamil Nadu',
    bbox: [79.500, 11.900, 79.575, 11.945],
    highwayRegex: 'trunk|primary|secondary'
  }
];

async function main() {
  const report = [];
  for (const cand of CANDIDATE_CORRIDORS) {
    console.log(`Auditing OSM coverage for: ${cand.name}...`);
    try {
      const osmData = await fetchOverpassBbox(cand.bbox, {
        cacheKey: cand.cacheKey,
        forceRefresh: false,
        highwayRegex: cand.highwayRegex
      });
      const f = osmData.features;
      const stitched = stitchCorridorCenterline(f.primaryHighways, cand.highwayRef);
      const summary = {
        cacheKey: cand.cacheKey,
        name: cand.name,
        highwayRef: cand.highwayRef,
        stateRegion: cand.stateRegion,
        retrievedAt: osmData.retrievedAt,
        rawElements: osmData.rawElementCount,
        primaryHighwayWays: f.primaryHighways.length,
        stitchedVertexCount: stitched?.geometry?.coordinates?.length || 0,
        buildings: f.buildings.length,
        schools: f.schools.length,
        hospitals: f.hospitals.length,
        busStops: f.busStops.length,
        marketsAndShops: f.marketsAndShops.length,
        junctions: f.junctions.length,
        crossings: f.crossings.length
      };
      report.push(summary);
      console.log(' -> Coverage summary:', JSON.stringify(summary));
    } catch (err) {
      console.error(` -> Failed for ${cand.name}:`, err.message);
    }
  }

  const outPath = path.join(env.ROOT_DIR, 'datasets', 'cached', 'corridor_feasibility_audit.json');
  fs.writeFileSync(outPath, JSON.stringify({ auditedAt: new Date().toISOString(), corridors: report }, null, 2));
  console.log(`Saved corridor feasibility audit to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
