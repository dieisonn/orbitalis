import { brCodePix, crc16, normalizarChavePix } from './pix';

describe('pix', () => {
  it('CRC16/CCITT-FALSE confere com o vetor padrão', () => { expect(crc16('123456789')).toBe('29B1'); });
  it('monta o BR Code com CRC válido', () => {
    const c = brCodePix({ chave: '11.222.333/0001-81', beneficiario: 'Empresa Ação & Cia', cidade: 'Patos de Minas', valor: 150.5, txid: 'L0001' });
    expect(c.startsWith('000201')).toBe(true);
    expect(c).toContain('0014br.gov.bcb.pix0114112223330001815204');
    expect(c).toContain('5406150.50');
    expect(c).toContain('5916Empresa Acao Cia');
    expect(c).toContain('6014Patos de Minas');
    expect(crc16(c.slice(0, -4))).toBe(c.slice(-4));
  });
  it('normaliza chaves', () => {
    expect(normalizarChavePix('Fulano@Mail.com')).toBe('fulano@mail.com');
    expect(normalizarChavePix('+55 (34) 99999-0000')).toBe('+5534999990000');
    expect(() => normalizarChavePix('123')).toThrow(/inválida/);
  });
});
