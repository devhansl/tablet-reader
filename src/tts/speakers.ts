export type PlayResult = 'ended' | 'stopped' | 'failed';

/** Speech output used by "Vorlesen"; text is spoken in chunks of about a sentence or two. */
export interface Speaker {
  /** Longest piece of text spoken at once. */
  maxChunk: number;
  /** Seconds a chunk lasts (estimated). */
  duration(text: string): number;
  /** The chunk that will be spoken next: queued right behind the current one, so there is no gap. */
  prepare(text: string): void;
  /** Speaks a chunk from `offset` seconds on. */
  play(text: string, offset: number): Promise<PlayResult>;
  /** Seconds of the current chunk that have been spoken (start offset included). */
  position(): number;
  /** Stops at once (also anything queued); a running play() resolves 'stopped'. */
  stop(): void;
}

/** Rough speaking speed of German voices at normal tempo. */
const CHARS_PER_SECOND = 14;
const estimate = (text: string, rate: number) => Math.max(0.6, text.length / (CHARS_PER_SECOND * rate));

function germanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'de-DE' && v.localService) ?? voices.find((v) => v.lang.startsWith('de'));
}

export function systemVoiceSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

interface Entry {
  text: string;
  /** Seconds of the chunk skipped at the start. */
  offset: number;
  startedAt: number | null;
  result: PlayResult | null;
  done: ((r: PlayResult) => void) | null;
  cancelled: boolean;
}

/**
 * The device's speech output (Android: Google / Samsung voices). A start offset begins at the
 * matching word. The next chunk is handed to the speech engine while the current one is spoken,
 * so sentences follow each other without a pause.
 */
export function systemSpeaker(rate = 1): Speaker {
  let current: Entry | null = null;
  let queued: Entry | null = null;

  const speak = (text: string, offset: number): Entry => {
    const length = estimate(text, rate);
    let from = Math.round((Math.min(offset, length) / length) * text.length);
    if (from > 0) from = Math.max(0, text.lastIndexOf(' ', from) + 1);
    const entry: Entry = { text, offset: (from / text.length) * length, startedAt: null, result: null, done: null, cancelled: false };
    const finish = (r: PlayResult) => {
      if (entry.cancelled || entry.result) return;
      entry.result = r;
      entry.done?.(r);
    };
    const rest = text.slice(from);
    if (!rest.trim()) {
      entry.result = 'ended';
      return entry;
    }
    const utterance = new SpeechSynthesisUtterance(rest);
    utterance.lang = 'de-DE';
    utterance.rate = rate;
    const voice = germanVoice();
    if (voice) utterance.voice = voice;
    utterance.onstart = () => {
      entry.startedAt = performance.now();
    };
    utterance.onend = () => finish('ended');
    utterance.onerror = (e) => finish(e.error === 'interrupted' || e.error === 'canceled' ? 'stopped' : 'failed');
    window.speechSynthesis.speak(utterance);
    return entry;
  };

  const cancelAll = () => {
    for (const entry of [current, queued]) {
      if (entry && !entry.result) {
        entry.cancelled = true;
        entry.done?.('stopped');
      }
    }
    current = null;
    queued = null;
    window.speechSynthesis.cancel();
  };

  const wait = (entry: Entry) =>
    new Promise<PlayResult>((resolve) => {
      if (entry.result) return resolve(entry.result);
      entry.done = resolve;
    });

  return {
    maxChunk: 240,
    duration: (text) => estimate(text, rate),
    prepare(text) {
      // Only behind something being spoken (otherwise play() starts it), and only one ahead.
      if (!current || current.result || queued) return;
      queued = speak(text, 0);
    },
    play(text, offset) {
      if (queued && queued.text === text && offset === 0) {
        current = queued;
        queued = null;
        return wait(current);
      }
      cancelAll();
      current = speak(text, offset);
      return wait(current);
    },
    position() {
      if (!current) return 0;
      const spoken = current.startedAt === null ? 0 : (performance.now() - current.startedAt) / 1000;
      return Math.min(estimate(current.text, rate), current.offset + spoken);
    },
    stop: cancelAll,
  };
}
