import {
  buildAllPhase3DemoScenarios,
  runDeterministicScenarioReplay
} from '../server/src/services/v11/navigation/navigationReplayAndBenchmarkService.js';

/**
 * SpeedTwin V11 Phase 3 — Standalone Deterministic Navigation Demo Replay CLI
 *
 * Usage:
 *   node scripts/runNavigationDemoReplay.mjs
 *   node scripts/runNavigationDemoReplay.mjs --scenario=E --lang=ta-IN
 */

const args = process.argv.slice(2);
const scenArg = args.find((a) => a.startsWith('--scenario='))?.split('=')[1] || null;
const langArg = args.find((a) => a.startsWith('--lang='))?.split('=')[1] || 'en-IN';

const scenarios = buildAllPhase3DemoScenarios();
const selected = scenArg
  ? scenarios.filter((s) => s.code.toUpperCase() === scenArg.toUpperCase() || s.scenarioId === scenArg)
  : scenarios;

if (!selected.length) {
  console.error(`No matching Phase 3 demo scenario found for "${scenArg}". Use A..J.`);
  process.exit(1);
}

const results = selected.map((sc) => {
  const replay = runDeterministicScenarioReplay(sc, { action: 'play', language: langArg });
  return {
    code: replay.code,
    scenarioId: replay.scenarioId,
    title: replay.title,
    journeySourceType: replay.journeySourceType,
    isEmpiricalEligible: replay.isEmpiricalEligible,
    summary: replay.summary,
    sampleEmittedVoice: replay.timeline.flatMap((t) => t.voiceGuidanceEvents).slice(0, 2).map((v) => ({
      messageId: v.messageId,
      language: v.language,
      localisedText: v.localisedText,
      priority: v.priority
    }))
  };
});

console.log(JSON.stringify({
  script: 'runNavigationDemoReplay.mjs',
  language: langArg,
  scenariosExecuted: results.length,
  disclaimer: 'SIMULATED_JOURNEY deterministic replay on cached OSM NH-332 & SH-58 geometry — NOT real-world field validation.',
  results
}, null, 2));
