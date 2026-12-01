import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Shown while IndexedDB queries are pending. Appears only after a short delay,
 * so fast loads do not flicker – but a slow database never looks like an empty library.
 */
export function LoadingState({ label, delay = 300 }: { label: string; delay?: number }) {
  const [visible, setVisible] = useState(delay === 0);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);
  if (!visible) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-3 px-8 py-24 text-muted">
      <Loader2 size={22} className="animate-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
