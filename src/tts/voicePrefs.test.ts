import { beforeEach, describe, expect, it } from 'vitest';
import { loadVoicePrefs } from './voicePrefs';

beforeEach(() => localStorage.clear());

describe('voice preferences', () => {
  it('defaults to Thorsten at normal speed', () => {
    expect(loadVoicePrefs()).toEqual({ voice: 'thorsten-high', rate: 1 });
  });

  it('takes over the earlier "natural"/"system" choice and keeps the speed', () => {
    localStorage.setItem('liesl.voice', JSON.stringify({ engine: 'natural', rate: 1.2 }));
    expect(loadVoicePrefs()).toEqual({ voice: 'thorsten-high', rate: 1.2 });
    localStorage.setItem('liesl.voice', JSON.stringify({ engine: 'system', rate: 0.9 }));
    expect(loadVoicePrefs()).toEqual({ voice: 'system', rate: 0.9 });
  });

  it('falls back for voices that no longer exist', () => {
    localStorage.setItem('liesl.voice', JSON.stringify({ voice: 'thorsten-medium', rate: 1 }));
    expect(loadVoicePrefs().voice).toBe('thorsten-high');
    localStorage.setItem('liesl.voice', JSON.stringify({ voice: 'lila-high', rate: 1 }));
    expect(loadVoicePrefs().voice).toBe('lila-high');
  });
});
