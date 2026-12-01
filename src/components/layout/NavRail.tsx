import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '../../app/navigation';

/** Vertical navigation rail – tablet-first, works in portrait and landscape. */
export function NavRail() {
  return (
    <nav
      aria-label="Hauptnavigation"
      className="flex w-24 shrink-0 flex-col items-center gap-2 border-r border-border bg-surface py-6"
      style={{ paddingTop: 'max(1.5rem, env(safe-area-inset-top))' }}
    >
      <div className="mb-6 font-serif text-2xl font-semibold tracking-tight" aria-hidden="true">
        F<span className="text-accent">.</span>
      </div>
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) =>
            [
              'group flex w-20 flex-col items-center gap-1.5 rounded-2xl py-3 text-xs font-medium transition-colors',
              isActive ? 'text-text' : 'text-muted hover:text-text',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={[
                  'flex h-9 w-14 items-center justify-center rounded-full transition-colors',
                  isActive ? 'bg-accent text-accent-contrast' : 'group-hover:bg-surface-2',
                ].join(' ')}
              >
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
