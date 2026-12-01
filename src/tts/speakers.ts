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
let ready: Promise<number> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Audio) => void; reject: (e: Error) => void }>();

/** The synthesis worker, started once per session. Resolves with the number of cores used. */
function startWorker(): Promise<number> {
  if (ready) return ready;
  ready = new Promise<number>((resolve, reject) => {
    worker = new Worker(`${import.meta.env.BASE_URL}tts-worker.js`);
    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data as { type: string; id?: number; pcm?: Float32Array; sampleRate?: number; message?: string; threads?: number };
      if (msg.type === 'ready') resolve(msg.threads ?? 1);
      else if (msg.type === 'audio' && msg.id) {
        pending.get(msg.id)?.resolve({ pcm: msg.pcm!, sampleRate: msg.sampleRate! });
        pending.delete(msg.id);
      } else if (msg.type === 'error') {
        const error = new Error(msg.message);
        if (msg.id && pending.has(msg.id)) {
          pending.get(msg.id)!.reject(error);
          pending.delete(msg.id);
        } else reject(error);
      }
    };
    worker.postMessage({ type: 'init', runtime: runtimeUrls() });
  });
  ready.catch(() => {
    worker?.terminate();
    worker = null;
    ready = null;
  });
  return ready;
}

function synthesize(voiceId: string, text: string, lengthScale: number, jobs?: Set<number>): Promise<Audio> {
  return startWorker().then(
    () =>
      new Promise<Audio>((resolve, reject) => {
        const id = nextId++;
        jobs?.add(id);
        const done = () => jobs?.delete(id);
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

/** Loads the speech engine (and a voice) in the background, so the first sentence starts sooner. */
export function warmUpNaturalVoice(voiceId?: string): Promise<number> {
  return startWorker().then((threads) => {
    if (voiceId) {
      const { model, config } = voiceUrls(voiceId);
      worker?.postMessage({ type: 'prepare', voice: { id: voiceId, model, config } });
    }
    return threads;
  });
}

/** Prepared chunks kept for seeking back and forth. */
const KEEP_AUDIO = 8;

/** A Piper voice (offline). `rate` 1 = normal speed. */
export function naturalSpeaker(voiceId: string, rate = 1): Speaker {
  const lengthScale = 1 / rate;
  let context: AudioContext | null = null;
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
      context ??= new AudioContext();
      if (context.state === 'suspended') await context.resume();
      const buffer = context.createBuffer(1, a.pcm.length, a.sampleRate);
      buffer.copyToChannel(a.pcm as Float32Array<ArrayBuffer>, 0);
      const from = Math.max(0, Math.min(offset, buffer.duration - 0.05));
      stopSource();
      return new Promise<PlayResult>((resolve) => {
        const node = context!.createBufferSource();
        node.buffer = buffer;
        node.connect(context!.destination);
        finish = resolve;
        node.onended = () => {
          if (source !== node) return; // stopped or replaced: stop() has resolved already
          source = null;
          finish = null;
          resolve('ended');
        };
        source = node;
        startOffset = from;
        startedAt = context!.currentTime;
        node.start(0, from);
      });
    },
    position: () => (context && source ? startOffset + (context.currentTime - startedAt) : startOffset),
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
