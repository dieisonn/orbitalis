import { gerarRemessa400, TituloRemessa } from './remessa';
import { montarBoleto, nossoNumero, ContaBoleto } from './boleto';
import { lerRetornoCnab400 } from './cnab';

const emp = { nome: 'ACCO Soluções em Climatização Ltda', documento: '12345678000199' };
const tit = (c: ContaBoleto, seq: number): TituloRemessa => {
  const n = nossoNumero(c, seq);
  return { seuNumero: 'L123', nossoCampo: n.campo, nossoDv: n.dv, vencimento: '2026-12-20', emissao: '2026-12-02', valor: 1030.5, jurosDia: 0.34, multaPct: 2,
    pagador: { nome: 'João da Silva Ação Ltda', documento: '98765432000110', endereco: 'Rua das Flores, 100 - Centro 74000-123', cidade: 'Goiânia', uf: 'GO', cep: null } };
};
const contas: ContaBoleto[] = [
  { banco: '237', agencia: '1234', conta: '7654321', contaDv: '5', carteira: '09', convenio: '123456' },
  { banco: '341', agencia: '0057', conta: '72192', carteira: '109' },
  { banco: '033', agencia: '0001', conta: '12345678', carteira: '101', convenio: '1234567890', codigoBeneficiario: '0282033' },
  { banco: '001', agencia: '1234', agenciaDv: '5', conta: '56789', contaDv: 'X', carteira: '17', convenio: '1234567' },
];

describe('remessa CNAB 400', () => {
  it.each(contas)('banco $banco: todas as linhas têm 400 posições, header/detalhe/trailer', (c) => {
    const txt = gerarRemessa400(c, emp, [tit(c, 7), tit(c, 8)], 1, '2026-12-02');
    const linhas = txt.trimEnd().split('\r\n');
    expect(linhas).toHaveLength(4);
    linhas.forEach((l) => expect(l).toHaveLength(400));
    expect(linhas[0].slice(0, 9)).toBe('01REMESSA');
    expect(linhas[1][0]).toBe(c.banco === '001' ? '7' : '1');
    expect(linhas[3][0]).toBe('9');
    expect(linhas[3].slice(394)).toBe('000004');
    expect(linhas[1].slice(394)).toBe('000002');
    expect(linhas[1]).not.toMatch(/[^\x20-\x7E]/);
  });
  it('campos principais do detalhe estão nas posições do manual', () => {
    for (const c of contas) {
      const d = gerarRemessa400(c, emp, [tit(c, 7)], 1, '2026-12-02').split('\r\n')[1];
      expect(d.slice(108, 110)).toBe('01'); // ocorrência: entrada de título
      expect(d.slice(110, 120).trim()).toBe('L123');
      expect(d.slice(120, 126)).toBe('201226');
      expect(d.slice(126, 139)).toBe('0000000103050');
      expect(d.slice(150, 156)).toBe('021226');
      expect(d.slice(218, 234)).toBe('0298765432000110');
    }
    const brad = gerarRemessa400(contas[0], emp, [tit(contas[0], 7)], 1, '2026-12-02').split('\r\n')[1];
    expect(brad.slice(70, 82)).toBe('00000000007' + nossoNumero(contas[0], 7).dv);
    expect(brad.slice(20, 37)).toBe('0' + '009' + '01234' + '7654321' + '5');
    expect(brad.slice(65, 70)).toBe('20200');
    expect(brad.slice(326, 334)).toBe('74000123'.slice(0, 5) + '   '.slice(0, 0) + '123');
    const itau = gerarRemessa400(contas[1], emp, [tit(contas[1], 7)], 1, '2026-12-02').split('\r\n')[1];
    expect(itau.slice(62, 70)).toBe('00000007');
    expect(itau.slice(83, 86)).toBe('109');
    const bb = gerarRemessa400(contas[3], emp, [tit(contas[3], 7)], 1, '2026-12-02').split('\r\n')[1];
    expect(bb.slice(63, 80)).toBe('12345670000000007');
    expect(bb.slice(31, 38)).toBe('1234567');
    const san = gerarRemessa400(contas[2], emp, [tit(contas[2], 7)], 1, '2026-12-02').split('\r\n')[1];
    expect(san.slice(62, 70)).toBe('00000007');
    expect(san.slice(77, 82)).toBe('40200');
    expect(san.slice(101, 107)).toBe('211226');
  });
  it('o nosso número da remessa é o mesmo que o retorno devolve (casa com o boleto)', () => {
    const c = contas[0];
    const b = montarBoleto(c, 7, 1030.5, '2026-12-20');
    // simula o retorno do Bradesco para esse título
    const l = new Array(400).fill(' ');
    const put = (i: number, s: string) => s.split('').forEach((ch, k) => (l[i - 1 + k] = ch));
    put(1, '02RETORNO'); put(77, '237');
    const h = l.join('');
    const d = new Array(400).fill(' ');
    const putd = (i: number, s: string) => s.split('').forEach((ch, k) => (d[i - 1 + k] = ch));
    putd(1, '1'); putd(71, b.chaveRetorno); putd(109, '06'); putd(111, '201226'); putd(254, '0000000103050'); putd(296, '211226');
    const r = lerRetornoCnab400([h, d.join('')].join('\n'));
    expect(r.transacoes[0].fitid).toBe(b.chaveRetorno);
  });
  it('sem títulos é erro', () => { expect(() => gerarRemessa400(contas[0], emp, [], 1, '2026-12-02')).toThrow(); });
});
