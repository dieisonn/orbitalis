import { createHmac, randomBytes } from 'crypto';

/** TOTP (RFC 6238): HMAC-SHA1, passo de 30 s, 6 dígitos — compatível com Google Authenticator, Microsoft Authenticator, Authy, 1Password. */

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0, valor = 0, saida = '';
  for (const b of buf) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) { saida += ALFABETO[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) saida += ALFABETO[(valor << (5 - bits)) & 31];
  return saida;
}

export function base32Decode(txt: string): Buffer {
  let bits = 0, valor = 0;
  const bytes: number[] = [];
  for (const c of txt.replace(/=+$/, '').toUpperCase()) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error('base32 inválido');
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) { bytes.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}

export const novoSegredo = () => base32Encode(randomBytes(20));

export function hotp(segredo: Buffer, contador: number, digitos = 6): string {
  const c = Buffer.alloc(8);
  c.writeBigUInt64BE(BigInt(contador));
  const h = createHmac('sha1', segredo).update(c).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digitos).padStart(digitos, '0');
}

export const passoAtual = (agoraMs = Date.now()) => Math.floor(agoraMs / 30_000);

/** Confere o código em ±1 passo (relógio do celular desajustado). Devolve o passo que bateu, ou null. */
export function verificarTotp(segredoBase32: string, codigo: string, agoraMs = Date.now()): number | null {
  const limpo = (codigo ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(limpo)) return null;
  const seg = base32Decode(segredoBase32);
  const atual = passoAtual(agoraMs);
  for (const p of [atual, atual - 1, atual + 1]) {
    if (hotp(seg, p) === limpo) return p;
  }
  return null;
}

export const otpauthUri = (emissor: string, conta: string, segredo: string) =>
  `otpauth://totp/${encodeURIComponent(emissor)}:${encodeURIComponent(conta)}?secret=${segredo}&issuer=${encodeURIComponent(emissor)}&algorithm=SHA1&digits=6&period=30`;
