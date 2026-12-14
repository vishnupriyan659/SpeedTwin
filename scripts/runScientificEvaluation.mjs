import { connectDatabase, disconnectDatabase } from '../server/src/config/database.js';
import { executeScientificValidationRun } from '../server/src/services/validationService.js';
import { seedDemoCorridors } from './seedDemoCorridors.mjs';
import { Corridor } from '../server/src/models/index.js';

async function main() {
  await connectDatabase();
  const count = await Corridor.countDocuments();
  if (count === 0) {
    console.log('No corridors found in DB — seeding cached Tamil Nadu corridors first...');
    await seedDemoCorridors({ skipDbConnect: true });
  }

  const corridors = await Corridor.find().lean();
  for (const c of corridors) {
    console.log(`\nRunning scientific evaluation for: ${c.name}...`);
    const result = await executeScientificValidationRun({ corridorId: c._id });
    console.log(` -> Run Code: ${result.runCode}`);
    console.log(' -> Reference Summary:', JSON.stringify(result.referenceDatasetSummary));
    console.log(' -> Context Classification:', JSON.stringify({
      status: result.contextClassificationMetrics?.status,
      sampleSize: result.contextClassificationMetrics?.sampleSize,
      primaryAccuracy: result.contextClassificationMetrics?.primaryAccuracy,
      multiLabelRecall: result.contextClassificationMetrics?.multiLabelRecall,
      macroF1: result.contextClassificationMetrics?.macroF1
    }));
    console.log(' -> Speed Estimation:', JSON.stringify(result.speedEstimationMetrics));
    console.log(' -> Ablation Studies count:', result.ablationStudies?.length);
  }

  await disconnectDatabase();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDatabase();
  process.exit(1);
});
