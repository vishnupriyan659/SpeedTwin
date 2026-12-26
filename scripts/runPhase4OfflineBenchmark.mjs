import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runOfflineNavigationBenchmark } from '../server/src/services/v11/navigation/offlinePackageService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const exportFlag = process.argv.includes('--export');

console.log('=== SpeedTwin V11 Phase 4 — Online vs Offline Parity & Resilience Benchmark ===');
const result = runOfflineNavigationBenchmark({ devCount: 60, regCount: 20, holdoutCount: 40 });

console.log(
  JSON.stringify(
    {
      benchmarkVersion: result.benchmarkVersion,
      isEmpiricalFieldValidation: result.isEmpiricalFieldValidation,
      packageVerification: result.packageVerification,
      onlineVsOfflineParity: result.onlineVsOfflineParity,
      offlineProcessingLatencyMs: result.offlineProcessingLatencyMs,
      stressWarningEngineAfterSlowApproachFix: {
        totalJourneys: result.stressWarningEngineAfterSlowApproachFix.totalJourneys,
        totalGpsFixes: result.stressWarningEngineAfterSlowApproachFix.totalGpsFixes,
        totalIndependentHazards: result.stressWarningEngineAfterSlowApproachFix.totalIndependentHazards,
        combinedAdequacyPct: Number((result.stressWarningEngineAfterSlowApproachFix.proposedCombined.warningLeadTimeAdequacyRate * 100).toFixed(2)),
        combinedDuplicateWarnings: result.stressWarningEngineAfterSlowApproachFix.proposedCombined.duplicateWarnings,
        combinedAlertsPerKm: result.stressWarningEngineAfterSlowApproachFix.proposedCombined.alertsPerKm,
        holdoutAdequacyPct: Number((result.stressWarningEngineAfterSlowApproachFix.proposedHoldout.warningLeadTimeAdequacyRate * 100).toFixed(2)),
        holdoutDuplicateWarnings: result.stressWarningEngineAfterSlowApproachFix.proposedHoldout.duplicateWarnings,
        holdoutAlertsPerKm: result.stressWarningEngineAfterSlowApproachFix.proposedHoldout.alertsPerKm
      }
    },
    null,
    2
  )
);

if (exportFlag) {
  const outDir = path.join(ROOT, 'datasets', 'demo');
  fs.mkdirSync(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'v11_phase4_offline_benchmark_results.json');
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2), 'utf8');
  console.log(`\nExported JSON: ${jsonPath}`);
}
