import { Check } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Wordmark } from '../brand/Logo';
import { BRAND } from '../brand/wordmark';
import { THEMES } from '../theme/themes';
import { useTheme } from '../theme/ThemeContext';
import { BackupSection } from '../settings/BackupSection';
import { OfflineSection, StorageSection } from '../settings/StorageSection';
import { useEffect } from 'react';

export function SettingsPage() {
  // "Jetzt sichern" from the library reminder jumps straight to the backup section.
  useEffect(() => {
    if (window.location.hash === '#sicherung') document.getElementById('sicherung')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const { theme, setTheme } = useTheme();

  return (
    <>
      <PageHeader title="Einstellungen" />
      <section className="px-10 pb-12 lg:px-14" aria-labelledby="design-heading">
        <h2 id="design-heading" className="mb-5 text-sm font-semibold tracking-wider text-muted uppercase">
          Design
        </h2>
        <div role="radiogroup" aria-label="Design" className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-5">
          {THEMES.map((t) => {
            const selected = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(t.id)}
                className={[
                  'overflow-hidden rounded-2xl border-2 bg-surface text-left transition-all',
                  selected ? 'border-accent shadow-soft' : 'border-border hover:border-muted',
                ].join(' ')}
              >
                <div className="relative h-32 p-4" style={{ background: t.background }}>
                  <div className="h-full w-16 rounded-md shadow-sm" style={{ background: t.surface }}>
                    <div className="space-y-1.5 p-2.5">
                      <div className="h-1.5 w-8 rounded" style={{ background: t.text, opacity: 0.85 }} />
                      <div className="h-1 w-10 rounded" style={{ background: t.text, opacity: 0.35 }} />
                      <div className="h-1 w-9 rounded" style={{ background: t.text, opacity: 0.35 }} />
                      <div className="h-1 w-6 rounded" style={{ background: t.accent }} />
                    </div>
                  </div>
                  {selected && (
                    <span className="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-contrast">
                      <Check size={16} strokeWidth={2.5} aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="px-4 py-3.5">
                  <div className="font-medium">{t.label}</div>
                  <div className="text-sm text-muted">{t.description}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      <div className="grid max-w-5xl gap-10 px-10 pb-16 lg:px-14">
        <div id="sicherung" className="scroll-mt-6">
          <BackupSection />
        </div>
        <StorageSection />
        <OfflineSection />
      </div>
      <section aria-label="Über" className="flex flex-col items-start gap-3 border-t border-border px-10 py-12 lg:px-14">
        <Wordmark className="h-9 text-text" />
        <p className="font-serif text-lg text-muted italic">{BRAND.slogan}</p>
        <p className="text-sm text-muted">Lokal und offline – deine Bücher und Lesedaten bleiben auf diesem Gerät.</p>
      </section>
    </>
  );
}
