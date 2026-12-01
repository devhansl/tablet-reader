import { describe, expect, it } from 'vitest';
import { readablePieces, readingTextFrom, type TextPiece } from './readingText';

/** Lines of a column: [text, y]; font size 10.5 unless given. */
function column(x: number, lines: Array<[string, number, number?]>): TextPiece[] {
  return lines.map(([str, y, size = 10.5]) => ({ str, x, y, size, width: str.length * size * 0.45 }));
}

describe('readingTextFrom', () => {
  it('reads two columns in order, joins hyphenated words and skips smaller captions', () => {
    const pieces = [
      // pdf.js may deliver the right column first
      ...column(323, [
        ['Rechte Spalte beginnt hier und', 676],
        ['endet hier.', 663],
      ]),
      ...column(403, [
        ['Die Spielzeugautos in dieser An-', 158, 8],
        ['zeige sind ein Bild.', 147, 8],
      ]),
      ...column(83, [
        ['In seiner Jugend hatte er auf ei-', 676],
        ['nem Bauernhof gelebt.', 663],
      ]),
    ];
    expect(readingTextFrom(pieces, 842)).toBe('In seiner Jugend hatte er auf einem Bauernhof gelebt.\n\nRechte Spalte beginnt hier und endet hier.');
  });

  it('keeps word spaces of justified lines in one line (wide gaps between words)', () => {
    const pieces: TextPiece[] = [
      { str: 'schen', x: 324, y: 473, size: 10.5, width: 24 },
      { str: ' ', x: 348, y: 473, size: 10.5, width: 13 },
      { str: 'beabsichtigten', x: 361, y: 473, size: 10.5, width: 65 },
      ...column(324, [
        ['Man muss sorgfältig zwi-', 486],
        ['und unbeabsichtigten Handlungen.', 461],
        ['Noch eine Zeile.', 448],
      ]),
    ];
    expect(readingTextFrom(pieces, 842)).toBe('Man muss sorgfältig zwischen beabsichtigten und unbeabsichtigten Handlungen. Noch eine Zeile.');
  });

  it('skips caption paragraphs in body size, page numbers and recognition noise', () => {
    const pieces = column(80, [
      ['Abb. 12 Ein Mandala aus Tibet,', 700],
      ['gemalt im 18. Jahrhundert.', 688],
      ['Der eigentliche Text beginnt.', 640],
      ['v- •• •', 600],
      ['42', 60],
    ]);
    expect(readingTextFrom(pieces, 600)).toBe('Der eigentliche Text beginnt.');
  });

  it('uses the body size of the whole book: a page of captions only stays silent', () => {
    const captions = column(363, [
      ['Jede Gesellschaft hat ihre eigene Vorstellung', 660, 8],
      ['vom Paradies.', 649, 8],
    ]);
    expect(readingTextFrom(captions, 842)).not.toBe('');
    expect(readingTextFrom(captions, 842, 10.5)).toBe('');
  });

  it('tagged PDFs: leaves out marked picture captions, figures and headers/footers (artifacts)', () => {
    const items = [
      { type: 'beginMarkedContent', tag: 'Artifact' },
      { str: 'Kopfzeile' },
      { type: 'endMarkedContent' },
      { type: 'beginMarkedContentProps', tag: 'P' },
      { str: 'Text' },
      { type: 'beginMarkedContentProps', tag: 'Span' },
      { str: 'mit Betonung' },
      { type: 'endMarkedContent' },
      { type: 'endMarkedContent' },
      { type: 'beginMarkedContentProps', tag: 'Caption' },
      { str: 'Bildunterschrift' },
      { type: 'endMarkedContent' },
      { type: 'beginMarkedContentProps', tag: 'Figure' },
      { str: 'Text im Bild' },
      { type: 'endMarkedContent' },
      { str: 'Weiter' },
    ];
    expect(readablePieces<{ str: string }>(items).map((i) => i.str)).toEqual(['Text', 'mit Betonung', 'Weiter']);
  });
});
