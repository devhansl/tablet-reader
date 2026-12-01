import { useEffect, useRef, useState } from 'react';
import { Check, Download, Loader2, Pause, Play, Trash2 } from 'lucide-react';
import { Button, IconButton } from '../components/ui/Button';
import { formatBytes } from '../library/format';
import { VOICES, type VoiceEntry } from './catalog';
import { cleanUpVoices, downloadSize, installedVoices, installVoice, removeVoice, voiceUrls } from './voiceFiles';
import type { VoicePrefs } from './voicePrefs';
import { describeEngine, useEngineInfo } from './useEngineInfo';

type Download = { id: string; loaded: number; total: number } | null;

/** Plays the voice's sample (works before downloading). */
function useSample() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = (id: string) => {
    audio.current?.pause();
    if (playing === id) return setPlaying(null);
    const element = new Audio(voiceUrls(id).sample);
    element.onended = () => setPlaying(null);
    element.onerror = () => setPlaying(null);
    audio.current = element;
    setPlaying(id);
    void element.play().catch(() => setPlaying(null));
  };
  return { playing, toggle };
}

function VoiceRow({
  voice,
  selected,
  installed,
  download,
  sizeHint,
  samplePlaying,
  onSelect,
  onSample,
  onDownload,
  onRemove,
}: {
  voice: VoiceEntry;
  selected: boolean;
  installed: boolean;
  download: Download;
  sizeHint: number;
  samplePlaying: boolean;
  onSelect: () => void;
  onSample: () => void;
  onDownload: () => void;
  onRemove: () => void;
}) {
  const loading = download?.id === voice.id;
  return (
    <li className={`rounded-2xl border p-4 text-sm ${selected ? 'border-accent' : 'border-border'}`} data-testid={`voice-${voice.id}`}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          role="radio"
          aria-checked={selected}
          aria-label={`${voice.name} verwenden`}
          onClick={onSelect}
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${selected ? 'border-accent bg-accent text-accent-contrast' : 'border-muted'}`}
        >
          {selected && <Check size={14} strokeWidth={3} aria-hidden="true" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="font-medium" data-testid="voice-name">
            {voice.name} <span className="font-normal text-muted">· {voice.gender}</span>
          </div>
          <div className="mt-0.5 text-muted">{voice.description}</div>
          <div className="mt-0.5 text-xs text-muted">{voice.license}</div>
        </div>
        <IconButton icon={samplePlaying ? Pause : Play} label={`Probe von ${voice.name} hören`} onClick={onSample} aria-pressed={samplePlaying} />
      </div>
      <div className="mt-3 pl-9">
        {loading ? (
          <div>
            <div className="flex items-center gap-2 text-muted">
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              {formatBytes(download.loaded)} von {formatBytes(download.total)}
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label={`${voice.name} wird geladen`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((download.loaded / download.total) * 100)}
            >
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(download.loaded / download.total) * 100}%` }} />
            </div>
          </div>
        ) : installed ? (
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted">Auf dem Gerät · offline</span>
            <Button icon={Trash2} onClick={onRemove} aria-label={`${voice.name} entfernen`}>
              Entfernen
            </Button>
          </div>
        ) : (
          <Button variant={selected ? 'primary' : 'secondary'} icon={Download} onClick={onDownload} disabled={download !== null} aria-label={`${voice.name} laden`}>
            Laden ({formatBytes(sizeHint)})
          </Button>
        )}
      </div>
    </li>
  );
}

/** Voices for reading aloud: natural voices (offline after one download each) or the device voice. */
export function VoiceSettings({ voice, onChange }: { voice: VoicePrefs; onChange: (patch: Partial<VoicePrefs>) => void }) {
  const [installed, setInstalled] = useState<string[] | null>(null);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [download, setDownload] = useState<Download>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const sample = useSample();
  const engine = describeEngine(useEngineInfo());

  const refresh = async () => {
    const ids = await installedVoices();
    const next: Record<string, number> = {};
    for (const v of VOICES) next[v.id] = await downloadSize(v);
    setInstalled(ids);
    setSizes(next);
  };

  useEffect(() => {
    void cleanUpVoices().then(refresh);
    return () => abort.current?.abort();
  }, []);

  const load = async (entry: VoiceEntry) => {
    abort.current = new AbortController();
    setError(null);
    setDownload({ id: entry.id, loaded: 0, total: sizes[entry.id] ?? entry.bytes });
    try {
      await installVoice(entry, (loaded, total) => setDownload({ id: entry.id, loaded, total }), abort.current.signal);
      onChange({ voice: entry.id });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setError(navigator.onLine ? `${entry.name} konnte nicht geladen werden. Bitte erneut versuchen.` : 'Für den einmaligen Download wird eine Internetverbindung benötigt.');
    }
    setDownload(null);
    await refresh();
  };

  return (
    <section aria-labelledby="voice-heading" className="mt-2 border-t-8 border-surface-2 pb-6">
      <h3 id="voice-heading" className="px-6 pt-5 font-semibold">
        Vorlesen
      </h3>
      <p className="px-6 pt-1 text-sm text-muted">
        Natürliche Stimmen laufen komplett auf diesem Gerät – offline, ohne Konto. Bildbeschreibungen und Kleingedrucktes werden übersprungen. Gilt für alle Bücher.
      </p>
      <ul className="space-y-3 px-6 pt-4" role="radiogroup" aria-label="Stimme" data-testid="voice-list">
        {VOICES.map((entry) => (
          <VoiceRow
            key={entry.id}
            voice={entry}
            selected={voice.voice === entry.id}
            installed={installed?.includes(entry.id) ?? false}
            download={download}
            sizeHint={sizes[entry.id] ?? entry.bytes}
            samplePlaying={sample.playing === entry.id}
            onSelect={() => onChange({ voice: entry.id })}
            onSample={() => sample.toggle(entry.id)}
            onDownload={() => void load(entry)}
            onRemove={() => void removeVoice(entry.id).then(refresh)}
          />
        ))}
        <li className={`flex items-center gap-3 rounded-2xl border p-4 text-sm ${voice.voice === 'system' ? 'border-accent' : 'border-border'}`}>
          <button
            type="button"
            role="radio"
            aria-checked={voice.voice === 'system'}
            aria-label="Systemstimme verwenden"
            onClick={() => onChange({ voice: 'system' })}
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${voice.voice === 'system' ? 'border-accent bg-accent text-accent-contrast' : 'border-muted'}`}
          >
            {voice.voice === 'system' && <Check size={14} strokeWidth={3} aria-hidden="true" />}
          </button>
          <div>
            <div className="font-medium" data-testid="voice-name">
              Systemstimme
            </div>
            <div className="text-muted">Die Sprachausgabe von Android – ohne Download.</div>
          </div>
        </li>
      </ul>
      {error && <p className="px-6 pt-3 text-sm text-red-500">{error}</p>}
      {engine && (
        <p className="px-6 pt-3 text-xs text-muted" data-testid="engine-info">
          {engine}
        </p>
      )}

      <div className="px-6 pt-5">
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
    </section>
  );
}
