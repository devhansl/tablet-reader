import { useId, type ReactNode } from 'react';

export function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-4 text-sm font-semibold tracking-wider text-muted uppercase">
        {title}
      </h2>
      <div className="rounded-2xl border border-border bg-surface p-6">{children}</div>
    </section>
  );
}
