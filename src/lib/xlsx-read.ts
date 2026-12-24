// Reads the first sheet of an .xlsx file without a library. Numbers stay numbers (a date is a day number in Excel), everything else is text.
import { inflateRawSync } from 'zlib';

const MAX = 60_000_000; // unpacked size of one part: a small file must not be able to fill the memory
const text = (s: string) => s.replace(/&(?:lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (m, d, h) => (d || h ? String.fromCodePoint(Math.min(0x10ffff, parseInt(d ?? h, d ? 10 : 16))) : ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' } as Record<string, string>)[m.toLowerCase()] ?? m));
const runs = (s: string) => Array.from(s.replace(/<rPh[\s>][\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g), (m) => text(m[1])).join('');

function parts(b: Buffer): (name: string) => string | null {
  let e = b.length - 22;
  while (e >= 0 && e > b.length - 65_600 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0 || b.readUInt32LE(e) !== 0x06054b50) throw new Error('not a spreadsheet');
  const dir = new Map<string, number>();
  for (let i = 0, p = b.readUInt32LE(e + 16); i < b.readUInt16LE(e + 10); i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('not a spreadsheet');
    const n = b.readUInt16LE(p + 28);
    dir.set(b.toString('utf8', p + 46, p + 46 + n), p);
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return (name) => {
    const p = dir.get(name);
    if (p === undefined) return null;
    const at = b.readUInt32LE(p + 42), from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(from, from + b.readUInt32LE(p + 20));
    return (b.readUInt16LE(p + 10) === 0 ? raw : inflateRawSync(raw, { maxOutputLength: MAX })).toString('utf8');
  };
}

export function readXlsx(file: Buffer): (string | number)[][] {
  const part = parts(file);
  // The first sheet in the order of the workbook; its file can have any name.
  const rid = /<sheet\s[^>]*?r:id="([^"]+)"/.exec(part('xl/workbook.xml') ?? '')?.[1];
  const rel = rid && Array.from((part('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\s[^>]*>/g), (m) => m[0]).find((r) => r.includes(`Id="${rid}"`));
  const target = rel && /Target="([^"]+)"/.exec(rel)?.[1];
  const xml = part(target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml');
  if (!xml) throw new Error('not a spreadsheet');
  const shared = Array.from((part('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g), (m) => runs(m[1]));
  const rows: (string | number)[][] = [];
  for (const r of Array.from(xml.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g))) {
    const no = Number(/\sr="(\d+)"/.exec(r[1] ?? '')?.[1] ?? rows.length + 1);
    if (no > 200_000) throw new Error('not a spreadsheet');
    while (rows.length < no - 1) rows.push([]);
    const row: (string | number)[] = [];
    for (const c of Array.from((r[2] ?? '').matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g))) {
      const ref = /\sr="([A-Z]{1,3})\d+"/.exec(c[1] ?? '')?.[1], type = /\st="(\w+)"/.exec(c[1] ?? '')?.[1], body = c[2] ?? '';
      const col = ref ? Array.from(ref).reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
      while (row.length < col) row.push('');
      const v = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body)?.[1];
      row.push(type === 'inlineStr' ? runs(body) : v === undefined ? '' : type === 's' ? shared[Number(v)] ?? '' : !type || type === 'n' ? Number(v) : text(v));
    }
    rows.push(row);
  }
  return rows;
}
