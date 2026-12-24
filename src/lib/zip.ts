// Builds a zip in the browser piece by piece, so that a large export does not have to fit in memory as one text.
const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
async function crc32(b: Blob): Promise<number> {
  let c = 0xffffffff;
  const r = b.stream().getReader();
  for (let x = await r.read(); !x.done; x = await r.read()) { const v = x.value; for (let i = 0; i < v.length; i++) c = T[(c ^ v[i]) & 255] ^ (c >>> 8); }
  return (c ^ 0xffffffff) >>> 0;
}
/** The classic zip format ends at 4 GB; stop well before it. */
export const ZIP_MAX = 3_500_000_000;

export class Zip {
  private parts: BlobPart[] = [];
  private dir: BlobPart[] = [];
  private count = 0;
  private dirSize = 0;
  size = 0;
  async add(name: string, data: Blob, pack = true): Promise<void> {
    const crc = await crc32(data), body = pack ? await new Response(data.stream().pipeThrough(new CompressionStream('deflate-raw'))).blob() : data;
    const n = new TextEncoder().encode(name), d = new Date(), at = this.size;
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const write = (len: number, sig: number, from: number) => {
      const v = new DataView(new ArrayBuffer(len));
      v.setUint32(0, sig, true); v.setUint16(from, 20, true); v.setUint16(from + 2, 0x0800, true); v.setUint16(from + 4, pack ? 8 : 0, true); v.setUint16(from + 6, time, true); v.setUint16(from + 8, day, true);
      v.setUint32(from + 10, crc, true); v.setUint32(from + 14, body.size, true); v.setUint32(from + 18, data.size, true); v.setUint16(from + 22, n.length, true);
      return v;
    };
    const head = write(30, 0x04034b50, 4), cd = write(46, 0x02014b50, 6);
    cd.setUint16(4, 20, true); cd.setUint32(42, at, true);
    this.parts.push(head.buffer as ArrayBuffer, n, body); this.dir.push(cd.buffer as ArrayBuffer, n);
    this.size += 30 + n.length + body.size; this.dirSize += 46 + n.length; this.count++;
  }
  finish(type = 'application/zip'): Blob {
    const v = new DataView(new ArrayBuffer(22));
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.count, true); v.setUint16(10, this.count, true); v.setUint32(12, this.dirSize, true); v.setUint32(16, this.size, true);
    return new Blob([...this.parts, ...this.dir, v.buffer as ArrayBuffer], { type });
  }
}
