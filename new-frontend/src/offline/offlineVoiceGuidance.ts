/**
 * SpeedTwin V11 — Phase 4: Offline-Compatible Bilingual (English & Tamil) Voice Guidance
 *
 * Strictly checks `voice.localService === true` before claiming offline TTS capability!
 * - Never claims offline Tamil speech if the device only exposes cloud voices or lacks ta-IN.
 * - Falls back cleanly to original synthesized Web Audio alert chimes (zero third-party licensing)
 *   and prominent text-only bilingual banners.
 * - Enforces priority interruption, mute state, and duplicate speech suppression.
 */

export type GuidanceLanguage = 'en-IN' | 'ta-IN';

export interface VoiceAvailabilityReport {
  speechSynthesisSupported: boolean;
  englishLocalVoiceAvailable: boolean;
  tamilLocalVoiceAvailable: boolean;
  englishAnyVoiceAvailable: boolean;
  tamilAnyVoiceAvailable: boolean;
  selectedVoiceName: string | null;
  offlineSpeechGuaranteed: boolean;
  fallbackMode: 'LOCAL_SPEECH' | 'CHIME_AND_TEXT_FALLBACK' | 'TEXT_ONLY';
  note: string;
}

let lastSpokenKey = '';
let lastSpokenAtMs = 0;
let mutedState = false;
let audioCtx: AudioContext | null = null;

export function setVoiceGuidanceMuted(muted: boolean) {
  mutedState = Boolean(muted);
  if (mutedState && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser errors
    }
  }
}

export function isVoiceGuidanceMuted(): boolean {
  return mutedState;
}

export function inspectOfflineVoiceAvailability(preferredLang: GuidanceLanguage = 'en-IN'): VoiceAvailabilityReport {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      speechSynthesisSupported: false,
      englishLocalVoiceAvailable: false,
      tamilLocalVoiceAvailable: false,
      englishAnyVoiceAvailable: false,
      tamilAnyVoiceAvailable: false,
      selectedVoiceName: null,
      offlineSpeechGuaranteed: false,
      fallbackMode: 'TEXT_ONLY',
      note: 'Browser SpeechSynthesis API unavailable; using bilingual text banner.',
    };
  }

  const voices = window.speechSynthesis.getVoices() || [];
  const enLocal = voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
  const taLocal = voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('ta'));
  const enAny = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
  const taAny = voices.find((v) => v.lang.toLowerCase().startsWith('ta'));

  const targetLocal = preferredLang === 'ta-IN' ? taLocal : enLocal;

  if (targetLocal) {
    return {
      speechSynthesisSupported: true,
      englishLocalVoiceAvailable: Boolean(enLocal),
      tamilLocalVoiceAvailable: Boolean(taLocal),
      englishAnyVoiceAvailable: Boolean(enAny),
      tamilAnyVoiceAvailable: Boolean(taAny),
      selectedVoiceName: targetLocal.name,
      offlineSpeechGuaranteed: true,
      fallbackMode: 'LOCAL_SPEECH',
      note: `Local installed ${preferredLang} voice detected (${targetLocal.name}). Physical smartphone verification still required.`,
    };
  }

  return {
    speechSynthesisSupported: true,
    englishLocalVoiceAvailable: Boolean(enLocal),
    tamilLocalVoiceAvailable: Boolean(taLocal),
    englishAnyVoiceAvailable: Boolean(enAny),
    tamilAnyVoiceAvailable: Boolean(taAny),
    selectedVoiceName: null,
    offlineSpeechGuaranteed: false,
    fallbackMode: 'CHIME_AND_TEXT_FALLBACK',
    note:
      preferredLang === 'ta-IN'
        ? 'No offline local Tamil (ta-IN) voice installed in this browser; displaying Tamil banner + synthesized alert chime.'
        : 'No offline local English voice installed in this browser; displaying text banner + synthesized alert chime.',
  };
}

export function playOriginalOfflineAlertChime(priority = 70): boolean {
  if (mutedState || typeof window === 'undefined') return false;
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return false;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const freqs = priority >= 85 ? [740, 987] : [523, 659];
    freqs.forEach((f, idx) => {
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.18);
      osc.connect(gain);
      gain.connect(audioCtx!.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.2);
    });
    return true;
  } catch {
    return false;
  }
}

export function speakOfflineGuidance(options: {
  alertId: string;
  englishText: string;
  tamilText: string;
  preferredLang: GuidanceLanguage;
  priority: number;
  isOffline: boolean;
  nowMs?: number;
}): { spoken: boolean; usedFallback: string; textDisplayed: string } {
  const nowMs = options.nowMs ?? Date.now();
  const textDisplayed = options.preferredLang === 'ta-IN' ? options.tamilText : options.englishText;

  if (mutedState) {
    return { spoken: false, usedFallback: 'MUTED_TEXT_ONLY', textDisplayed };
  }

  const dedupeKey = `${options.alertId}:${options.preferredLang}`;
  if (dedupeKey === lastSpokenKey && nowMs - lastSpokenAtMs < 12000) {
    return { spoken: false, usedFallback: 'DUPLICATE_SUPPRESSED', textDisplayed };
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAtMs = nowMs;

  const availability = inspectOfflineVoiceAvailability(options.preferredLang);

  // When offline, ONLY invoke SpeechSynthesis if a local voice (`localService === true`) exists!
  if (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    (!options.isOffline || availability.offlineSpeechGuaranteed)
  ) {
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      const langPrefix = options.preferredLang === 'ta-IN' ? 'ta' : 'en';
      const voice =
        voices.find((v) => v.localService && v.lang.toLowerCase().startsWith(langPrefix)) ||
        (!options.isOffline ? voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix)) : null);

      if (voice) {
        if (options.priority >= 85) {
          window.speechSynthesis.cancel();
        }
        const utter = new SpeechSynthesisUtterance(textDisplayed);
        utter.voice = voice;
        utter.lang = voice.lang;
        utter.rate = 0.98;
        window.speechSynthesis.speak(utter);
        return { spoken: true, usedFallback: 'LOCAL_SPEECH', textDisplayed };
      }
    } catch {
      // Fall through to chime + text
    }
  }

  playOriginalOfflineAlertChime(options.priority);
  return { spoken: false, usedFallback: 'CHIME_AND_TEXT_FALLBACK', textDisplayed };
}
