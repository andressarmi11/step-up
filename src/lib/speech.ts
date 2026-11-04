import { activeLanguage, translate } from '@/i18n/language';
import { isSupabaseConfigured } from '@/data/supabase/client';
import { accessToken } from '@/features/savings/assistant/llmClient';
import { IS_NATIVE } from '@/lib/native';
import { canRecord, recordVoice } from './recordVoice';
import { transcribe } from './transcribe';
/**
 * Browser voice dictation (Web Speech API).
 *
 * Safari exposes it as webkitSpeechRecognition and it is NOT everywhere:
 * several browsers lack it, and it's unreliable inside an installed web
 * app. That's why this returns `null` when there's no support, and the
 * screen using it always offers typing — dictating is the shortcut, not
 * the only way.
 *
 * TypeScript doesn't ship types for this API, so they're declared here,
 * minimal: only what gets used.
 */

interface SpeechResultAlt { transcript: string }
interface SpeechResult { 0: SpeechResultAlt; isFinal: boolean; length: number }
interface SpeechResultList { length: number; [i: number]: SpeechResult }
interface SpeechEvent { resultIndex: number; results: SpeechResultList }
interface SpeechErrorEvent { error: string }

export interface Recognizer {
  start(): void;
  stop(): void;
}

type Constructor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  onaudiostart: (() => void) | null;
};

function constructor(): Constructor | null {
  const w = window as unknown as {
    SpeechRecognition?: Constructor;
    webkitSpeechRecognition?: Constructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Dictado v2: record and transcribe on the server instead of the browser's
 * recognizer. Always in the iPhone's home-screen app, where Web Speech
 * doesn't work (Root, 2026-11-04: "sigue el problema con el micrófono"),
 * and anywhere once Web Speech has failed (remembered on this device).
 */
const RECORDER_KEY = 'stepup.dictation.recorder';

function iosHomeScreen(): boolean {
  return typeof navigator !== 'undefined' && (navigator as { standalone?: boolean }).standalone === true;
}

function rememberedRecorder(): boolean {
  try {
    return localStorage.getItem(RECORDER_KEY) === '1';
  } catch {
    return false;
  }
}

function recorderAvailable(): boolean {
  return !IS_NATIVE && isSupabaseConfigured() && canRecord();
}

export function usesRecorder(): boolean {
  return recorderAvailable() && (iosHomeScreen() || rememberedRecorder() || constructor() === null);
}

export function hasDictation(): boolean {
  if (typeof window === 'undefined') return false;
  return constructor() !== null || (recorderAvailable() && (iosHomeScreen() || rememberedRecorder()));
}

/** Web Speech broke in a way retrying won't fix: record from the next tap on. */
function switchToRecorder(): boolean {
  if (!recorderAvailable()) return false;
  try {
    localStorage.setItem(RECORDER_KEY, '1');
  } catch {
    return false;
  }
  return true;
}

type ListenOptions = {
  /** The settings locale; only its accent is used (see dictationLang). */
  locale?: string;
  onText: (text: string, final: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
  /** Recording finished and the server is transcribing it. */
  onTranscribing?: () => void;
};

function listenByRecording(options: ListenOptions): Recognizer {
  const recording = recordVoice();
  void (async () => {
    try {
      const clip = await recording.done;
      if (!clip) {
        options.onError(translate('speech.heardNothing'));
        return;
      }
      options.onTranscribing?.();
      const token = await accessToken();
      if (!token) {
        options.onError(translate('speech.needsAccount'));
        return;
      }
      const result = await transcribe(clip, activeLanguage(), token);
      if (!result) options.onError(translate('speech.couldNotListen'));
      else if ('limit' in result) options.onError(translate('speech.limit'));
      else if (!result.text) options.onError(translate('speech.heardNothing'));
      else options.onText(result.text, true);
    } catch (e) {
      const name = (e as { name?: string } | null)?.name;
      options.onError(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? translate('speech.noPermissionRecorder')
          : name === 'NotFoundError'
          ? translate('speech.noMicrophone')
          : translate('speech.couldNotListen'),
      );
    } finally {
      options.onEnd();
    }
  })();
  return { start: () => undefined, stop: () => recording.stop() };
}

/**
 * The recognizer that is alive right now, if there is one.
 *
 * Needed because start() on one that's already running throws
 * InvalidStateError, and it only takes one left unclosed —the tab lost
 * focus, the sheet closed halfway, iOS killed it on its own— for the next
 * attempt to fail. That used to be reported as "this browser won't let you
 * dictate", which is a lie and leaves the person with no way out: it is
 * exactly what "sometimes it doesn't work" looks like. Now the previous one
 * is released before asking for a new one.
 */
let activeRecognizer: { abort(): void } | null = null;

/**
 * How long to wait with no news before giving up.
 *
 * The recognizer should always report back through onend or onerror, but it
 * doesn't always: if another app holds the microphone, if the permission
 * gets stuck halfway, or because of known Safari bugs, nothing arrives.
 * Without this the button stays on "Stop listening" forever, there's no way
 * to recover without reloading, and it looks like the app froze.
 *
 * The timer restarts with every word that arrives, so it only fires when
 * genuinely nothing is happening.
 *
 * Four seconds. Twelve felt eternal with the button red and nothing
 * happening. The price: if someone taps the microphone and takes longer
 * than that to start speaking, it cancels and they have to tap again.
 */
const NO_NEWS_MS = 4_000;

/**
 * Until the microphone actually opens. On the iPhone the permission prompt
 * and the mic warming up used to eat the four seconds above, so it gave up
 * before anyone could speak ("Se quedó esperando", Root 2026-11-04).
 */
const MIC_OPEN_MS = 10_000;

/**
 * The recognition language follows the app's language, not the currency:
 * pesos with the app in English listened in Spanish. The locale only adds
 * the accent when it's the same language (es-MX, en-GB).
 */
export function dictationLang(language: 'es' | 'en', locale?: string): string {
  if (locale?.startsWith(`${language}-`)) return locale;
  return language === 'en' ? 'en-US' : 'es-CO';
}

export function listen(options: ListenOptions): Recognizer | null {
  if (usesRecorder()) return listenByRecording(options);
  const Ctor = constructor();
  if (!Ctor) return null;

  // Release the previous one no matter what: abort() on one that's already
  // dead does nothing, and leaving it alive is what breaks the next attempt.
  try {
    activeRecognizer?.abort();
  } catch {
    // It doesn't matter why it failed; what matters is not holding on to
    // the stale reference.
  }
  activeRecognizer = null;

  const rec = new Ctor();
  rec.lang = dictationLang(activeLanguage(), options.locale);
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let finished = false;

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    if (activeRecognizer === rec) activeRecognizer = null;
    options.onEnd();
  }

  function rearmWatchdog(ms = NO_NEWS_MS) {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      // Actually close it, not just on screen: if the recognizer is still
      // alive it holds the microphone and breaks the next attempt.
      try {
        rec.abort();
      } catch {
        // It was already dead.
      }
      options.onError(translate(switchToRecorder() ? 'speech.tapAgain' : 'speech.timedOut'));
      finish();
    }, ms);
  }

  rec.onresult = (e) => {
    rearmWatchdog();
    let text = '';
    let final = false;
    for (let i = 0; i < e.results.length; i++) {
      const r = e.results[i]!;
      text += r[0].transcript;
      if (r.isFinal) final = true;
    }
    options.onText(text.trim(), final);
  };

  rec.onerror = (e) => {
    // Permission or the service refused: on Safari that's usually Web Speech
    // itself, not the mic. Recording asks only for the mic.
    if ((e.error === 'service-not-allowed' || e.error === 'not-allowed' || e.error === 'network') && switchToRecorder()) {
      options.onError(translate('speech.tapAgain'));
      return;
    }
    options.onError(
      e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? translate('speech.noPermission')
        : e.error === 'no-speech'
        ? translate('speech.heardNothing')
        : e.error === 'audio-capture'
        ? translate('speech.noMicrophone')
        : translate('speech.couldNotListen'),
    );
  };

  rec.onend = finish;
  rec.onaudiostart = () => rearmWatchdog();

  try {
    rec.start();
  } catch {
    // A second attempt: the abort() above can take a moment to release the
    // microphone, and this is exactly the case that left dictation unusable
    // until a reload.
    try {
      rec.abort();
      rec.start();
    } catch {
      return null;
    }
  }

  activeRecognizer = rec;
  rearmWatchdog(MIC_OPEN_MS);

  return {
    start: () => rec.start(),
    stop: () => {
      clearTimeout(watchdog);
      rec.stop();
    },
  };
}
