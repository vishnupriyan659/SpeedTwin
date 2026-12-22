import fs from 'fs';
import path from 'path';
import { runPhase35StressBenchmark } from '../server/src/services/v11/navigation/phase35StressBenchmarkService.js';

/**
 * SpeedTwin V11 — Phase 3.5 Reproducible Stress Benchmark CLI
 *
 * Usage:
 *   node scripts/runPhase35StressBenchmark.mjs
 *   node scripts/runPhase35StressBenchmark.mjs --export
 */

const shouldExport = process.argv.includes('--export');
const report = runPhase35StressBenchmark({ devCount: 60, regCount: 20, holdoutCount: 40 });

if (shouldExport) {
  const outDir = path.resolve('datasets', 'demo');
  fs.mkdirSync(outDir, { recursive: true });

  fs.writeFileSync(
    path.join(outDir, 'v11_phase35_benchmark_results.json'),
    JSON.stringify(report, null, 2),
    'utf8'
  );

  // Build compact CSV comparison table across splits and engines
  const rows = [
    'split,engine,eligible_hazards,adequacy_rate,ci95_low,ci95_high,late_rate,missed_rate,early_rate,false_warnings,duplicate_warnings,precision,recall,f1_score,alerts_per_km,median_lead_m,median_lead_s,median_lat_ms,p95_lat_ms,p99_lat_ms'
  ];
  for (const [splitKey, splitData] of Object.entries(report.splits)) {
    for (const eng of Object.values(splitData.warningEngines)) {
      const ciL = eng.adequacyClusterBootstrap95CI?.[0] ?? '';
      const ciH = eng.adequacyClusterBootstrap95CI?.[1] ?? '';
      rows.push(
        [
          splitKey,
          eng.name,
          eng.eligibleHazards,
          eng.warningLeadTimeAdequacyRate ?? '',
          ciL,
          ciH,
          eng.lateWarningRate ?? '',
          eng.missedWarningRate ?? '',
          eng.excessivelyEarlyRate ?? '',
          eng.falseWarnings,
          eng.duplicateWarnings,
          eng.precision ?? '',
          eng.recall ?? '',
          eng.f1Score ?? '',
          eng.alertsPerKm ?? '',
          eng.medianLeadDistanceM ?? '',
          eng.medianLeadTimeSec ?? '',
          eng.latency?.medianMs ?? '',
          eng.latency?.p95Ms ?? '',
          eng.latency?.p99Ms ?? ''
        ].join(',')
      );
    }
  }
  fs.writeFileSync(path.join(outDir, 'v11_phase35_benchmark_comparison.csv'), rows.join('\n') + '\n', 'utf8');
}

console.log(JSON.stringify(report, null, 2));
