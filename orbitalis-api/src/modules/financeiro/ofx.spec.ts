import { lerOfx, valorOfx } from './ofx';

describe('ofx', () => {
  it('lê SGML e XML, créditos e débitos', () => {
    const sgml = `OFXHEADER:100\n<OFX><FI><ORG>Banco X</FI><STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261125120000[-3:BRT]\n<TRNAMT>1500.50\n<FITID>A1\n<MEMO>PIX CLIENTE\n</STMTTRN>\n<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261126<TRNAMT>-80,00<FITID>B2<NAME>LUZ</STMTTRN></OFX>`;
    const r = lerOfx(sgml);
    expect(r.transacoes).toEqual([
      { fitid: 'A1', data: '2026-11-25', valor: 1500.5, descricao: 'PIX CLIENTE' },
      { fitid: 'B2', data: '2026-11-26', valor: -80, descricao: 'LUZ' },
    ]);
    const xml = `<OFX><STMTTRN><DTPOSTED>20261101</DTPOSTED><TRNAMT>-10.00</TRNAMT><FITID>Z</FITID></STMTTRN></OFX>`;
    expect(lerOfx(xml).transacoes[0].valor).toBe(-10);
  });
  it('valores', () => {
    expect(valorOfx('-1.234,56')).toBe(-1234.56);
    expect(valorOfx('1234.56')).toBe(1234.56);
    expect(Number.isNaN(valorOfx('abc'))).toBe(true);
  });
});
