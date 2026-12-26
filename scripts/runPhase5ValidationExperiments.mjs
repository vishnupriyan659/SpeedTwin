import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { seedDemoCorridors } from './seedDemoCorridors.mjs';
import {
  runPhase5AblationStudy,
  buildPhase5ValidationDashboard
} from '../server/src/services/v11/phase5AblationAndImpactService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const exportFlag = process.argv.includes('--export');

async function main() {
  console.log('=== SpeedTwin V11 Phase 5 — Reproducible Ablation, 5-Domain Validation & Impact Runner ===');
  await connectDatabase({ forceMemory: true });
  await seedDemoCorridors({ skipDbConnect: true });

  const [ablation, dashboard] = await Promise.all([
    runPhase5AblationStudy({ seed: 2027, stressDevCount: 20, stressRegCount: 10, stressHoldoutCount: 15 }),
    buildPhase5ValidationDashboard({ seed: 2027 })
  ]);

  const summary = {
    generatedAt: new Date().toISOString(),
    databaseMode: 'ISOLATED_IN_MEMORY_REPRODUCIBLE_SEED',
    ablationRuntimeMs: ablation.totalRuntimeMs,
    ablationConfigurationsCount: ablation.configurations.length,
    ablationConfigurations: ablation.configurations,
    negativeOrNuancedResults: ablation.negativeOrNuancedResults,
    dashboardCounts: dashboard.counts,
    fivePs1Domains: dashboard.fivePs1Domains,
    impactLevels: dashboard.impactFramework.levels.map((l) => ({ level: l.level, status: l.status, evidenceSource: l.evidenceSource }))
  };

  console.log(JSON.stringify(summary, null, 2));

  if (exportFlag) {
    const outDir = path.join(ROOT, 'datasets', 'demo');
    fs.mkdirSync(outDir, { recursive: true });
    const outPath = path.join(outDir, 'v11_phase5_ablation_and_validation_results.json');
    fs.writeFileSync(outPath, JSON.stringify({ ablation, dashboard }, null, 2), 'utf8');
    console.log(`\nExported JSON: ${outPath}`);
  }

  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
