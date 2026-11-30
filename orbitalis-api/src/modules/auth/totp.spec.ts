import { base32Decode, base32Encode, hotp, verificarTotp, passoAtual } from './totp';

describe('TOTP', () => {
  const seg = Buffer.from('12345678901234567890');
  it('bate com os vetores do RFC 6238 (SHA-1)', () => {
    expect(hotp(seg, Math.floor(59 / 30), 8)).toBe('94287082');
    expect(hotp(seg, Math.floor(1111111109 / 30), 8)).toBe('07081804');
    expect(hotp(seg, Math.floor(20000000000 / 30), 8)).toBe('65353130');
  });
  it('base32 vai e volta', () => {
    const b = Buffer.from([1, 2, 3, 250, 251, 252, 0, 77]);
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
    expect(base32Encode(seg)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });
  it('aceita ±1 passo, recusa fora da janela e formato inválido', () => {
    const s = base32Encode(seg);
    const t = 1_700_000_000_000;
    const cod = hotp(seg, passoAtual(t));
    expect(verificarTotp(s, cod, t)).toBe(passoAtual(t));
    expect(verificarTotp(s, cod, t + 30_000)).toBe(passoAtual(t));
    expect(verificarTotp(s, cod, t + 90_000)).toBeNull();
    expect(verificarTotp(s, '12345', t)).toBeNull();
    expect(verificarTotp(s, 'abcdef', t)).toBeNull();
  });
});
