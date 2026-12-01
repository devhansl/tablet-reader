import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children }: EmptyStateProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-8 py-24 text-center">
      <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-surface-2 text-muted">
        <Icon size={36} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <h2 className="font-serif text-2xl font-semibold">{title}</h2>
      {children && <p className="mt-3 text-base leading-relaxed text-muted">{children}</p>}
    </div>
  );
}
