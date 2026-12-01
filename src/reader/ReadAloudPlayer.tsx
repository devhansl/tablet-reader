import { useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, RotateCw, X } from 'lucide-react';
import { IconButton } from '../components/ui/Button';
import type { ReadAloudProgress } from './readAloud';
import { describeEngine, useEngineInfo } from '../tts/useEngineInfo';

export const SKIP_SECONDS = 10;
/** Height of the player incl. its margin, so the info display can sit above it. */
export const PLAYER_HEIGHT = 76;

const time = (s: number) => {
  const whole = Math.max(0, Math.round(s));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

interface ReadAloudPlayerProps {
  progress: ReadAloudProgress;
  /** Distance from the bottom edge (moves with the bottom toolbar). */
  bottom: number;
  /** Space taken on the right by an open side panel. */
  right: number;
  onPause: () => void;
  onResume: () => void;
  onSkip: (seconds: number) => void;
  onSeek: (seconds: number) => void;
  onStop: () => void;
}

/** Player shown while reading aloud: play/pause, ±10 s and a seek bar over the current page. */
export function ReadAloudPlayer({ progress, bottom, right, onPause, onResume, onSkip, onSeek, onStop }: ReadAloudPlayerProps) {
  // While dragging, the bar follows the finger instead of the playback.
  const [dragging, setDragging] = useState<number | null>(null);
  const { status, page, position, length } = progress;
  const shown = dragging ?? position;
  const loading = status === 'loading';
  const playing = status === 'playing';
  const engine = useEngineInfo();
  const starting = loading && engine.state === 'starting' ? describeEngine(engine) : null;

  return (
    <div
      className="pointer-events-none absolute left-0 z-20 flex justify-center px-3 transition-all duration-200"
      style={{ bottom: bottom + 12, right }}
      data-testid="read-aloud-player"
    >
      <div role="group" aria-label="Vorlesen" className="pointer-events-auto flex w-full max-w-2xl items-center gap-1 rounded-full border border-border bg-surface/95 py-1.5 pr-2 pl-3 shadow-soft backdrop-blur-md">
        <IconButton icon={RotateCcw} label={`${SKIP_SECONDS} Sekunden zurück`} onClick={() => onSkip(-SKIP_SECONDS)} disabled={loading} />
        <IconButton
          icon={loading ? Loader2 : playing ? Pause : Play}
          label={playing ? 'Vorlesen pausieren' : 'Vorlesen fortsetzen'}
          onClick={playing ? onPause : onResume}
          disabled={loading}
          size="lg"
          active
          className={loading ? '[&_svg]:animate-spin' : ''}
        />
        <IconButton icon={RotateCw} label={`${SKIP_SECONDS} Sekunden vor`} onClick={() => onSkip(SKIP_SECONDS)} disabled={loading} />
        {starting ? (
          <span className="ml-2 min-w-0 flex-1 truncate text-sm text-muted" role="status">
            {starting}
          </span>
        ) : (
          <>
            <span className="ml-2 w-10 shrink-0 text-right text-xs text-muted tabular-nums">{time(shown)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(1, length)}
              step={0.1}
              value={Math.min(shown, Math.max(1, length))}
              disabled={loading || length === 0}
              aria-label="Position auf der Seite"
              aria-valuetext={`${time(shown)} von ${time(length)}, Seite ${page}`}
              className="h-9 min-w-0 flex-1 cursor-pointer accent-[var(--c-accent)]"
              onChange={(e) => setDragging(Number(e.target.value))}
              onPointerUp={() => {
                if (dragging !== null) onSeek(dragging);
                setDragging(null);
              }}
              onKeyUp={() => {
                if (dragging !== null) onSeek(dragging);
                setDragging(null);
              }}
            />
            <span className="w-10 shrink-0 text-xs text-muted tabular-nums">{time(length)}</span>
          </>
        )}
        <span className="mx-1 hidden shrink-0 text-xs text-muted sm:inline">S. {page}</span>
        <IconButton icon={X} label="Vorlesen beenden" onClick={onStop} />
      </div>
    </div>
  );
}
