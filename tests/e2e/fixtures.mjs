// Generates the PDFs used by the browser tests (no binary fixtures in the repo).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Minimal PDF writer: objects are strings, page content streams are latin1 text. */
function buildPdf({ pages, title, author = 'Testdaten', outline = [] }) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const catalog = add('');
  const pagesObj = add('');
  const fonts = {
    F1: add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),
    F2: add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>'),
  };
  const kids = [];
  for (const content of pages) {
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fonts.F1} 0 R /F2 ${fonts.F2} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  let outlines = '';
  if (outline.length) {
    const root = add('');
    const ids = outline.map(() => add(''));
    outline.forEach(([label, page], i) => {
      const links = `${i > 0 ? `/Prev ${ids[i - 1]} 0 R ` : ''}${i < ids.length - 1 ? `/Next ${ids[i + 1]} 0 R ` : ''}`;
      objects[ids[i] - 1] = `<< /Title (${label}) /Parent ${root} 0 R ${links}/Dest [${kids[page - 1]} 0 R /Fit] >>`;
    });
    objects[root - 1] = `<< /Type /Outlines /First ${ids[0]} 0 R /Last ${ids.at(-1)} 0 R /Count ${ids.length} >>`;
    outlines = ` /Outlines ${root} 0 R`;
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R${outlines} >>`;
  objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${title}) /Author (${author}) >>`);
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/** Text book: big page number, 30 lines per page, title page, chapters in the outline. */
function novel(count, title) {
  const pages = [];
  for (let i = 1; i <= count; i++) {
    if (i === 1) {
      pages.push(`BT /F1 40 Tf 80 600 Td (${title}) Tj ET 0.2 0.3 0.7 rg 80 300 435 40 re f`);
      continue;
    }
    let s = `BT /F1 120 Tf 200 450 Td (${i}) Tj ET 0.3 0.3 0.3 rg`;
    for (let l = 0; l < 30; l++) s += `\nBT /F1 11 Tf 60 ${780 - l * 22} Td (Seite ${i}, Zeile ${l + 1}: Lorem ipsum dolor sit amet${i === 23 && l === 4 ? ' Schatzkarte' : ''}.) Tj ET`;
    pages.push(s);
  }
  return pages;
}

/** Text block at a different position on every page (like book scans). */
function wandering(count) {
  return Array.from({ length: count }, (_, k) => {
    const p = k + 1;
    const x = p % 2 ? 300 : 60;
    const y = 330 + ((p * 47) % 160);
    let s = `0.8 0.8 0.8 RG ${x} ${y} 235 330 re S BT /F2 9 Tf 0 0 0 rg ${x + 7} ${y + 315} Td 11 TL (Seite ${p}) Tj T* T* `;
    for (let l = 0; l < 26; l++) s += `(Zeile ${l + 1} des Textes auf Seite ${p}, verschoben gesetzt.) ' `;
    return `${s}ET`;
  });
}

export function writeFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  const files = {
    roman: ['roman.pdf', buildPdf({ title: 'Roman der Woche', author: 'Erika Musterfrau', pages: novel(40, 'Roman der Woche'), outline: [['Anfang', 1], ['Kapitel Zwei', 10], ['Kapitel Drei', 30]] })],
    atlas: ['atlas.pdf', buildPdf({ title: 'Atlas', pages: novel(12, 'Atlas') })],
    wandering: ['wandernd.pdf', buildPdf({ title: 'Wandernder Text', pages: wandering(12) })],
  };
  const paths = {};
  for (const [key, [name, data]] of Object.entries(files)) {
    paths[key] = join(dir, name);
    writeFileSync(paths[key], data);
  }
  // Same content as roman.pdf under another name (duplicate detection).
  paths.romanCopy = join(dir, 'roman-kopie.pdf');
  writeFileSync(paths.romanCopy, files.roman[1]);
  return paths;
}
