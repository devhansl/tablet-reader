import type { LucideIcon } from 'lucide-react';

export interface Segment<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: readonly Segment<T>[];
  onChange: (value: T) => void;
  iconOnly?: boolean;
}

export function SegmentedControl<T extends string>({ label, value, options, onChange, iconOnly = false }: SegmentedControlProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-full bg-surface-2 p-1">
      {options.map(({ value: v, label: l, icon: Icon }) => {
        const selected = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={iconOnly ? l : undefined}
            title={iconOnly ? l : undefined}
            onClick={() => onChange(v)}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              iconOnly ? 'w-10' : 'px-4'
            } ${selected ? 'bg-surface text-text shadow-soft' : 'text-muted hover:text-text'}`}
          >
            {Icon && <Icon size={18} strokeWidth={1.8} aria-hidden="true" />}
            {!iconOnly && l}
          </button>
        );
      })}
    </div>
  );
}
