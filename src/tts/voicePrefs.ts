import { useCallback, useState } from 'react';

export type VoiceEngine = 'natural' | 'system';

export interface VoicePrefs {
  engine: VoiceEngine;
  /** Speaking speed, 1 = normal. */
  rate: number;
}

const KEY = 'liesl.voice';
export const DEFAULT_VOICE_PREFS: VoicePrefs = { engine: 'natural', rate: 1 };

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_VOICE_PREFS, ...(JSON.parse(raw) as Partial<VoicePrefs>) } : DEFAULT_VOICE_PREFS;
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

/** Voice for reading aloud – the same for all books. */
export function useVoicePrefs() {
  const [prefs, setPrefs] = useState<VoicePrefs>(loadVoicePrefs);
  const update = useCallback((patch: Partial<VoicePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Preferences are optional.
      }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
