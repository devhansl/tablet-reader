import { BAR, BRAND, barPaths, inlineSize, inlineWords, STROKE, stackedLines, stackedSize } from './wordmark';

/** Lettering in the current theme: text colour, "hard" and progress in the accent. */
const strokeFor = (word: string) => (word === 'hard' ? 'var(--c-accent)' : 'currentColor');

/** Stacked mark "read / me / hard" with the reading-progress bar (same as the app icon). */
export function LogoMark({ className = '', title = BRAND.name }: { className?: string; title?: string }) {
  const { width, height, barY } = stackedSize();
  const bar = barPaths(width, barY);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label={title}>
      <g fill="none" strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
        {stackedLines().map((l) => (
          <path key={l.word} d={l.d} stroke={strokeFor(l.word)} />
        ))}
        <path d={bar.track} stroke="var(--c-border)" strokeWidth={BAR.stroke} />
        <path d={bar.fill} stroke="var(--c-accent)" strokeWidth={BAR.stroke} />
      </g>
    </svg>
  );
}

/** One-line wordmark "read me hard". */
export function Wordmark({ className = '', title = BRAND.name }: { className?: string; title?: string }) {
  const { width, height } = inlineSize();
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} role="img" aria-label={title}>
      <g fill="none" strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round">
        {inlineWords().map((w) => (
          <path key={w.word} d={w.d} stroke={strokeFor(w.word)} />
        ))}
      </g>
    </svg>
  );
}
