import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-contrast hover:opacity-90',
  secondary: 'bg-surface-2 text-text hover:bg-border',
  ghost: 'text-muted hover:bg-surface-2 hover:text-text',
  danger: 'bg-red-600 text-white hover:bg-red-700',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
  children?: ReactNode;
}

export function Button({ variant = 'secondary', icon: Icon, children, className = '', ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {Icon && <Icon size={18} strokeWidth={1.9} aria-hidden="true" />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  size?: 'md' | 'lg';
}

export function IconButton({ icon: Icon, label, active = false, size = 'md', className = '', ...rest }: IconButtonProps) {
  const dim = size === 'lg' ? 'h-12 w-12' : 'h-11 w-11';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full transition-colors disabled:pointer-events-none disabled:opacity-35 ${
        active ? 'bg-accent text-accent-contrast' : 'text-text hover:bg-surface-2'
      } ${className}`}
      {...rest}
    >
      <Icon size={size === 'lg' ? 22 : 20} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
