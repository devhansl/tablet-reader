import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3 } from 'lucide-react';
import { db } from '../db/db';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { BookCover } from '../library/components/BookCover';
import { formatPercent } from '../library/format';
import { DailyChart } from '../stats/DailyChart';
import { bookStats, dailySeries, dayKey, formatInUnit, goalStreak, libraryStats, msOnDay } from '../stats/stats';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { DailyGoalCard } from '../stats/DailyGoalCard';
import { useStatsPrefs, type TimeUnit } from '../stats/statsPrefs';

const UNIT_OPTIONS = [
  { value: 'min' as TimeUnit, label: 'Minuten' },
  { value: 'h' as TimeUnit, label: 'Stunden' },
  { value: 'd' as TimeUnit, label: 'Tage' },
  { value: 'y' as TimeUnit, label: 'Jahre' },
];

const RECENT_COUNT = 6;

function StatTile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1.5 font-serif text-3xl font-semibold tabular-nums">{value}</div>
      {detail && <div className="mt-1 text-sm text-muted">{detail}</div>}
    </div>
  );
}

export function StatsPage() {
  const books = useLiveQuery(() => db.books.toArray(), []);
  const days = useLiveQuery(() => db.readingDays.toArray(), []);
  const [prefs, setPrefs] = useStatsPrefs();
  const time = (ms: number) => formatInUnit(ms, prefs.unit);

  const summary = useMemo(() => (books && days ? libraryStats(books, days) : null), [books, days]);
  const series = useMemo(() => (days ? dailySeries(days, 30) : []), [days]);
  const recent = useMemo(
    () =>
      (books ?? [])
        .filter((b) => b.lastOpenedAt !== null)
        .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))
        .slice(0, RECENT_COUNT),
    [books],
  );

  if (!books || !days || !summary) return <PageHeader title="Statistik" subtitle="Lesezeit und Fortschritt" />;

  const hasData = days.length > 0 || recent.length > 0;
  const goal = (
    <div className="px-10 pb-8 lg:px-14">
      <DailyGoalCard
        goalMin={prefs.dailyGoalMin}
        todayMs={msOnDay(days, dayKey(Date.now()))}
        streak={goalStreak(days, prefs.dailyGoalMin * 60_000)}
        onGoalChange={(dailyGoalMin) => setPrefs({ dailyGoalMin })}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Statistik"
        subtitle="Lesezeit und Fortschritt"
        actions={<SegmentedControl label="Zeiteinheit" value={prefs.unit} options={UNIT_OPTIONS} onChange={(unit) => setPrefs({ unit })} />}
      />
      {goal}
      {!hasData ? (
        <EmptyState icon={BarChart3} title="Noch keine Lesedaten">
          Sobald du liest, erscheinen hier Lesezeit, Fortschritt und zuletzt gelesene Bücher.
        </EmptyState>
      ) : (
        <div className="space-y-8 px-10 pb-16 lg:px-14">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            <StatTile label="Lesezeit gesamt" value={time(summary.totalMs)} />
            <StatTile label="Letzte 7 Tage" value={time(summary.last7DaysMs)} />
            <StatTile label="Gelesene Seiten" value={summary.totalPages.toLocaleString('de-DE')} />
            <StatTile label="Lesefolge" value={summary.streak === 1 ? '1 Tag' : `${summary.streak} Tage`} detail="Tage in Folge mit ≥ 1 Min." />
            <StatTile label="Abgeschlossen" value={String(summary.finishedBooks)} detail={`${summary.startedBooks} angefangen`} />
          </div>

          <DailyChart points={series} goalMin={prefs.dailyGoalMin} />

          {recent.length > 0 && (
            <section aria-labelledby="recent-heading">
              <h2 id="recent-heading" className="mb-4 text-sm font-semibold tracking-wider text-muted uppercase">
                Zuletzt gelesen
              </h2>
              <ul className="grid gap-4 lg:grid-cols-2">
                {recent.map((book) => {
                  const stats = bookStats(book, days);
                  return (
                    <li key={book.id}>
                      <Link
                        to={`/lesen/${book.id}`}
                        className="flex gap-5 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-muted"
                      >
                        <BookCover book={book} className="w-20 shrink-0" showProgress={false} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{book.title}</div>
                          {book.author && <div className="truncate text-sm text-muted">{book.author}</div>}
                          <div className="mt-3 flex items-center gap-3">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                              <div className="h-full rounded-full bg-chart" style={{ width: `${Math.round(book.progress * 100)}%` }} />
                            </div>
                            <span className="text-sm tabular-nums">{formatPercent(book.progress)}</span>
                          </div>
                          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                            <dt className="text-muted">Lesezeit</dt>
                            <dd className="tabular-nums">{time(book.readingTimeMs)}</dd>
                            <dt className="text-muted">Verbleibend</dt>
                            <dd className="tabular-nums">
                              {stats.remainingPages === 0
                                ? 'Gelesen'
                                : `${stats.remainingPages} Seiten${stats.remainingMs !== null ? ` · ca. ${time(stats.remainingMs)}` : ''}`}
                            </dd>
                          </dl>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  );
}
