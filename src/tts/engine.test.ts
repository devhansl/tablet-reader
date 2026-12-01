import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A stand-in for the synthesis worker. `behaviour` decides per start what happens:
 * 'hang' never answers (like a multi-core start that cannot spawn its threads),
 * 'ok' reports ready, 'error' reports a failure.
 */
const workers: Array<{ init: { threads: unknown }; behaviour: string; terminated: boolean }> = [];
let plan: string[] = [];

class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string }) => void) | null = null;
  record = { init: { threads: undefined as unknown }, behaviour: '', terminated: false };
  constructor() {
    workers.push(this.record);
  }
  postMessage(msg: { type: string; threads?: unknown; id?: number }) {
    if (msg.type === 'init') {
      this.record.init.threads = msg.threads;
      this.record.behaviour = plan.shift() ?? 'ok';
      setTimeout(() => {
        if (this.record.behaviour === 'ok') this.onmessage?.({ data: { type: 'ready', threads: msg.threads === 1 ? 1 : 4 } });
        if (this.record.behaviour === 'error') this.onmessage?.({ data: { type: 'error', message: 'Memory could not be allocated' } });
      }, 10);
    }
  }
  terminate() {
    this.record.terminated = true;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('Worker', FakeWorker);
  workers.length = 0;
  vi.resetModules();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('speech engine start', () => {
  it('uses several cores when the device allows it', async () => {
    plan = ['ok'];
    const { startEngine, engineInfo } = await import('./speakers');
    const started = startEngine('thorsten-high');
    await vi.advanceTimersByTimeAsync(20);
    expect(await started).toBe(4);
    expect(workers[0]!.init.threads).toBe('auto');
    expect(engineInfo()).toMatchObject({ state: 'ready', threads: 4 });
  });

  it('a hanging multi-core start is given up and retried with one core – no endless loading', async () => {
    plan = ['hang', 'ok'];
    const { startEngine, engineInfo } = await import('./speakers');
    const started = startEngine('thorsten-high');
    await vi.advanceTimersByTimeAsync(44_000);
    expect(engineInfo().state).toBe('starting');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await started).toBe(1);
    expect(workers[0]!.terminated).toBe(true);
    expect(workers[1]!.init.threads).toBe(1);
    // The rest of the session stays with one core.
    expect(engineInfo()).toMatchObject({ state: 'ready', threads: 1 });
  });

  it('reports why, when even one core fails', async () => {
    plan = ['error', 'error'];
    const { startEngine, engineInfo } = await import('./speakers');
    const started = startEngine('lila-high');
    const result = started.catch((e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(50);
    expect(await result).toBe('Memory could not be allocated');
    expect(engineInfo()).toMatchObject({ state: 'failed', error: 'Memory could not be allocated' });
  });
});
