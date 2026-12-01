import { useId, useRef, useState } from 'react';
import { Table2 } from 'lucide-react';
import { useElementSize } from '../reader/hooks';
import { formatDuration, type DailyPoint } from './stats';

const HEIGHT = 220;
const AXIS_W = 44;
const AXIS_H = 26;
const TOP = 12;
const GAP = 2;

const dayFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric' });
const longDayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long' });

function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

/** Round the axis maximum up to a readable minute value. */
export function niceMax(minutes: number): number {
  if (minutes <= 10) return 10;
  const steps = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720];
  return steps.find((s) => s >= minutes) ?? Math.ceil(minutes / 120) * 120;
}

/** Bar path with 4px rounded top, flat on the baseline. */
function barPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Single-series bar chart of daily reading minutes with hover tooltip and table view. */
export function DailyChart({ points, goalMin = 0 }: { points: readonly DailyPoint[]; goalMin?: number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { width } = useElementSize(wrapRef);
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();

  const minutes = points.map((p) => p.ms / 60_000);
  const max = niceMax(Math.max(0, goalMin, ...minutes));
  const plotW = Math.max(0, width - AXIS_W);
  const plotH = HEIGHT - AXIS_H - TOP;
  const slot = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(1, slot - GAP);
  const ticks = [0, max / 2, max];
  const hovered = hover !== null ? points[hover] : undefined;

  return (
    <figure className="rounded-2xl border border-border bg-surface p-6" aria-labelledby={titleId}>
      <div className="mb-4 flex items-center justify-between gap-4">
        <figcaption id={titleId} className="font-medium">
          Lesezeit pro Tag · letzte {points.length} Tage
        </figcaption>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          aria-pressed={showTable}
          className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm text-muted hover:bg-surface-2 hover:text-text"
        >
          <Table2 size={16} aria-hidden="true" />
          {showTable ? 'Diagramm' : 'Tabelle'}
        </button>
      </div>

      {showTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-left text-muted">
              <tr>
                <th className="py-2 font-medium">Tag</th>
                <th className="py-2 text-right font-medium">Lesezeit</th>
                <th className="py-2 text-right font-medium">Seiten</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {[...points].reverse().map((p) => (
                <tr key={p.day}>
                  <td className="py-1.5">{longDayFormat.format(parseDay(p.day))}</td>
                  <td className="py-1.5 text-right">{formatDuration(p.ms)}</td>
                  <td className="py-1.5 text-right">{p.pages}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrapRef} className="relative" onPointerLeave={() => setHover(null)}>
          {width > 0 && (
            <svg width={width} height={HEIGHT} role="img" aria-label={`Balkendiagramm der Lesezeit pro Tag, Maximum ${Math.round(Math.max(0, ...minutes))} Minuten`}>
              {ticks.map((t) => {
                const y = TOP + plotH - (t / max) * plotH;
                return (
                  <g key={t}>
                    <line x1={AXIS_W} x2={width} y1={y} y2={y} stroke="var(--c-border)" strokeWidth={1} />
                    <text x={AXIS_W - 8} y={y + 4} textAnchor="end" fontSize={11} fill="var(--c-muted)">
                      {t >= 60 && t % 60 === 0 ? `${t / 60} h` : `${Math.round(t)} m`}
                    </text>
                  </g>
                );
              })}
              {points.map((p, i) => {
                const h = (minutes[i]! / max) * plotH;
                const x = AXIS_W + i * slot + GAP / 2;
                const showLabel = (points.length - 1 - i) % 7 === 0;
                return (
                  <g key={p.day}>
                    {h > 0 && (
                      <path
                        d={barPath(x, TOP + plotH - Math.max(h, 2), barW, Math.max(h, 2))}
                        fill="var(--c-chart)"
                        opacity={hover === null || hover === i ? 1 : 0.45}
                      />
                    )}
                    {showLabel && (
                      <text x={x + barW / 2} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="var(--c-muted)">
                        {dayFormat.format(parseDay(p.day))}
                      </text>
                    )}
                    {/* Hit target spans the full column, larger than the bar. */}
                    <rect
                      x={AXIS_W + i * slot}
                      y={TOP}
                      width={slot}
                      height={plotH}
                      fill="transparent"
                      onPointerEnter={() => setHover(i)}
                      onPointerDown={() => setHover(i)}
                    />
                  </g>
                );
              })}
              {/* Above the bars, so the goal stays visible where a day reaches it. */}
              {goalMin > 0 && (
                <g data-testid="goal-line" pointerEvents="none">
                  {/* Dark band underneath keeps the dashes readable on top of the bars. */}
                  <line
                    x1={AXIS_W}
                    x2={width}
                    y1={TOP + plotH - (goalMin / max) * plotH}
                    y2={TOP + plotH - (goalMin / max) * plotH}
                    stroke="var(--c-surface)"
                    strokeOpacity={0.85}
                    strokeWidth={4}
                  />
                  <line
                    x1={AXIS_W}
                    x2={width}
                    y1={TOP + plotH - (goalMin / max) * plotH}
                    y2={TOP + plotH - (goalMin / max) * plotH}
                    stroke="var(--c-text)"
                    strokeOpacity={0.9}
                    strokeWidth={1.5}
                    strokeDasharray="5 4"
                  />
                  <text x={width - 4} y={TOP + plotH - (goalMin / max) * plotH - 6} textAnchor="end" fontSize={11} fill="var(--c-muted)">
                    Ziel {goalMin} Min.
                  </text>
                </g>
              )}
            </svg>
          )}
          {hovered && hover !== null && (
            <div
              role="tooltip"
              className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-border bg-surface px-3 py-2 text-sm whitespace-nowrap shadow-soft"
              style={{ left: Math.min(Math.max(AXIS_W + hover * slot + slot / 2, 80), width - 80) }}
            >
              <div className="font-medium">{longDayFormat.format(parseDay(hovered.day))}</div>
              <div className="text-muted tabular-nums">
                {formatDuration(hovered.ms)} · {hovered.pages} {hovered.pages === 1 ? 'Seite' : 'Seiten'}
              </div>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
