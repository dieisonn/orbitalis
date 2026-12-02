import { dacBarras, dacNossoNumeroItau, dvNossoNumeroBradesco, fatorVencimento, itf25, linhaDigitavelDe, mod10, montarBoleto } from './boleto';

describe('boleto: dígitos e fator', () => {
  it('fator de vencimento (regra antiga e nova de 22/02/2025)', () => {
    expect(fatorVencimento('2000-12-06')).toBe(1156);
    expect(fatorVencimento('2000-12-30')).toBe(1180);
    expect(fatorVencimento('2025-02-21')).toBe(9999);
    expect(fatorVencimento('2025-02-22')).toBe(1000);
    expect(fatorVencimento('2025-02-24')).toBe(1002);
  });
  it('Bradesco: DV do nosso número (exemplos do manual, incluindo P)', () => {
    expect(dvNossoNumeroBradesco('19', '00000000002')).toBe('8');
    expect(dvNossoNumeroBradesco('19', '00000000001')).toBe('P');
    expect(dvNossoNumeroBradesco('19', '00000000006')).toBe('0');
  });
  it('Itaú: DAC do nosso número (exemplo do manual: 0057/72192/109/98712345 => 8)', () => {
    expect(dacNossoNumeroItau('0057', '72192', '109', '98712345')).toBe(8);
  });
  it('mod 10 e DAC do código de barras (exemplos do manual Santander e BB)', () => {
    expect(mod10('033990282')).toBe(7);
    expect(mod10('0335666124')).toBe(3);
    expect(mod10('5780020101')).toBe(4);
    expect(dacBarras('0339' + '2046' + '0000027371' + '9' + '0282033' + '5666124578002' + '0' + '101')).toBe(8);
  });
  it('linha digitável: exemplo do manual do Itaú', () => {
    // 341 9 6 1667 0000012345 | carteira 110, NN 12345678, DAC 8, agência 0057, conta 12345-7, 000
    const cb = '34196' + '1667' + '0000012345' + '110' + '12345678' + '8' + '0057' + '12345' + '7' + '000';
    expect(linhaDigitavelDe(cb)).toBe('34191.10121 34567.880058 71234.570001 6 16670000012345');
  });
  it('linha digitável: exemplo do manual do Santander', () => {
    const cb = '033' + '9' + '8' + '2046' + '0000027371' + '9' + '0282033' + '5666124578002' + '0' + '101';
    expect(linhaDigitavelDe(cb)).toBe('03399.02827 03356.661243 57800.201014 8 20460000027371');
  });
});

describe('boleto: montagem por banco', () => {
  it('Santander usa 8 posições do nosso número, com 5 zeros no código de barras', () => {
    const b = montarBoleto({ banco: '033', agencia: '0001', conta: '123', carteira: '101', codigoBeneficiario: '0282033' }, 12, 1030.5, '2026-12-20');
    expect(b.codigoBarras).toHaveLength(44);
    expect(b.codigoBarras.slice(19)).toBe('9' + '0282033' + '00000' + '00000012' + '0' + '101');
    expect(b.codigoBarras.slice(5, 9)).toBe(String(fatorVencimento('2026-12-20')).padStart(4, '0'));
    expect(b.codigoBarras.slice(9, 19)).toBe('0000103050');
    expect(b.chaveRetorno).toBe('00000012');
    expect(b.linhaDigitavel.replace(/\D/g, '')).toHaveLength(47);
  });
  it('Banco do Brasil: campo livre 000000 + convênio + sequencial + carteira', () => {
    const b = montarBoleto({ banco: '001', agencia: '1234', conta: '56789', carteira: '17', convenio: '1234567' }, 123, 10, '2026-12-20');
    expect(b.codigoBarras.slice(19)).toBe('000000' + '1234567' + '0000000123' + '17');
    expect(b.chaveRetorno).toBe('12345670000000123');
  });
  it('Bradesco e Itaú: campo livre e DV coerentes', () => {
    const br = montarBoleto({ banco: '237', agencia: '1234', conta: '7654321', carteira: '09' }, 1, 100, '2026-12-20');
    expect(br.codigoBarras.slice(19)).toBe('1234' + '09' + '00000000001' + '7654321' + '0');
    expect(br.nossoNumeroImpresso).toBe(`09/00000000001-${dvNossoNumeroBradesco('09', '00000000001')}`);
    const it = montarBoleto({ banco: '341', agencia: '0057', conta: '72192', carteira: '109' }, 98712345, 100, '2026-12-20');
    expect(it.codigoBarras.slice(19, 31)).toBe('109' + '98712345' + '8' );
    expect(it.nossoNumeroImpresso).toBe('109/98712345-8');
  });
  it('rejeita valor zero', () => { expect(() => montarBoleto({ banco: '237', agencia: '1', conta: '1', carteira: '09' }, 1, 0, '2026-12-20')).toThrow(); });
  it('ITF-25 tem início, fim e uma barra por elemento', () => {
    const { barras } = itf25('0123456789');
    expect(barras.slice(0, 4)).toEqual([1, 1, 1, 1]);
    expect(barras.slice(-3)).toEqual([3, 1, 1]);
    expect(barras).toHaveLength(4 + 5 * 10 + 3);
  });
});
