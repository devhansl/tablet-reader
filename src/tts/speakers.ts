import { runtimeUrls, voiceUrls } from './voiceFiles';

export type PlayResult = 'ended' | 'stopped' | 'failed';

/** Speech output used by "Vorlesen"; text is spoken in chunks of about a sentence. */
export interface Speaker {
  /** Longest piece of text spoken at once. */
  maxChunk: number;
  /** Longest first piece of a page (shorter = sound starts sooner). */
  firstChunk?: number;
  /** Seconds a chunk lasts: exact once its audio exists, otherwise estimated. */
  duration(text: string): number;
  /** Start preparing a chunk that will be spoken soon (avoids pauses). */
  prepare(text: string): void;
  /** Speaks a chunk from `offset` seconds on. */
  play(text: string, offset: number): Promise<PlayResult>;
  /** Seconds of the current chunk that have been spoken (start offset included). */
  position(): number;
  /** Stops at once; a running play() resolves 'stopped'. */
  stop(): void;
  /** Frees prepared audio. */
  release(): void;
}

/** Rough speaking speed of German voices at normal tempo. */
const CHARS_PER_SECOND = 14;
const estimate = (text: string, rate: number) => Math.max(0.6, text.length / (CHARS_PER_SECOND * rate));

// ---------------------------------------------------------------- system voice

function germanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'de-DE' && v.localService) ?? voices.find((v) => v.lang.startsWith('de'));
}

export function systemVoiceSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** The device's speech output. A start offset begins at the matching word. */
export function systemSpeaker(rate = 1): Speaker {
  let startedAt = 0;
  let startOffset = 0;
  let current = '';
  let finish: ((r: PlayResult) => void) | null = null;
  return {
    maxChunk: 240,
    duration: (text) => estimate(text, rate),
    prepare: () => {},
    play(text, offset) {
      return new Promise((resolve) => {
        const length = estimate(text, rate);
        let from = Math.round((Math.min(offset, length) / length) * text.length);
        if (from > 0) from = Math.max(0, text.lastIndexOf(' ', from) + 1);
        startOffset = (from / text.length) * length;
        current = text;
        const rest = text.slice(from);
        if (!rest.trim()) return resolve('ended');
        const utterance = new SpeechSynthesisUtterance(rest);
        utterance.lang = 'de-DE';
        utterance.rate = rate;
        const voice = germanVoice();
        if (voice) utterance.voice = voice;
        finish = resolve;
        utterance.onend = () => {
          finish = null;
          resolve('ended');
        };
        utterance.onerror = (e) => {
          finish = null;
          resolve(e.error === 'interrupted' || e.error === 'canceled' ? 'stopped' : 'failed');
        };
        startedAt = performance.now();
        window.speechSynthesis.speak(utterance);
      });
    },
    position: () => Math.min(estimate(current, rate), startOffset + (performance.now() - startedAt) / 1000),
    stop() {
      const done = finish;
      finish = null;
      window.speechSynthesis.cancel();
      done?.('stopped');
    },
    release: () => {},
  };
}

// ---------------------------------------------------------------- natural voices (Piper)

interface Audio {
  pcm: Float32Array;
  sampleRate: number;
}

let worker: Worker | null = null;
let engine: { voice: string; ready: Promise<number> } | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Audio) => void; reject: (e: Error) => void }>();
/** After a failed multi-core start on this device, stay with one core for the session. */
let singleCore = false;

/** How the speech engine is doing – shown in the settings and in error messages. */
export interface EngineInfo {
  state: 'idle' | 'starting' | 'ready' | 'failed';
  step?: string;
  threads?: number;
  error?: string;
}
let info: EngineInfo = { state: 'idle' };
const listeners = new Set<(i: EngineInfo) => void>();
const setInfo = (next: EngineInfo) => {
  info = next;
  for (const l of listeners) l(info);
};
export const engineInfo = () => info;
export function onEngineInfo(listener: (i: EngineInfo) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Starting includes loading a ~110 MB voice and a test word – generous on slow devices.
 *  The multi-core attempt gives up sooner, so a device where it hangs falls back quickly. */
const MULTI_CORE_TIMEOUT_MS = 45_000;
const SINGLE_CORE_TIMEOUT_MS = 90_000;
/** One sentence never takes this long; otherwise the engine is stuck. */
const SPEAK_TIMEOUT_MS = 60_000;

function shutDown() {
  worker?.terminate();
  worker = null;
  engine = null;
  for (const [, p] of pending) p.reject(new Error('Sprach-Engine beendet'));
  pending.clear();
}

/** Starts the worker with a voice; resolves with the number of cores once a test word was spoken. */
/**
 * The worker runs from a blob URL: it then shares the page's security policy, so it may start
 * in the cross-origin isolated page without headers of its own (Chrome on Android blocks a
 * worker script without them).
 */
let workerSource: Promise<string> | null = null;
async function workerUrl(): Promise<string> {
  workerSource ??= fetch(`${import.meta.env.BASE_URL}tts-worker.js`).then((res) => {
    if (!res.ok) throw new Error(`Worker-Skript nicht verfügbar (${res.status})`);
    return res.text();
  });
  workerSource.catch(() => (workerSource = null));
  return URL.createObjectURL(new Blob([await workerSource], { type: 'text/javascript' }));
}

/** The worker answers at once when its script runs; silence means it could not start. */
const ALIVE_TIMEOUT_MS = 10_000;

async function boot(voiceId: string, threads: 'auto' | 1): Promise<number> {
  shutDown();
  setInfo({ state: 'starting', step: 'Start', threads: threads === 1 ? 1 : undefined });
  const url = await workerUrl();
  return new Promise<number>((resolve, reject) => {
    const w = new Worker(url);
    worker = w;
    let alive = false;
    const aliveTimer = window.setTimeout(() => {
      if (!alive) fail(new Error('Das Worker-Skript startet nicht'));
    }, ALIVE_TIMEOUT_MS);
    const timeout = threads === 1 ? SINGLE_CORE_TIMEOUT_MS : MULTI_CORE_TIMEOUT_MS;
    const timer = window.setTimeout(() => fail(new Error(`Zeitüberschreitung beim Schritt „${info.step ?? 'Start'}“`)), timeout);
    let started = false;
    function fail(error: Error) {
      window.clearTimeout(timer);
      window.clearTimeout(aliveTimer);
      URL.revokeObjectURL(url);
      if (worker === w) shutDown();
      reject(error);
    }
    w.onerror = (e) => {
      e.preventDefault();
      const where = e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : '';
      fail(new Error(e.message ? `${e.message}${where}` : alive ? `Absturz der Sprach-Engine beim Schritt „${info.step ?? 'Start'}“` : 'Das Worker-Skript konnte nicht geladen werden'));
    };
    w.onmessage = (e: MessageEvent) => {
      const msg = e.data as { type: string; id?: number; pcm?: Float32Array; sampleRate?: number; message?: string; threads?: number; step?: string };
      if (msg.type === 'alive') {
        alive = true;
        window.clearTimeout(aliveTimer);
      } else if (msg.type === 'step') setInfo({ ...info, step: msg.step });
      else if (msg.type === 'ready') {
        started = true;
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
        setInfo({ state: 'ready', threads: msg.threads ?? 1 });
        resolve(msg.threads ?? 1);
      } else if (msg.type === 'audio' && msg.id) {
        pending.get(msg.id)?.resolve({ pcm: msg.pcm!, sampleRate: msg.sampleRate! });
        pending.delete(msg.id);
      } else if (msg.type === 'error') {
        const error = new Error(msg.message);
        if (msg.id && pending.has(msg.id)) {
          pending.get(msg.id)!.reject(error);
          pending.delete(msg.id);
        } else if (!started) fail(error);
        else {
          // The engine broke while running: start afresh next time.
          setInfo({ state: 'failed', error: msg.message });
          shutDown();
        }
      }
    };
    const { model, config } = voiceUrls(voiceId);
    w.postMessage({ type: 'init', runtime: runtimeUrls(), threads, voice: { id: voiceId, model, config } });
  });
}

/**
 * The speech engine with the given voice loaded and tested. If the multi-core start fails or
 * hangs on this device, it is retried once with a single core.
 */
export function startEngine(voiceId: string): Promise<number> {
  if (engine?.voice === voiceId) return engine.ready;
  const ready = (async () => {
    if (!singleCore) {
      try {
        return await boot(voiceId, 'auto');
      } catch (error) {
        console.warn('Mehrkern-Start fehlgeschlagen, versuche einen Kern', error);
        singleCore = true;
      }
    }
    return boot(voiceId, 1);
  })();
  engine = { voice: voiceId, ready };
  ready.catch((error: Error) => {
    if (engine?.ready === ready) engine = null;
    setInfo({ state: 'failed', error: error.message });
  });
  return ready;
}

function synthesize(voiceId: string, text: string, lengthScale: number, jobs?: Set<number>): Promise<Audio> {
  return startEngine(voiceId).then(
    () =>
      new Promise<Audio>((resolve, reject) => {
        const id = nextId++;
        jobs?.add(id);
        const timer = window.setTimeout(() => {
          if (!pending.has(id)) return;
          pending.delete(id);
          jobs?.delete(id);
          setInfo({ state: 'failed', error: 'Ein Satz brauchte zu lange' });
          shutDown();
          reject(new Error('Zeitüberschreitung beim Sprechen'));
        }, SPEAK_TIMEOUT_MS);
        const done = () => {
          window.clearTimeout(timer);
          jobs?.delete(id);
        };
        pending.set(id, {
          resolve: (a) => {
            done();
            resolve(a);
          },
          reject: (e) => {
            done();
            reject(e);
          },
        });
        const { model, config } = voiceUrls(voiceId);
        worker!.postMessage({ type: 'speak', id, voice: { id: voiceId, model, config }, text, lengthScale });
      }),
  );
}

/** Loads the speech engine with a voice in the background, so the first sentence starts sooner. */
export function warmUpNaturalVoice(voiceId: string): Promise<number> {
  return startEngine(voiceId);
}

// One audio output for the session. Android only allows sound that was unlocked during a tap,
// so it is created/resumed right in the tap that starts or resumes reading.
let output: AudioContext | null = null;
export function unlockAudio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  output ??= new AudioContext();
  if (output.state === 'suspended') void output.resume();
  return output;
}

/** Prepared chunks kept for seeking back and forth. */
const KEEP_AUDIO = 8;

/** A Piper voice (offline). `rate` 1 = normal speed. */
export function naturalSpeaker(voiceId: string, rate = 1): Speaker {
  const lengthScale = 1 / rate;
  let source: AudioBufferSourceNode | null = null;
  let startedAt = 0;
  let startOffset = 0;
  let finish: ((r: PlayResult) => void) | null = null;
  const audio = new Map<string, Promise<Audio>>();
  /** Synthesis jobs of this speaker still queued in the worker. */
  const jobs = new Set<number>();
  const known = new Map<string, number>();

  const audioFor = (text: string) => {
    let entry = audio.get(text);
    if (!entry) {
      entry = synthesize(voiceId, text, lengthScale, jobs);
      entry.then((a) => known.set(text, a.pcm.length / a.sampleRate)).catch(() => audio.delete(text));
      audio.set(text, entry);
      while (audio.size > KEEP_AUDIO) audio.delete(audio.keys().next().value!);
    } else {
      // Most recently used last.
      audio.delete(text);
      audio.set(text, entry);
    }
    return entry;
  };

  const stopSource = () => {
    const node = source;
    source = null;
    try {
      node?.stop();
    } catch {
      // already stopped
    }
  };

  return {
    // About one sentence: the next sentence is ready in time. The first chunk of a page is
    // shorter, so reading starts (and continues after a page turn) quickly.
    maxChunk: 100,
    firstChunk: 60,
    duration: (text) => known.get(text) ?? estimate(text, rate),
    prepare(text) {
      void audioFor(text).catch(() => {});
    },
    async play(text, offset) {
      let a: Audio;
      try {
        a = await audioFor(text);
      } catch {
        return 'failed';
      }
      if (a.pcm.length === 0) return 'ended';
      const context = unlockAudio();
      if (!context) return 'failed';
      // resume() may wait for a tap on Android: never let that block reading forever.
      if (context.state === 'suspended') await Promise.race([context.resume(), new Promise((r) => setTimeout(r, 1500))]);
      const buffer = context.createBuffer(1, a.pcm.length, a.sampleRate);
      buffer.copyToChannel(a.pcm as Float32Array<ArrayBuffer>, 0);
      const from = Math.max(0, Math.min(offset, buffer.duration - 0.05));
      stopSource();
      return new Promise<PlayResult>((resolve) => {
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        finish = resolve;
        node.onended = () => {
          if (source !== node) return; // stopped or replaced: stop() has resolved already
          source = null;
          finish = null;
          resolve('ended');
        };
        source = node;
        startOffset = from;
        startedAt = context.currentTime;
        node.start(0, from);
      });
    },
    position: () => (output && source ? startOffset + (output.currentTime - startedAt) : startOffset),
    stop() {
      const done = finish;
      finish = null;
      stopSource();
      done?.('stopped');
    },
    release() {
      audio.clear();
      // Reading ended: queued sentences would only delay the next start.
      if (jobs.size && worker) worker.postMessage({ type: 'cancel', ids: [...jobs] });
      jobs.clear();
    },
  };
}
