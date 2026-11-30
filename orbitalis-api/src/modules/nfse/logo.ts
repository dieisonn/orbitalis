/** Logo da empresa para o PDF: aceita data URL ou http(s); só PNG/JPEG (o PDF não desenha SVG). Falha em silêncio. */
export async function baixarLogo(url?: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    let buf: Buffer;
    const d = url.match(/^data:image\/(?:png|jpe?g);base64,(.+)$/i);
    if (d) buf = Buffer.from(d[1], 'base64');
    else if (/^https?:\/\//i.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) return null;
      buf = Buffer.from(await r.arrayBuffer());
    } else return null;
    const png = buf.subarray(0, 4).toString('hex') === '89504e47';
    const jpg = buf.subarray(0, 2).toString('hex') === 'ffd8';
    return buf.length < 3_000_000 && (png || jpg) ? buf : null;
  } catch {
    return null;
  }
}
