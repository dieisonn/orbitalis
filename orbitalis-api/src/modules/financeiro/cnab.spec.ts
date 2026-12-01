import { lerRetornoCnab240, pareceCnab240 } from './cnab';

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
