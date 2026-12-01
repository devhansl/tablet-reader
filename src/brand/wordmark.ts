/**
 * "readmehard" – own monoline lettering (no font needed, renders identically
 * in the app and in the generated app icons). Plain TS without runtime types,
 * so scripts/build-icon.ts can run it directly with Node.
 *
 * Glyph grid: x-height from y=0 to the baseline y=40, ascenders up to y=-24.
 * Coordinates are stroke centre lines; `w` is the advance width.
 */
interface Glyph {
  d: string;
  w: number;
}

const BOWL = 'M36 20 A18 18 0 1 0 0 20 A18 18 0 1 0 36 20';

const GLYPHS: Record<string, Glyph> = {
  r: { d: 'M0 40 V2 M0 22 C0 9 8 2 21 2', w: 21 },
  e: { d: 'M0 20 H36 A18 18 0 1 0 30.5 33', w: 36 },
  a: { d: `${BOWL} M36 2 V40`, w: 36 },
  d: { d: `${BOWL} M36 -24 V40`, w: 36 },
  m: { d: 'M0 40 V2 M0 14 A11 12 0 0 1 22 14 V40 M22 14 A11 12 0 0 1 44 14 V40', w: 44 },
  h: { d: 'M0 -24 V40 M0 18 A15 16 0 0 1 30 18 V40', w: 30 },
};

export const STROKE = 9;
const LETTER_GAP = 12;
const WORD_GAP = LETTER_GAP; // one word: "readmehard"
/** Height of one line of lettering incl. ascenders and stroke. */
export const LINE_HEIGHT = 64 + STROKE;
/** Top of the lettering relative to the x-height line. */
export const ASCENT = 24 + STROKE / 2;

export interface WordPath {
  word: string;
  d: string;
  width: number;
}

/** One word as a single path, starting at x=0 on the x-height line y=0. */
export function wordPath(word: string, x = 0, y = 0): WordPath {
  let cursor = 0;
  const parts: string[] = [];
  for (const ch of word) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`No glyph for "${ch}"`);
    parts.push(translate(glyph.d, x + cursor, y));
    cursor += glyph.w + LETTER_GAP;
  }
  return { word, d: parts.join(' '), width: cursor - LETTER_GAP };
}

/** Moves absolute path commands (M, V, H, C, A) by dx/dy. */
function translate(d: string, dx: number, dy: number): string {
  const tokens = d.match(/[MVHCA]|-?\d+(?:\.\d+)?/g) ?? [];
  const out: string[] = [];
  let cmd = '';
  let index = 0;
  for (const token of tokens) {
    if (/[A-Z]/.test(token)) {
      cmd = token;
      index = 0;
      out.push(token);
      continue;
    }
    const n = Number(token);
    let value = n;
    if (cmd === 'H') value = n + dx;
    else if (cmd === 'V') value = n + dy;
    else if (cmd === 'M' || cmd === 'C') value = n + (index % 2 === 0 ? dx : dy);
    else if (cmd === 'A') {
      const slot = index % 7;
      if (slot === 5) value = n + dx;
      else if (slot === 6) value = n + dy;
    }
    index++;
    out.push(String(Math.round(value * 100) / 100));
  }
  return out.join(' ');
}

export const BRAND = {
  name: 'readmehard',
  slogan: 'So good you’ll finish twice.',
  ink: '#151515',
  paper: '#ecece6',
  accent: '#f2b705',
};

/** Stacked mark: "read" / "me" / "hard", left aligned; "hard" in the accent. */
export function stackedLines(lineGap = 14): Array<WordPath & { y: number }> {
  return ['read', 'me', 'hard'].map((word, i) => {
    const y = ASCENT + i * (LINE_HEIGHT + lineGap);
    return { ...wordPath(word, STROKE / 2, y), y };
  });
}

/** Signature: a reading-progress bar under the mark – grey track, accent fill. */
export const BAR = { gap: 18, stroke: 6, fill: 0.62, track: '#3a3a36' };

export function stackedSize(lineGap = 14) {
  const lines = stackedLines(lineGap);
  const width = Math.max(...lines.map((l) => l.width)) + STROKE;
  const text = 3 * LINE_HEIGHT + 2 * lineGap;
  return { width, height: text + BAR.gap + BAR.stroke, barY: text + BAR.gap + BAR.stroke / 2 };
}

/** Track and filled part of the progress bar as paths (x from the left edge of the mark). */
export function barPaths(width: number, barY: number) {
  const half = BAR.stroke / 2;
  return { track: `M${half} ${barY} H${width - half}`, fill: `M${half} ${barY} H${(width * BAR.fill).toFixed(1)}` };
}

/** Horizontal wordmark "readmehard" on one line. */
export function inlineWords(): WordPath[] {
  let x = STROKE / 2;
  return ['read', 'me', 'hard'].map((word) => {
    const path = wordPath(word, x, ASCENT);
    x += path.width + WORD_GAP;
    return path;
  });
}

export function inlineSize() {
  const words = inlineWords();
  return { width: words.reduce((s, w) => s + w.width, 0) + WORD_GAP * (words.length - 1) + STROKE, height: LINE_HEIGHT };
}

/** App icon: stacked mark centred on ink, sized to stay inside Android's mask safe zone. */
export function iconSvg(size = 512, rounded = true): string {
  const { width, height, barY } = stackedSize();
  const scale = (size * 0.56) / height;
  const ox = (size - width * scale) / 2;
  const oy = (size - height * scale) / 2;
  const bar = barPaths(width, barY);
  const paths =
    stackedLines()
      .map((l) => `<path d="${l.d}" stroke="${l.word === 'hard' ? BRAND.accent : BRAND.paper}"/>`)
      .join('') +
    `<path d="${bar.track}" stroke="${BAR.track}" stroke-width="${BAR.stroke}"/>` +
    `<path d="${bar.fill}" stroke="${BRAND.accent}" stroke-width="${BAR.stroke}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}"${
    rounded ? ` rx="${size * 0.22}"` : ''
  } fill="${BRAND.ink}"/><g transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>\n`;
}
