import { Minus, Moon, Plus } from 'lucide-react';
import { IconButton } from '../components/ui/Button';
import { SLEEP_MINUTES_MAX, SLEEP_MINUTES_STEP, useSleepMinutes } from '../reader/sleepGuardPrefs';

/** Settings: how long "Display immer an" waits before asking "Noch da?". */
export function SleepGuardSection() {
  const [minutes, setMinutes] = useSleepMinutes();
  return (
    <section aria-labelledby="sleep-heading">
      <h2 id="sleep-heading" className="mb-5 text-sm font-semibold tracking-wider text-muted uppercase">
        Einschlafsicherung
      </h2>
      <div className="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-surface p-6">
        <Moon size={24} className="shrink-0 text-muted" aria-hidden="true" />
        <div className="min-w-60 flex-1">
          <div className="font-medium">„Noch da?“ bei „Display immer an“</div>
          <div className="mt-1 text-sm text-muted">
            {minutes === 0
              ? 'Aus – das Display bleibt an, bis du „Display immer an“ selbst ausschaltest.'
              : `Nach ${minutes} Minuten ohne Berührung fragt Liesl nach. Ohne Antwort innerhalb von 30 Sekunden schaltet sich „Display immer an“ ab und das Display-Timeout des Geräts gilt wieder.`}
          </div>
        </div>
        <div className="flex items-center gap-1" role="group" aria-label="Wartezeit einstellen">
          <IconButton icon={Minus} label="Wartezeit verkürzen" onClick={() => setMinutes(minutes - SLEEP_MINUTES_STEP)} disabled={minutes === 0} />
          <output className="w-20 text-center font-medium tabular-nums" aria-live="polite" data-testid="sleep-minutes">
            {minutes === 0 ? 'aus' : `${minutes} Min.`}
          </output>
          <IconButton icon={Plus} label="Wartezeit verlängern" onClick={() => setMinutes(minutes + SLEEP_MINUTES_STEP)} disabled={minutes >= SLEEP_MINUTES_MAX} />
        </div>
      </div>
    </section>
  );
}
