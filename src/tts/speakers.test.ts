import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { systemSpeaker } from './speakers';

/** A stand-in for the device's speech output with a real queue. */
class Utterance {
  lang = '';
  rate = 1;
  voice: unknown = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(public text: string) {}
}
let queue: Utterance[] = [];
const synth = {
  getVoices: () => [{ lang: 'de-DE', localService: true }],
  speak: vi.fn((u: Utterance) => {
    queue.push(u);
    if (queue.length === 1) u.onstart?.();
  }),
  cancel: vi.fn(() => {
    const dropped = queue;
    queue = [];
    for (const u of dropped) u.onerror?.({ error: 'interrupted' });
  }),
};
/** The utterance being spoken reaches its end; the next one in the queue starts. */
const endCurrent = () => {
  const u = queue.shift();
  u?.onend?.();
  queue[0]?.onstart?.();
};

beforeEach(() => {
  queue = [];
  synth.speak.mockClear();
  synth.cancel.mockClear();
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
});
afterEach(() => vi.unstubAllGlobals());

describe('system voice', () => {
  it('queues the next sentence behind the current one – no gap, no restart', async () => {
    const voice = systemSpeaker();
    const first = voice.play('Erster Satz.', 0);
    voice.prepare('Zweiter Satz.');
    const cancels = synth.cancel.mock.calls.length; // starting reading clears any old queue
    expect(queue.map((u) => u.text)).toEqual(['Erster Satz.', 'Zweiter Satz.']);
    endCurrent();
    expect(await first).toBe('ended');
    const second = voice.play('Zweiter Satz.', 0);
    expect(synth.cancel).toHaveBeenCalledTimes(cancels);
    expect(synth.speak).toHaveBeenCalledTimes(2);
    endCurrent();
    expect(await second).toBe('ended');
  });

  it('a different sentence (seeking) replaces the queue and starts at the matching word', async () => {
    const voice = systemSpeaker();
    const first = voice.play('Erster Satz.', 0);
    voice.prepare('Zweiter Satz.');
    const other = voice.play('Ein ganz anderer langer Satz hier.', 1);
    expect(await first).toBe('stopped');
    expect(synth.cancel).toHaveBeenCalled();
    expect(queue.map((u) => u.text)).toEqual(['anderer langer Satz hier.']);
    voice.stop();
    expect(await other).toBe('stopped');
  });
});
