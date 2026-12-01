import { Minus, Plus, Target } from 'lucide-react';
import { IconButton } from '../components/ui/Button';
import { GOAL_MAX_MIN, GOAL_STEP_MIN } from './statsPrefs';
import { formatDuration } from './stats';

interface DailyGoalCardProps {
  goalMin: number;
  todayMs: number;
  streak: number;
  onGoalChange: (minutes: number) => void;
}

/** Today's reading progress towards the daily goal, with the goal setting. */
export function DailyGoalCard({ goalMin, todayMs, streak, onGoalChange }: DailyGoalCardProps) {
  const goalMs = goalMin * 60_000;
  const ratio = goalMs > 0 ? Math.min(1, todayMs / goalMs) : 0;
  const reached = goalMs > 0 && todayMs >= goalMs;

  return (
    <section aria-label="Tagesziel" className="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-surface p-6">
      <div className="flex min-w-60 flex-1 items-center gap-5">
        <Target size={28} className={reached ? 'shrink-0 text-chart' : 'shrink-0 text-muted'} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="font-medium">
            {goalMin === 0 ? 'Kein Tagesziel' : reached ? 'Tagesziel erreicht' : 'Tagesziel'}
            {goalMin > 0 && (
              <span className="ml-2 text-muted tabular-nums">
                {formatDuration(todayMs)} von {goalMin} Min.
              </span>
            )}
          </div>
          {goalMin > 0 && (
            <div
              className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label="Fortschritt heute"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(ratio * 100)}
            >
              <div className="h-full rounded-full bg-chart transition-[width]" style={{ width: `${ratio * 100}%` }} />
            </div>
          )}
          <div className="mt-2 text-sm text-muted">
            {goalMin === 0
              ? 'Lege ein tägliches Leseziel fest, um deinen Fortschritt zu verfolgen.'
              : streak > 0
                ? `Ziel an ${streak} ${streak === 1 ? 'Tag' : 'Tagen'} in Folge erreicht.`
                : 'Lies heute, um eine Serie zu starten.'}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1" role="group" aria-label="Tagesziel einstellen">
        <IconButton icon={Minus} label="Tagesziel verringern" onClick={() => onGoalChange(Math.max(0, goalMin - GOAL_STEP_MIN))} disabled={goalMin === 0} />
        <output className="w-20 text-center font-medium tabular-nums" aria-live="polite">
          {goalMin === 0 ? 'aus' : `${goalMin} Min.`}
        </output>
        <IconButton icon={Plus} label="Tagesziel erhöhen" onClick={() => onGoalChange(Math.min(GOAL_MAX_MIN, goalMin + GOAL_STEP_MIN))} disabled={goalMin >= GOAL_MAX_MIN} />
      </div>
    </section>
  );
}
