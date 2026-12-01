import type { VoicePrefs } from './voicePrefs';

/** Reading aloud with the device's speech output: speaking speed. */
export function ReadAloudSettings({ voice, onChange }: { voice: VoicePrefs; onChange: (patch: Partial<VoicePrefs>) => void }) {
  return (
    <section aria-labelledby="voice-heading" className="mt-2 border-t-8 border-surface-2 pb-6">
      <h3 id="voice-heading" className="px-6 pt-5 font-semibold">
        Vorlesen
      </h3>
      <p className="px-6 pt-1 text-sm text-muted">
        Liest mit der Sprachausgabe des Geräts. Bildbeschreibungen, Kopf- und Fußzeilen werden übersprungen. Gilt für alle Bücher.
      </p>
      <div className="px-6 pt-4">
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
