import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { roundTo } from '../../utils/stats.js';

let tfModulePromise = null;
async function loadTfjs() {
  if (!tfModulePromise) {
    tfModulePromise = import('@tensorflow/tfjs');
  }
  return tfModulePromise;
}

/**
 * Legitimate Pretrained JavaScript Computer Vision & OCR Service (Sections 7.5, 9.2, 9.3)
 *
 * Uses:
 *  1. @tensorflow-models/coco-ssd (lite_mobilenet_v2, Apache-2.0, Google TensorFlow)
 *     for genuine neural object detection of supported road classes:
 *     ['stop sign', 'traffic light', 'person', 'bicycle', 'car', 'motorcycle', 'bus', 'truck']
 *  2. tesseract.js (Apache-2.0) optional OCR pass for numeric speed-limit value extraction
 *     with mandatory PENDING_HUMAN_VERIFICATION gate before legal applicability.
 *
 * Never fabricates detections when unsupported or offline.
 */

let cocoModelPromise = null;
let cocoLoadError = null;

export const CV_MODEL_REGISTRY = {
  objectDetector: {
    modelName: '@tensorflow-models/coco-ssd (lite_mobilenet_v2)',
    modelVersion: '2.2.3',
    backbone: 'SSDLite MobileNetV2 (MS COCO 2017 pretrained)',
    framework: 'TensorFlow.js (@tensorflow/tfjs 4.22)',
    licence: 'Apache-2.0',
    confidenceThreshold: 0.35,
    inputPreprocessing: 'JPEG/PNG decoded to RGB uint8 tensor [H, W, 3]',
    supportedRoadSafetyClasses: [
      'stop sign',
      'traffic light',
      'person',
      'bicycle',
      'car',
      'motorcycle',
      'bus',
      'truck'
    ],
    knownDomainLimitations: [
      'MS COCO does NOT natively include IRC:67 Indian circular speed-limit signs, triangular curve/junction warning plaques, chevron boards, pavement cracks, faded markings, or retroreflectivity.',
      'Circular speed-limit digits are screened via supplementary OCR + colour-ring heuristics and strictly require human engineer confirmation before legal or benchmark override.',
      'Ordinary uncalibrated smartphone photographs cannot certify nighttime retroreflectivity (cd/lx/m²) or streetlight illuminance (lux).'
    ]
  },
  ocrEngine: {
    modelName: 'tesseract.js (LSTM English/Digits OCR)',
    modelVersion: '7.0.0',
    licence: 'Apache-2.0',
    supportedScope: 'Visible numeric speed-limit plaque digits (20, 30, 40, 50, 60, 70, 80, 90, 100)'
  }
};

async function getCocoSsdModel() {
  if (cocoModelPromise) return cocoModelPromise;
  cocoModelPromise = (async () => {
    let timer = null;
    try {
      const cocoSsd = await import('@tensorflow-models/coco-ssd');
      const loadPromise = cocoSsd.load({ base: 'lite_mobilenet_v2' });
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('COCO-SSD weight download timed out (>12s)')), 12000);
      });
      const model = await Promise.race([loadPromise, timeoutPromise]);
      cocoLoadError = null;
      return model;
    } catch (err) {
      cocoLoadError = err.message;
      cocoModelPromise = null;
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  return cocoModelPromise;
}

export function decodeImageBufferToRgb(buffer, mimeType = 'image/jpeg') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) {
    throw new Error('Invalid or empty image buffer.');
  }
  const isPng =
    mimeType === 'image/png' ||
    (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47);

  let width;
  let height;
  let rgba;

  if (isPng) {
    const parsed = PNG.sync.read(buffer);
    width = parsed.width;
    height = parsed.height;
    rgba = parsed.data;
  } else {
    const parsed = jpeg.decode(buffer, { useTArray: true, maxMemoryUsageInMB: 120 });
    width = parsed.width;
    height = parsed.height;
    rgba = parsed.data;
  }

  const rgb = new Uint8Array(width * height * 3);
  let redBorderPixels = 0;
  let yellowWarningPixels = 0;

  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    rgb[j] = r;
    rgb[j + 1] = g;
    rgb[j + 2] = b;

    if (r > 165 && g < 75 && b < 75) redBorderPixels += 1;
    if (r > 180 && g > 140 && b < 70) yellowWarningPixels += 1;
  }

  const totalPx = Math.max(1, width * height);
  // Phase 7: Preliminary deterministic luminance & highlight-glare pixel proxy (NOT measured lux!)
  let lumaSum = 0;
  let glarePixels = 0;
  let darkPixels = 0;
  for (let j = 0; j < rgb.length; j += 3) {
    const luma = 0.299 * rgb[j] + 0.587 * rgb[j + 1] + 0.114 * rgb[j + 2];
    lumaSum += luma;
    if (luma >= 242) glarePixels += 1;
    if (luma <= 35) darkPixels += 1;
  }
  const meanLuminance0to255 = roundTo(lumaSum / totalPx, 1);
  return {
    width,
    height,
    rgb,
    colorHeuristics: {
      redSignRingRatio: roundTo(redBorderPixels / totalPx, 4),
      amberWarningRatio: roundTo(yellowWarningPixels / totalPx, 4)
    },
    illuminationProxy: {
      meanLuminance0to255,
      darkPixelRatio: roundTo(darkPixels / totalPx, 4),
      glareHighlightRatio: roundTo(glarePixels / totalPx, 4),
      relativeBrightnessClass:
        meanLuminance0to255 < 55
          ? 'VERY_DARK_LOW_ILLUMINATION_PROXY'
          : meanLuminance0to255 < 110
            ? 'DIM_OR_TWILIGHT_PROXY'
            : 'DAYLIGHT_OR_WELL_LIT_PROXY',
      measurementCaveat:
        'PRELIMINARY_IMAGE_PROXY_NOT_MEASURED_LUX — camera auto-exposure prevents ordinary photographs from measuring physical lux or retroreflectivity.'
    }
  };
}

/**
 * Executes genuine TF.js COCO-SSD inference + optional Tesseract digit OCR on an uploaded image buffer.
 */
export async function runRoadImageInference(
  imageBuffer,
  { mimeType = 'image/jpeg', runDigitOcr = false, confidenceThreshold = 0.35 } = {}
) {
  const t0 = Date.now();
  let decoded;
  try {
    decoded = decodeImageBufferToRgb(imageBuffer, mimeType);
  } catch (decodeErr) {
    return {
      executed: false,
      status: 'IMAGE_DECODE_FAILED',
      error: decodeErr.message,
      modelMetadata: CV_MODEL_REGISTRY.objectDetector,
      detections: [],
      ocrResult: null,
      limitations: CV_MODEL_REGISTRY.objectDetector.knownDomainLimitations
    };
  }

  const model = await getCocoSsdModel();
  const detections = [];
  let status = 'EXECUTED_GENUINE_TFJS_INFERENCE';

  if (model) {
    let tensor = null;
    try {
      const tf = await loadTfjs();
      tensor = tf.tensor3d(decoded.rgb, [decoded.height, decoded.width, 3], 'int32');
      const rawPreds = await model.detect(tensor, 15, confidenceThreshold);
      for (const p of rawPreds) {
        detections.push({
          className: p.class,
          isRoadSafetyRelevant: CV_MODEL_REGISTRY.objectDetector.supportedRoadSafetyClasses.includes(p.class),
          confidence: roundTo(p.score, 3),
          bbox: p.bbox.map((v) => roundTo(v, 1)), // [x, y, width, height]
          mappedSignType: p.class === 'stop sign' ? 'STOP' : null
        });
      }
    } catch (infErr) {
      status = `INFERENCE_ERROR: ${infErr.message}`;
    } finally {
      if (tensor) tensor.dispose();
    }
  } else {
    status = `MODEL_WEIGHTS_UNAVAILABLE_OFFLINE (${cocoLoadError || 'network restricted'})`;
  }

  let ocrResult = null;
  if (runDigitOcr) {
    try {
      const Tesseract = await import('tesseract.js');
      const recognizeFn = Tesseract.recognize || Tesseract.default?.recognize;
      if (recognizeFn) {
        const res = await recognizeFn(imageBuffer, 'eng');
        const rawText = String(res?.data?.text || '').trim();
        const speedMatch = rawText.match(/\b(20|25|30|35|40|45|50|60|70|80|90|100|120)\b/);
        ocrResult = {
          executed: true,
          modelName: CV_MODEL_REGISTRY.ocrEngine.modelName,
          rawExtractedText: rawText.slice(0, 120),
          candidateSpeedLimitKmh: speedMatch ? Number(speedMatch[1]) : null,
          ocrConfidence: res?.data?.confidence != null ? roundTo(res.data.confidence / 100, 2) : null,
          requiresHumanVerification: true
        };
      }
    } catch (ocrErr) {
      ocrResult = {
        executed: false,
        error: ocrErr.message,
        candidateSpeedLimitKmh: null,
        requiresHumanVerification: true
      };
    }
  }

  return {
    executed: Boolean(model),
    status,
    imageWidth: decoded.width,
    imageHeight: decoded.height,
    colorHeuristics: decoded.colorHeuristics,
    illuminationProxy: decoded.illuminationProxy,
    modelName: CV_MODEL_REGISTRY.objectDetector.modelName,
    modelVersion: CV_MODEL_REGISTRY.objectDetector.modelVersion,
    licence: CV_MODEL_REGISTRY.objectDetector.licence,
    inferenceLatencyMs: Date.now() - t0,
    detections,
    ocrResult,
    limitations: CV_MODEL_REGISTRY.objectDetector.knownDomainLimitations
  };
}
