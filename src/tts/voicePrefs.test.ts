import { beforeEach, describe, expect, it } from 'vitest';
import { loadVoicePrefs } from './voicePrefs';

beforeEach(() => localStorage.clear());

describe('voice preferences', () => {
  it('defaults to normal speed', () => {
    expect(loadVoicePrefs()).toEqual({ rate: 1 });
  });

  it('keeps the speed and drops settings of removed voices', () => {
    localStorage.setItem('liesl.voice', JSON.stringify({ voice: 'thorsten-high', engine: 'natural', rate: 1.2 }));
    expect(loadVoicePrefs()).toEqual({ rate: 1.2 });
  });
});
