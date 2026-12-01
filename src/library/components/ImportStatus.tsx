import { AlertCircle, CheckCircle2, Copy, Loader2, X } from 'lucide-react';
import { IconButton } from '../../components/ui/Button';
import type { ImportState } from '../useImport';

export function ImportStatus({ state, onDismiss }: { state: ImportState; onDismiss: () => void }) {
  if (!state.running && state.results.length === 0) return null;

  const imported = state.results.filter((r) => r.status === 'imported').length;
  const problems = state.results.filter((r) => r.status !== 'imported');

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-8 bottom-8 z-40 w-96 rounded-2xl border border-border bg-surface p-5 shadow-soft"
    >
      {state.running ? (
        <div className="flex items-center gap-3">
          <Loader2 size={20} className="shrink-0 animate-spin text-accent" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium">
              Importiere {Math.min(state.done + 1, state.total)} von {state.total}
            </div>
            <div className="truncate text-xs text-muted">{state.current}</div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <CheckCircle2 size={20} className="shrink-0 text-accent" aria-hidden="true" />
            <div className="flex-1 text-sm font-medium">
              {imported === 1 ? '1 Buch importiert' : `${imported} Bücher importiert`}
            </div>
            <IconButton icon={X} label="Meldung schließen" onClick={onDismiss} className="-my-2 -mr-2" />
          </div>
          {problems.length > 0 && (
            <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto border-t border-border pt-3 text-sm">
              {problems.map((r, i) => (
                <li key={i} className="flex gap-2.5">
                  {r.status === 'duplicate' ? (
                    <Copy size={16} className="mt-0.5 shrink-0 text-muted" aria-hidden="true" />
                  ) : (
                    <AlertCircle size={16} className="mt-0.5 shrink-0 text-red-500" aria-hidden="true" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate">{r.fileName}</span>
                    <span className="text-xs text-muted">
                      {r.status === 'duplicate' ? `Bereits vorhanden als „${r.existingTitle}“` : r.status === 'failed' ? r.reason : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
