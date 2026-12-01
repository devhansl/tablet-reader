import { useCallback, useState } from 'react';
import { VOICES } from './catalog';

/** A voice id from the catalogue, or the device's own speech output. */
export type VoiceChoice = string | 'system';

export interface VoicePrefs {
  voice: VoiceChoice;
  /** Speaking speed, 1 = normal. */
  rate: number;
}

const KEY = 'liesl.voice';
export const DEFAULT_VOICE_PREFS: VoicePrefs = { voice: VOICES[0]!.id, rate: 1 };

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_VOICE_PREFS;
    const stored = JSON.parse(raw) as Partial<VoicePrefs> & { engine?: string };
    // Earlier versions stored only "natural" or "system".
    const voice = stored.voice ?? (stored.engine === 'system' ? 'system' : DEFAULT_VOICE_PREFS.voice);
    const known = voice === 'system' || VOICES.some((v) => v.id === voice);
    return { voice: known ? voice : DEFAULT_VOICE_PREFS.voice, rate: typeof stored.rate === 'number' ? stored.rate : 1 };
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
