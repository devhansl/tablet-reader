import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Trash2 } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { formatBytes } from '../library/format';
import { installVoice, removeVoice, VOICE_DOWNLOAD_BYTES, voiceInstalled, voiceSize } from './voiceFiles';
import type { VoiceEngine, VoicePrefs } from './voicePrefs';

const ENGINES = [
  { value: 'natural' as VoiceEngine, label: 'Natürlich' },
  { value: 'system' as VoiceEngine, label: 'System' },
];

type State = { kind: 'checking' } | { kind: 'missing' } | { kind: 'loading'; loaded: number; total: number } | { kind: 'ready'; bytes: number } | { kind: 'error'; message: string };

/** Voice for reading aloud: natural (Piper, offline after one download) or the device voice. */
export function VoiceSettings({ voice, onChange }: { voice: VoicePrefs; onChange: (patch: Partial<VoicePrefs>) => void }) {
  const [state, setState] = useState<State>({ kind: 'checking' });
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const installed = await voiceInstalled();
      const bytes = installed ? await voiceSize() : 0;
      if (active) setState(installed ? { kind: 'ready', bytes } : { kind: 'missing' });
    })();
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, []);

  const download = async () => {
    abort.current = new AbortController();
    setState({ kind: 'loading', loaded: 0, total: VOICE_DOWNLOAD_BYTES });
    try {
      await installVoice((loaded, total) => setState({ kind: 'loading', loaded, total }), abort.current.signal);
      setState({ kind: 'ready', bytes: await voiceSize() });
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      setState({ kind: 'error', message: navigator.onLine ? 'Download fehlgeschlagen. Bitte erneut versuchen.' : 'Für den einmaligen Download wird eine Internetverbindung benötigt.' });
    }
  };

  return (
    <section aria-labelledby="voice-heading" className="mt-2 border-t-8 border-surface-2 pb-6">
      <h3 id="voice-heading" className="px-6 pt-5 font-semibold">
        Vorlesen
      </h3>
      <p className="px-6 pt-1 text-sm text-muted">Gilt für alle Bücher. Bildbeschreibungen und Kleingedrucktes werden übersprungen.</p>
      <div className="space-y-4 px-6 pt-4">
        <SegmentedControl label="Stimme" value={voice.engine} options={ENGINES} onChange={(engine) => onChange({ engine })} />

        {voice.engine === 'natural' && (
          <div className="rounded-2xl border border-border p-4 text-sm" data-testid="voice-status">
            <div className="font-medium">Thorsten · Deutsch</div>
            <div className="mt-1 text-muted">Natürliche Open-Source-Stimme (Piper). Läuft komplett auf diesem Gerät – offline, ohne Konto.</div>
            {state.kind === 'checking' && <div className="mt-3 text-muted">Wird geprüft …</div>}
            {state.kind === 'missing' && (
              <Button variant="primary" icon={Download} className="mt-3" onClick={() => void download()}>
                Stimme laden ({formatBytes(VOICE_DOWNLOAD_BYTES)})
              </Button>
            )}
            {state.kind === 'loading' && (
              <div className="mt-3">
                <div className="flex items-center gap-2 text-muted">
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  {formatBytes(state.loaded)} von {formatBytes(state.total)}
                </div>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-label="Stimme wird geladen"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((state.loaded / state.total) * 100)}
                >
                  <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(state.loaded / state.total) * 100}%` }} />
                </div>
              </div>
            )}
            {state.kind === 'ready' && (
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-muted">Installiert · {formatBytes(state.bytes)}</span>
                <Button
                  icon={Trash2}
                  onClick={() => {
                    void removeVoice().then(() => setState({ kind: 'missing' }));
                  }}
                >
                  Entfernen
                </Button>
              </div>
            )}
            {state.kind === 'error' && (
              <div className="mt-3">
                <div className="text-red-500">{state.message}</div>
                <Button className="mt-2" icon={Download} onClick={() => void download()}>
                  Erneut versuchen
                </Button>
              </div>
            )}
          </div>
        )}

        <div>
          <input
            type="range"
            min={0.7}
            max={1.5}
            step={0.05}
            value={voice.rate}
            aria-label="Sprechtempo"
            aria-valuetext={`${Math.round(voice.rate * 100)} %`}
            className="h-10 w-full cursor-pointer accent-[var(--c-accent)]"
            onChange={(e) => onChange({ rate: Number(e.target.value) })}
          />
          <div className="flex justify-between text-xs text-muted">
            <span>langsam</span>
            <span>Sprechtempo · {Math.round(voice.rate * 100)} %</span>
            <span>schnell</span>
          </div>
        </div>
      </div>
    </section>
  );
}
