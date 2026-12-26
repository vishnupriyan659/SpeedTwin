import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { seedDemoCorridors } from './seedDemoCorridors.mjs';
import { runAllPhase6ScientificExperiments } from '../server/src/services/v11/phase6/phase6ExperimentsService.js';
import { runPhase6HackathonDemo } from '../server/src/services/v11/phase6/selfLearningAndGovernanceService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

async function main() {
  const args = process.argv.slice(2);
  const shouldExport = args.includes('--export');
  const seedArg = args.find((a) => a.startsWith('--seed='));
  const seed = seedArg ? Number(seedArg.split('=')[1]) || 2027 : 2027;

  console.log('[SpeedTwin V11 Phase 6] Connecting to isolated in-memory MongoDB (`forceMemory: true`)...');
  await connectDatabase({ forceMemory: true });
  await seedDemoCorridors({ skipDbConnect: true, forceReseed: true });

  console.log(`[SpeedTwin V11 Phase 6] Running 12 Reproducible Scientific Experiments (seed=${seed})...`);
  const experimentSuite = await runAllPhase6ScientificExperiments({ seed });
  const hackathonDemo = await runPhase6HackathonDemo({ seed });

  const payload = {
    generatedAt: new Date().toISOString(),
    databaseMode: 'isolated_in_memory_mongodb_atlas_untouched',
    empiricalHonestyNotice:
      'All results in this file are deterministic SYNTHETIC_STATISTICAL_BENCHMARK outputs verifying algorithmic unbiasedness, CI coverage, shrinkage, demotion, and governance safety gates. Real implemented physical field interventions = 0.',
    experimentSuite,
    hackathonDemoSummary: {
      banner: hackathonDemo.banner,
      corridor: hackathonDemo.corridor,
      targetSegmentCode: hackathonDemo.targetSegmentCode,
      matchedControlSegment: hackathonDemo.matchedControlSegment?.segmentCode || null,
      scenarioA_didEstimate: hackathonDemo.scenarios.scenarioA_beneficial.evaluation.primaryEffectEstimate,
      scenarioA_productionBlocked: hackathonDemo.isolatedShadowLearningPreview.productionPromotionBlocked,
      scenarioB_eligibility: hackathonDemo.scenarios.scenarioB_insufficient.isolatedShadowEligibility.status,
      scenarioC_eligibility: hackathonDemo.scenarios.scenarioC_adverseConfounded.isolatedShadowEligibility.status
    }
  };

  console.log('\n--- PHASE 6 SCIENTIFIC EXPERIMENTS SUMMARY ---');
  console.log(JSON.stringify(experimentSuite, null, 2));

  if (shouldExport) {
    const outPath = path.join(ROOT_DIR, 'datasets', 'demo', 'v11_phase6_scientific_experiments.json');
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`\n[SpeedTwin V11 Phase 6] Exported reproducible benchmark artifact to: ${outPath}`);
  }

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error('[SpeedTwin V11 Phase 6] Experiment runner failed:', err);
  await disconnectDatabase();
  process.exit(1);
});
