import { voiceUrls } from './voiceFiles';

/** Speech output used by "Vorlesen". */
export interface Speaker {
  /** Speaks one chunk; resolves true when it was spoken to the end, false if it failed. */
  speak(text: string): Promise<boolean>;
  /** Start preparing a chunk that will be spoken next (avoids pauses). */
  prepare?(text: string): void;
  /** Stop at once and forget anything prepared. */
  cancel(): void;
  /** Longest piece of text spoken at once (shorter pieces start sooner). */
  maxChunk?: number;
}

// ---------------------------------------------------------------- system voice

function germanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'de-DE' && v.localService) ?? voices.find((v) => v.lang.startsWith('de'));
}

export function systemVoiceSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** The device's speech output (Android: Google / Samsung voices). */
export function systemSpeaker(rate = 1): Speaker {
  return {
    speak(text) {
      return new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'de-DE';
        utterance.rate = rate;
        const voice = germanVoice();
        if (voice) utterance.voice = voice;
        utterance.onend = () => resolve(true);
        utterance.onerror = (e) => resolve(e.error === 'interrupted' || e.error === 'canceled');
        window.speechSynthesis.speak(utterance);
      });
    },
    cancel() {
      window.speechSynthesis.cancel();
    },
  };
}

// ---------------------------------------------------------------- natural voice

interface Audio {
  pcm: Float32Array;
  sampleRate: number;
}

let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Audio) => void; reject: (e: Error) => void }>();

/** The synthesis worker, started once and kept for the session (loading takes about a second). */
function startWorker(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    worker = new Worker(`${import.meta.env.BASE_URL}tts-worker.js`);
    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data as { type: string; id?: number; pcm?: Float32Array; sampleRate?: number; message?: string };
      if (msg.type === 'ready') resolve();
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
    worker.postMessage({ type: 'init', files: voiceUrls() });
  });
  ready.catch(() => {
    worker?.terminate();
    worker = null;
    ready = null;
  });
  return ready;
}

function synthesize(text: string, lengthScale: number): Promise<Audio> {
  return startWorker().then(
    () =>
      new Promise<Audio>((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        worker!.postMessage({ type: 'speak', id, text, lengthScale });
      }),
  );
}

/** Loads the natural voice in the background, so the first sentence starts sooner. */
export function warmUpNaturalVoice(): Promise<void> {
  return startWorker();
}

/** Natural voice "Thorsten" (Piper, offline). `rate` 1 = normal speed. */
export function naturalSpeaker(rate = 1): Speaker {
  const lengthScale = 1 / rate;
  let context: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;
  let finish: ((spoken: boolean) => void) | null = null;
  let prepared = new Map<string, Promise<Audio>>();

  const audioFor = (text: string) => {
    let audio = prepared.get(text);
    if (!audio) {
      audio = synthesize(text, lengthScale);
      prepared.set(text, audio);
    }
    return audio;
  };

  return {
    // About one sentence: the first sound comes quickly, the next sentence is ready in time.
    maxChunk: 130,
    prepare(text) {
      void audioFor(text).catch(() => {});
    },
    async speak(text) {
      let audio: Audio;
      try {
        audio = await audioFor(text);
      } catch {
        return false;
      } finally {
        prepared.delete(text);
      }
      if (audio.pcm.length === 0) return true;
      context ??= new AudioContext();
      if (context.state === 'suspended') await context.resume();
      const buffer = context.createBuffer(1, audio.pcm.length, audio.sampleRate);
      buffer.copyToChannel(audio.pcm as Float32Array<ArrayBuffer>, 0);
      return new Promise<boolean>((resolve) => {
        const node = context!.createBufferSource();
        node.buffer = buffer;
        node.connect(context!.destination);
        finish = resolve;
        node.onended = () => {
          if (source === node) source = null;
          finish = null;
          resolve(true);
        };
        source = node;
        node.start();
      });
    },
    cancel() {
      prepared = new Map();
      const node = source;
      source = null;
      // A cancelled chunk counts as handled (the caller has moved on).
      finish?.(true);
      finish = null;
      try {
        node?.stop();
      } catch {
        // already stopped
      }
    },
  };
}
