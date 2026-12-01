/**
 * "liesl" – own monoline lettering (no font needed, renders identically in the
 * app and in the generated app icons). Plain TS without runtime types, so
 * scripts/build-icon.ts can run it directly with Node.
 *
 * Glyph grid: x-height from y=0 to the baseline y=40, ascenders up to y=-24.
 * Coordinates are stroke centre lines; `w` is the advance width. `accent` parts
 * (the dot on the i) are drawn in the accent colour.
 */
interface Glyph {
  d: string;
  w: number;
  accent?: string;
}

const GLYPHS: Record<string, Glyph> = {
  // Tall stem ending in a small rightward foot – the signature of the lettering.
  l: { d: 'M0 -24 V30 C0 36.5 3.5 40 10 40', w: 10 },
  i: { d: 'M0 2 V40', accent: 'M0 -15 V-14.9', w: 0 },
  e: { d: 'M0 20 H36 A18 18 0 1 0 30.5 33', w: 36 },
  s: {
    d: 'M30 8 C26.5 3.5 21.5 1.5 15.5 1.5 C8 1.5 2.5 5.5 2.5 11 C2.5 17 8.5 19 16 20.5 C25 22.3 31 25 31 30.5 C31 36.5 25 40 17 40 C10 40 4.5 37.5 1 33',
    w: 32,
  },
};

export const STROKE = 9;
const LETTER_GAP = 12;
/** Height of the lettering incl. ascenders and stroke. */
export const LINE_HEIGHT = 64 + STROKE;
/** Top of the lettering relative to the x-height line. */
export const ASCENT = 24 + STROKE / 2;

export interface WordPath {
  d: string;
  accent: string;
  width: number;
}

/** A word as paths, starting at x on the x-height line y. */
export function wordPath(word: string, x = 0, y = 0): WordPath {
  let cursor = 0;
  const parts: string[] = [];
  const accents: string[] = [];
  for (const ch of word) {
    const glyph = GLYPHS[ch];
    if (!glyph) throw new Error(`No glyph for "${ch}"`);
    parts.push(translate(glyph.d, x + cursor, y));
    if (glyph.accent) accents.push(translate(glyph.accent, x + cursor, y));
    cursor += glyph.w + LETTER_GAP;
  }
  return { d: parts.join(' '), accent: accents.join(' '), width: cursor - LETTER_GAP };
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
  name: 'Liesl',
  slogan: 'So good you’ll finish twice.',
  ink: '#151515',
  paper: '#ecece6',
  accent: '#f2b705',
};

/** Signature under the lettering: a reading-progress bar – grey track, accent fill. */
export const BAR = { gap: 20, stroke: 6, fill: 0.62, track: '#3a3a36' };

/** "liesl" with the progress bar underneath (logo and app icon). */
export function markLayout() {
  const word = wordPath('liesl', STROKE / 2, ASCENT);
  const width = word.width + STROKE;
  const barY = LINE_HEIGHT + BAR.gap + BAR.stroke / 2;
  const half = BAR.stroke / 2;
  return {
    word,
    width,
    height: LINE_HEIGHT + BAR.gap + BAR.stroke,
    track: `M${half} ${barY} H${width - half}`,
    fill: `M${half} ${barY} H${(width * BAR.fill).toFixed(1)}`,
  };
}

/** App icon: the mark centred on ink, sized to stay inside Android's mask safe zone. */
export function iconSvg(size = 512, rounded = true): string {
  const m = markLayout();
  const scale = (size * 0.58) / m.width;
  const ox = (size - m.width * scale) / 2;
  const oy = (size - m.height * scale) / 2;
  const paths =
    `<path d="${m.word.d}" stroke="${BRAND.paper}"/>` +
    `<path d="${m.word.accent}" stroke="${BRAND.accent}" stroke-width="${STROKE * 1.25}"/>` +
    `<path d="${m.track}" stroke="${BAR.track}" stroke-width="${BAR.stroke}"/>` +
    `<path d="${m.fill}" stroke="${BRAND.accent}" stroke-width="${BAR.stroke}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}"${
    rounded ? ` rx="${size * 0.22}"` : ''
  } fill="${BRAND.ink}"/><g transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>\n`;
}
