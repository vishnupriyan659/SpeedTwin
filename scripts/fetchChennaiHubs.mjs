import fs from 'fs';
import path from 'path';
import { env } from '../server/src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { CHENNAI_DEMO_HUBS } from '../server/src/services/chennai/chennaiLocations.js';
import { fetchDynamicRoadsNearPoint } from '../server/src/services/live/roadLookupService.js';

async function main() {
  const dbStatus = await connectDatabase();
  console.log(`[Chennai Pre-Fetch] DB connected (${dbStatus.mode})`);

  const cacheDir = path.join(env.ROOT_DIR, 'datasets', 'cached');
  if (!fs.existsSync(cacheDir)) {
    fs.mkdirSync(cacheDir, { recursive: true });
  }

  for (const hub of CHENNAI_DEMO_HUBS) {
    try {
      const bundle = await fetchDynamicRoadsNearPoint({
        latitude: hub.lat,
        longitude: hub.lng,
        radiusMetres: hub.radiusMetres,
        forceRefresh: true
      });
      const outPath = path.join(cacheDir, `${hub.cacheKey}.osm.json`);
      fs.writeFileSync(
        outPath,
        JSON.stringify(
          {
            hubId: hub.id,
            hubName: hub.name,
            retrievedAt: bundle.retrievedAt,
            sourceEndpoint: bundle.sourceEndpoint,
            attribution: bundle.attribution,
            provenanceMode: bundle.provenanceMode,
            bbox: bundle.bbox,
            rawElementCount: bundle.rawElementCount,
            roads: bundle.roads,
            osmFeatures: bundle.osmFeatures
          },
          null,
          2
        ),
        'utf-8'
      );
      const sigCount = bundle.osmFeatures?.trafficSignals?.length || 0;
      const schoolCount = bundle.osmFeatures?.schools?.length || 0;
      console.log(
        `[Chennai] ${hub.name}: ${bundle.roads?.length || 0} roads, ${sigCount} traffic signals, ${schoolCount} schools (${bundle.provenanceMode})`
      );
      // Respect Overpass public API polite delay between requests
      await new Promise((r) => setTimeout(r, 1200));
    } catch (err) {
      console.error(`[Chennai] Failed ${hub.name}:`, err.message);
    }
  }

  await disconnectDatabase();
}

main();
