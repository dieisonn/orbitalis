/** Logo da empresa para o PDF: data URL ou http(s). PNG/JPEG vão direto; SVG, WebP e GIF são convertidos para PNG. Falha em silêncio (o PDF usa o nome da empresa). */
export async function baixarLogo(url?: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    let buf: Buffer;
    const d = url.match(/^data:image\/[a-z+.-]+;base64,(.+)$/i);
    if (d) buf = Buffer.from(d[1], 'base64');
    else if (/^https?:\/\//i.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Orbitalis/1.0)', Accept: 'image/*' } });
      if (!r.ok) { console.warn(`[logo] ${r.status} ao baixar ${url}`); return null; }
      buf = Buffer.from(await r.arrayBuffer());
    } else return null;
    if (buf.length > 5_000_000) return null;
    const png = buf.subarray(0, 4).toString('hex') === '89504e47';
    const jpg = buf.subarray(0, 2).toString('hex') === 'ffd8';
    if (png || jpg) return buf;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const sharp = require('sharp');
    return await sharp(buf, { density: 200 }).resize({ width: 800, withoutEnlargement: true }).png().toBuffer();
  } catch (e) {
    console.warn('[logo] não foi possível usar o logo no PDF:', (e as Error).message);
    return null;
  }
}
