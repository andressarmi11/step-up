/**
 * Records one short spoken phrase with the microphone (dictado v2).
 *
 * The iPhone's home-screen app can't use the browser's speech recognition,
 * but it can record: getUserMedia + MediaRecorder work there. The clip goes
 * to the Worker, which transcribes it (lib/transcribe.ts).
 *
 * It stops on its own after a moment of silence once you've spoken, after
 * a few seconds with nothing said, or at 15 s.
 */
const MAX_MS = 15_000;
const SILENCE_MS = 1_500;
const NOTHING_SAID_MS = 7_000;
const LEVEL = 0.015;

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

export interface Recording {
  /** Finish now and keep what was said. */
  stop(): void;
  /** The clip, or null when nothing was said or it was stopped before the mic opened. */
  done: Promise<Blob | null>;
}

export function recordVoice(): Recording {
  let stopRequested = false;
  let stopNow = () => { stopRequested = true; };

  // Created right here, inside the tap: iOS keeps an AudioContext made later
  // (after the permission prompt) suspended, and it would hear only silence.
  let ctx: AudioContext | undefined;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    ctx = AC ? new AC() : undefined;
    void ctx?.resume();
  } catch {
    ctx = undefined;
  }

  const done = (async () => {
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (stopRequested) return null;
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t));
      const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32_000 } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      const stopped = new Promise<void>((resolve) => { rec.onstop = () => resolve(); });
      stopNow = () => { if (rec.state !== 'inactive') rec.stop(); };

      // Silence detection. If the analyser can't run, it records until the
      // tap or the 15 s and sends it anyway.
      let listening = false;
      let heard = false;
      let watch: ReturnType<typeof setInterval> | undefined;
      try {
        if (ctx && ctx.state !== 'closed') {
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          ctx.createMediaStreamSource(stream).connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          const t0 = Date.now();
          let quietSince = t0;
          watch = setInterval(() => {
            if (ctx!.state !== 'running') return;
            listening = true;
            analyser.getFloatTimeDomainData(buf);
            let sum = 0;
            for (const v of buf) sum += v * v;
            const now = Date.now();
            if (Math.sqrt(sum / buf.length) > LEVEL) { heard = true; quietSince = now; }
            if ((heard && now - quietSince > SILENCE_MS) || (!heard && now - t0 > NOTHING_SAID_MS)) stopNow();
          }, 100);
        }
      } catch {
        // No analyser: the tap or the cap stops it.
      }

      const cap = setTimeout(stopNow, MAX_MS);
      rec.start();
      await stopped;
      clearTimeout(cap);
      clearInterval(watch);
      if (listening && !heard) return null;
      return chunks.length ? new Blob(chunks, { type: rec.mimeType || type || 'audio/mp4' }) : null;
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => undefined);
    }
  })();

  return { stop: () => stopNow(), done };
}
