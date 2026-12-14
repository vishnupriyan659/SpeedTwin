import * as tf from '@tensorflow/tfjs';
import { roundTo } from '../../utils/stats.js';

export const CONTEXT_LABELS = [
  'school_zone',
  'hospital_zone',
  'market_zone',
  'village_core',
  'village_entrance',
  'commercial_frontage',
  'residential_frontage',
  'junction',
  'sharp_curve',
  'open_divided_highway',
  'open_undivided_highway',
  'agricultural_stretch'
];

/**
 * Multi-Label Rule-Based Road Context Classifier (Section 12)
 * Allows multiple contexts to coexist (e.g., school_zone + junction + village_core).
 */
export function classifySegmentContextRules(segment) {
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const contexts = [];

  if (cf.nearestSchoolDistM !== null && cf.nearestSchoolDistM <= 180) {
    contexts.push('school_zone');
  }
  if (cf.nearestHospitalDistM !== null && cf.nearestHospitalDistM <= 160) {
    contexts.push('hospital_zone');
  }
  if (cf.marketPoiCount120m >= 3 || (cf.marketPoiCount120m >= 1 && cf.busStopCount100m >= 1 && cf.buildingCount60m >= 5)) {
    contexts.push('market_zone');
  }

  if (cf.settlementTransition === 'CORE' || (cf.buildingCount60m >= 8 && cf.frontageContinuityRatio >= 0.6)) {
    contexts.push('village_core');
  } else if (cf.settlementTransition === 'ENTRY' || cf.settlementTransition === 'EXIT') {
    contexts.push('village_entrance');
  }

  if (cf.marketPoiCount120m >= 1 && cf.buildingCount60m >= 2) {
    contexts.push('commercial_frontage');
  } else if (cf.buildingCount60m >= 3 && !contexts.includes('village_core')) {
    contexts.push('residential_frontage');
  }

  if (cf.junctionCount75m >= 1) {
    contexts.push('junction');
  }

  if (
    cf.curvatureDegPer100m >= 18 ||
    (cf.estimatedCurveRadiusM !== null && cf.estimatedCurveRadiusM <= 260)
  ) {
    contexts.push('sharp_curve');
  }

  const hasBuiltContext = contexts.some((c) =>
    [
      'school_zone',
      'hospital_zone',
      'market_zone',
      'village_core',
      'village_entrance',
      'commercial_frontage',
      'residential_frontage'
    ].includes(c)
  );

  if (!hasBuiltContext) {
    if (inf.medianAvailable === 'YES') {
      contexts.push('open_divided_highway');
    } else {
      contexts.push('open_undivided_highway');
      if (cf.buildingCount120m <= 1) {
        contexts.push('agricultural_stretch');
      }
    }
  }

  // Priority hierarchy for primary context display
  const primaryContext =
    CONTEXT_LABELS.find((lbl) => contexts.includes(lbl)) ||
    (inf.medianAvailable === 'YES' ? 'open_divided_highway' : 'open_undivided_highway');

  return {
    contexts,
    primaryContext
  };
}

/**
 * Optional TensorFlow.js Supervised Context Classifier (Section 12)
 * Trained ONLY when genuine annotated reference records are supplied.
 * Never trains on synthetic labels or claims fabricated accuracy.
 */
let cachedTfModel = null;
let cachedClasses = null;

export function segmentToFeatureVector(segment) {
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  return [
    Math.min(1, (cf.buildingCount60m || 0) / 15),
    Math.min(1, (cf.buildingDensityPerHa || 0) / 25),
    cf.frontageContinuityRatio || 0,
    cf.nearestSchoolDistM !== null ? Math.max(0, 1 - cf.nearestSchoolDistM / 300) : 0,
    cf.nearestHospitalDistM !== null ? Math.max(0, 1 - cf.nearestHospitalDistM / 300) : 0,
    Math.min(1, (cf.marketPoiCount120m || 0) / 5),
    Math.min(1, (cf.busStopCount100m || 0) / 3),
    Math.min(1, (cf.junctionCount75m || 0) / 3),
    Math.min(1, (cf.curvatureDegPer100m || 0) / 45),
    inf.medianAvailable === 'YES' ? 1 : 0
  ];
}

export async function trainAndEvaluateTfContextModel(annotatedSamples = []) {
  if (!annotatedSamples || annotatedSamples.length < 16) {
    return {
      trained: false,
      reason: `Insufficient independently annotated reference segments (${annotatedSamples?.length || 0} available; >=16 required). Rule-based deterministic baseline remains authoritative.`
    };
  }

  const classes = Array.from(new Set(annotatedSamples.map((s) => s.groundTruthContext))).sort();
  if (classes.length < 2) {
    return {
      trained: false,
      reason: 'Reference dataset contains fewer than 2 distinct context classes.'
    };
  }

  // Deterministic 75/25 train/test split preserving order stride
  const trainSet = [];
  const testSet = [];
  annotatedSamples.forEach((sample, idx) => {
    if (idx % 4 === 3) testSet.push(sample);
    else trainSet.push(sample);
  });

  const xTrain = tf.tensor2d(trainSet.map((s) => s.features));
  const yTrainIdx = trainSet.map((s) => classes.indexOf(s.groundTruthContext));
  const yTrain = tf.oneHot(tf.tensor1d(yTrainIdx, 'int32'), classes.length);

  const model = tf.sequential();
  model.add(
    tf.layers.dense({
      inputShape: [10],
      units: 16,
      activation: 'relu',
      kernelInitializer: tf.initializers.glorotUniform({ seed: 42 })
    })
  );
  model.add(
    tf.layers.dense({
      units: classes.length,
      activation: 'softmax',
      kernelInitializer: tf.initializers.glorotUniform({ seed: 42 })
    })
  );

  model.compile({
    optimizer: tf.train.adam(0.035),
    loss: 'categoricalCrossentropy',
    metrics: ['accuracy']
  });

  await model.fit(xTrain, yTrain, {
    epochs: 45,
    batchSize: Math.min(8, trainSet.length),
    verbose: 0,
    shuffle: false
  });

  xTrain.dispose();
  yTrain.dispose();

  cachedTfModel = model;
  cachedClasses = classes;

  // Evaluate on held-out test set
  const xTest = tf.tensor2d(testSet.map((s) => s.features));
  const probsTensor = model.predict(xTest);
  const probs = await probsTensor.array();
  xTest.dispose();
  probsTensor.dispose();

  let correct = 0;
  const predictions = testSet.map((s, i) => {
    let bestIdx = 0;
    for (let c = 1; c < classes.length; c++) {
      if (probs[i][c] > probs[i][bestIdx]) bestIdx = c;
    }
    const predicted = classes[bestIdx];
    if (predicted === s.groundTruthContext) correct += 1;
    return {
      segmentCode: s.segmentCode,
      actual: s.groundTruthContext,
      predicted,
      confidence: roundTo(probs[i][bestIdx], 3)
    };
  });

  return {
    trained: true,
    trainSize: trainSet.length,
    testSize: testSet.length,
    classes,
    heldOutAccuracy: roundTo(correct / Math.max(1, testSet.length), 3),
    predictions
  };
}

export function predictSegmentContextWithTf(segment) {
  if (!cachedTfModel || !cachedClasses) {
    return {
      evaluated: false,
      predictedPrimaryContext: null,
      confidence: null,
      agreesWithRuleBaseline: null,
      note: 'TensorFlow.js classifier standby — rule-based multi-context classifier used until reference calibration runs.'
    };
  }
  const vec = segmentToFeatureVector(segment);
  const input = tf.tensor2d([vec]);
  const out = cachedTfModel.predict(input);
  const probs = out.dataSync();
  input.dispose();
  out.dispose();

  let bestIdx = 0;
  for (let i = 1; i < cachedClasses.length; i++) {
    if (probs[i] > probs[bestIdx]) bestIdx = i;
  }
  const predicted = cachedClasses[bestIdx];
  return {
    evaluated: true,
    predictedPrimaryContext: predicted,
    confidence: roundTo(probs[bestIdx], 3),
    agreesWithRuleBaseline:
      predicted === segment.primaryContext || (segment.contexts || []).includes(predicted),
    note: 'Compared against held-out reference-trained TensorFlow.js shallow MLP.'
  };
}
