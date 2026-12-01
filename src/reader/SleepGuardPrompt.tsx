import { Moon } from 'lucide-react';
import { Button } from '../components/ui/Button';

/** "Noch da?" – any touch answers it; unanswered, "Display immer an" switches off. */
export function SleepGuardPrompt({ minutes, secondsLeft, onConfirm }: { minutes: number; secondsLeft: number; onConfirm: () => void }) {
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-black/40"
      // Catches the answering touch so it does not also turn a page.
      onPointerDown={(e) => {
        e.stopPropagation();
        onConfirm();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sleep-title"
        aria-describedby="sleep-text"
        className="mx-6 flex max-w-md flex-col items-center gap-3 rounded-3xl border border-border bg-surface px-8 py-7 text-center shadow-soft"
      >
        <Moon size={32} className="text-accent" aria-hidden="true" />
        <h2 id="sleep-title" className="font-serif text-2xl font-semibold">
          Noch da?
        </h2>
        <p id="sleep-text" className="text-muted">
          Seit {minutes} {minutes === 1 ? 'Minute' : 'Minuten'} keine Berührung. Tippe irgendwo, um weiterzulesen – sonst wird „Display immer an“ in{' '}
          <span className="font-medium text-text tabular-nums">{secondsLeft} s</span> ausgeschaltet.
        </p>
        <Button variant="primary" className="mt-2" onClick={onConfirm}>
          Weiterlesen
        </Button>
      </div>
    </div>
  );
}
