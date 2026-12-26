import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { seedDemoCorridors } from './seedDemoCorridors.mjs';
import { syncAndListDatasetRegistry } from '../server/src/services/v11/datasetRegistryService.js';
import { runAllPhase2ScientificExperiments } from '../server/src/services/v11/phase2ExperimentsService.js';

/**
 * SpeedTwin V11 Phase 2 — Reproducible Isolated Scientific Experiment Runner
 *
 * Always executes against an ephemeral isolated in-memory MongoDB (`forceMemory: true`)
 * seeded from cached real OpenStreetMap snapshots — NEVER touches production MongoDB Atlas!
 *
 * Usage:
 *   node scripts/runPhase2Experiments.mjs
 *   node scripts/runPhase2Experiments.mjs --experiment=EXP-01
 *   node scripts/runPhase2Experiments.mjs --out=docs/phase2-experiments-output.json
 */

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const expArg = process.argv.find((a) => a.startsWith('--experiment='));
  const expFilter = expArg ? expArg.slice('--experiment='.length).toUpperCase() : null;
  const outArg = process.argv.find((a) => a.startsWith('--out='));
  const outPath = outArg ? outArg.slice('--out='.length) : null;

  (async () => {
    await connectDatabase({ forceMemory: true });
    await seedDemoCorridors({ skipDbConnect: true });
    const registry = await syncAndListDatasetRegistry();
    const run = await runAllPhase2ScientificExperiments({ seed: 2027 });
    await disconnectDatabase();

    const output = expFilter
      ? {
          executedAt: run.executedAt,
          seed: run.seed,
          experiment: run.experiments.find((e) => e.experimentId === expFilter) || null
        }
      : {
          datasetRegistrySummary: {
            totalDatasets: registry.totalDatasets,
            downloadedLocallyCount: registry.downloadedLocallyCount,
            byClassification: registry.byClassification
          },
          ...run
        };

    const json = JSON.stringify(output, null, 2);
    if (outPath) {
      const resolved = path.resolve(process.cwd(), outPath);
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
      fs.writeFileSync(resolved, json, 'utf8');
      console.log(`[Phase2Experiments] Results written to ${resolved}`);
    } else {
      console.log(json);
    }
    process.exit(0);
  })().catch(async (err) => {
    console.error('[Phase2Experiments] Failed:', err.message);
    await disconnectDatabase().catch(() => {});
    process.exit(1);
  });
}
