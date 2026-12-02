import { lerRetornoBancario, lerRetornoCnab240, lerRetornoCnab400, pareceCnab240, pareceCnab400 } from './cnab';

const pad = (s: string, n = 240) => s.padEnd(n, ' ').slice(0, n);
function segT(mov: string, nosso: string, seu: string) {
  const l = new Array(240).fill(' ');
  const put = (ini: number, txt: string) => txt.split('').forEach((c, i) => (l[ini - 1 + i] = c));
  put(1, '341'); put(4, '0001'); put(8, '3'); put(14, 'T'); put(16, mov); put(38, nosso.padEnd(20)); put(59, seu.padEnd(15));
  return l.join('');
}
function segU(pago: string, data: string) {
  const l = new Array(240).fill(' ');
  const put = (ini: number, txt: string) => txt.split('').forEach((c, i) => (l[ini - 1 + i] = c));
  put(1, '341'); put(8, '3'); put(14, 'U'); put(78, pago.padStart(15, '0')); put(138, data); put(146, data);
  return l.join('');
}
describe('cnab240 retorno', () => {
  it('lê liquidações e ignora outros movimentos', () => {
    const arq = [pad('34100000'), pad('34100011R'), segT('06', '123456', 'FAT-12'), segU('15050', '25112026'), segT('02', '999', 'X'), segU('100', '25112026'), pad('34199999')].join('\r\n');
    expect(pareceCnab240(arq)).toBe(true);
    const r = lerRetornoCnab240(arq);
    expect(r.banco).toBe('341');
    expect(r.transacoes).toEqual([{ fitid: '123456', data: '2026-11-25', valor: 150.5, descricao: 'Liquidação FAT-12' }]);
  });
  it('não confunde OFX com CNAB', () => { expect(pareceCnab240('<OFX></OFX>')).toBe(false); });
});

// Arquivos sintéticos montados com as posições dos manuais oficiais de cada banco.
function l400(campos: [number, string][]) {
  const l = new Array(400).fill(' ');
  for (const [ini, txt] of campos) txt.split('').forEach((c, i) => (l[ini - 1 + i] = c));
  return l.join('');
}
const header400 = (banco: string) => l400([[1, '02RETORNO01COBRANCA'], [77, banco]]);
const num = (v: number, n: number) => String(Math.round(v * 100)).padStart(n, '0');

describe('cnab400 retorno por banco', () => {
  it('Bradesco: liquidação normal e em cartório, ignora entrada confirmada', () => {
    const det = (oc: string, nosso: string, pago: number) => l400([[1, '1'], [71, nosso.padStart(12, '0')], [109, oc], [111, '241126'], [117, 'FAT-7'], [153, num(pago, 13)], [254, num(pago, 13)], [296, '261126']]);
    const arq = [header400('237'), det('02', '1', 100), det('06', '77', 1030), det('15', '78', 50)].join('\r\n');
    expect(pareceCnab400(arq)).toBe(true);
    const r = lerRetornoBancario(arq)!;
    expect(r.banco).toBe('Bradesco (237)');
    expect(r.codigoBanco).toBe('237');
    expect(r.transacoes.map((t) => [t.fitid, t.data, t.valor])).toEqual([['000000000077', '2026-11-26', 1030], ['000000000078', '2026-11-26', 50]]);
  });
  it('Itaú: soma juros de mora ao principal e guarda o valor do título', () => {
    const arq = [header400('341'), l400([[1, '1'], [63, '00001234'], [109, '06'], [117, 'OS-9'], [153, num(1000, 13)], [254, num(1000, 13)], [267, num(30, 13)], [296, '011226']])].join('\n');
    const r = lerRetornoCnab400(arq);
    expect(r.transacoes).toEqual([{ fitid: '00001234', data: '2026-12-01', valor: 1030, descricao: 'Liquidação OS-9', valorTitulo: 1000 }]);
  });
  it('Santander: liquidação por conta (07) e data de crédito', () => {
    const arq = [header400('033'), l400([[1, '1'], [63, '00000055'], [109, '07'], [111, '301126'], [117, 'X1'], [254, num(250.75, 13)], [296, '021226']])].join('\n');
    expect(lerRetornoCnab400(arq).transacoes[0]).toMatchObject({ valor: 250.75, data: '2026-12-02' });
  });
  it('Banco do Brasil: registro tipo 7, nosso número de 17 posições e crédito em 176-181', () => {
    const arq = [header400('001'), l400([[1, '7'], [64, '2587123000000012'.padEnd(17, '0')], [109, '06'], [111, '271126'], [117, 'F9'], [176, '281126'], [254, num(480, 13)]]), l400([[1, '1'], [109, '06'], [254, num(9, 13)]])].join('\n');
    const r = lerRetornoCnab400(arq);
    expect(r.transacoes).toHaveLength(1);
    expect(r.transacoes[0]).toMatchObject({ fitid: '25871230000000120', data: '2026-11-28', valor: 480 });
  });
  it('banco não suportado é sinalizado, sem inventar lançamentos', () => {
    const r = lerRetornoCnab400([header400('756'), l400([[1, '1'], [109, '06'], [254, num(10, 13)]])].join('\n'));
    expect(r).toMatchObject({ suportado: false, banco: '756', transacoes: [] });
  });
  it('não confunde CNAB 240 nem OFX com CNAB 400', () => { expect(pareceCnab400('<OFX></OFX>')).toBe(false); });
});
