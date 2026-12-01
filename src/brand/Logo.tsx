import { BAR, BRAND, markLayout, STROKE } from './wordmark';

/**
 * "liesl" in the current theme: letters in the text colour, the dot on the i
 * and the reading-progress bar in the accent. `bar` adds the bar (as in the app icon).
 */
export function Logo({ className = '', bar = true, title = BRAND.name }: { className?: string; bar?: boolean; title?: string }) {
  const m = markLayout();
  const height = bar ? m.height : m.height - BAR.gap - BAR.stroke;
  return (
    <svg viewBox={`0 0 ${m.width} ${height}`} className={className} role="img" aria-label={title}>
      <g fill="none" strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
        <path d={m.word.d} stroke="currentColor" />
        <path d={m.word.accent} stroke="var(--c-accent)" strokeWidth={STROKE * 1.25} />
        {bar && (
          <>
            <path d={m.track} stroke="var(--c-border)" strokeWidth={BAR.stroke} />
            <path d={m.fill} stroke="var(--c-accent)" strokeWidth={BAR.stroke} />
          </>
        )}
      </g>
    </svg>
  );
}
