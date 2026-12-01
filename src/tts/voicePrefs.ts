import { useCallback, useState } from 'react';

export interface VoicePrefs {
  /** Speaking speed, 1 = normal. */
  rate: number;
}

const KEY = 'liesl.voice';
export const DEFAULT_VOICE_PREFS: VoicePrefs = { rate: 1 };

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    const stored = JSON.parse(raw) as Partial<VoicePrefs>;
    return { rate: typeof stored.rate === 'number' ? stored.rate : 1 };
  } catch {
    return DEFAULT_VOICE_PREFS;
  }
}

/** Reading aloud preferences – the same for all books. */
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
