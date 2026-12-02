// Remessa de cobrança CNAB 400 (entrada de títulos com registro) para Bradesco, Itaú, Santander e Banco do Brasil.
// Posições conferidas nos manuais oficiais de cada banco. O banco só confirma o que está certo ao processar o arquivo:
// por isso cada conta nasce "não validada" no cadastro até alguém testar o primeiro envio.
import { BancoCobranca, ContaBoleto, mod10 } from './boleto';

export type TituloRemessa = {
  seuNumero: string; // identificação do título na empresa (volta no retorno)
  nossoCampo: string; // nosso número como vai no campo do arquivo (sem DV)
  nossoDv: string;
  vencimento: string; // YYYY-MM-DD
  emissao: string;
  valor: number;
  jurosDia: number; // R$ por dia de atraso
  multaPct: number;
  pagador: { nome: string; documento: string | null; endereco: string; cidade: string | null; uf: string | null; cep: string | null };
};
export type EmpresaRemessa = { nome: string; documento: string };
export type ContaRemessa = ContaBoleto & { variacaoCarteira?: string };

const limpo = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 .,/\-]/g, ' ').replace(/\s+/g, ' ').trim();
const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');
const ddmmaa = (iso: string) => `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}`;
const centavos = (v: number) => Math.round(v * 100);

class Registro {
  private b: string[] = new Array(400).fill(' ');
  put(ini: number, txt: string) { txt.split('').forEach((c, i) => { this.b[ini - 1 + i] = c; }); return this; }
  txt(ini: number, tam: number, s: string) { return this.put(ini, limpo(s).padEnd(tam, ' ').slice(0, tam)); }
  num(ini: number, tam: number, v: string | number) { return this.put(ini, String(v).replace(/\D/g, '').padStart(tam, '0').slice(-tam)); }
  zeros(ini: number, tam: number) { return this.put(ini, '0'.repeat(tam)); }
  toString() { return this.b.join(''); }
}

function pagadorTipo(p: TituloRemessa['pagador']) {
  const d = digitos(p.documento);
  return { tipo: d.length === 14 ? '02' : d.length === 11 ? '01' : '00', doc: d };
}
function cepDe(p: TituloRemessa['pagador']) {
  const c = digitos(p.cep) || (/\b(\d{5})-?(\d{3})\b/.exec(p.endereco)?.slice(1).join('') ?? '');
  return c.length === 8 ? c : '00000000';
}
const tipoInscEmpresa = (e: EmpresaRemessa) => (digitos(e.documento).length === 11 ? '01' : '02');

type Montador = {
  header(c: ContaRemessa, e: EmpresaRemessa, hoje: string, seqArquivo: number): Registro;
  detalhe(c: ContaRemessa, e: EmpresaRemessa, t: TituloRemessa, seq: number): Registro;
  trailer(titulos: TituloRemessa[], seq: number): Registro;
};
const trailerSimples = (_t: TituloRemessa[], seq: number) => new Registro().put(1, '9').num(395, 6, seq);
const cabecalhoComum = (r: Registro) => r.put(1, '0').put(2, '1').put(3, 'REMESSA').put(10, '01').put(12, 'COBRANCA');

// Campos comuns do detalhe (posições idênticas nos quatro bancos, 109-218 e 219-234)
function comumDetalhe(r: Registro, t: TituloRemessa, banco: string, especie: string, agCobradora: string) {
  r.put(109, '01').txt(111, 10, t.seuNumero).put(121, ddmmaa(t.vencimento)).num(127, 13, centavos(t.valor)).put(140, banco).put(143, agCobradora)
    .put(148, especie).put(150, 'N').put(151, ddmmaa(t.emissao)).put(157, '0000').num(161, 13, centavos(t.jurosDia));
  r.zeros(174, 6).zeros(180, 13).zeros(193, 13).zeros(206, 13);
  const p = pagadorTipo(t.pagador);
  r.put(219, p.tipo).num(221, 14, p.doc);
}

const MONTADORES: Record<BancoCobranca, Montador> = {
  '237': {
    header: (c, e, hoje, seq) => cabecalhoComum(new Registro()).num(27, 20, c.convenio ?? '').txt(47, 30, e.nome).put(77, '237').txt(80, 15, 'BRADESCO').put(95, ddmmaa(hoje)).put(109, 'MX').num(111, 7, seq).num(395, 6, 1),
    detalhe: (c, e, t, seq) => {
      const r = new Registro().put(1, '1').zeros(2, 5).put(7, '0').zeros(8, 5).zeros(13, 7).put(20, '0');
      r.put(21, '0').num(22, 3, c.carteira).num(25, 5, c.agencia).num(30, 7, c.conta).put(37, (c.contaDv || '0').slice(0, 1));
      r.txt(38, 25, t.seuNumero).put(63, '000').put(66, t.multaPct > 0 ? '2' : '0').num(67, 4, Math.round(t.multaPct * 100));
      r.num(71, 11, t.nossoCampo).put(82, t.nossoDv).zeros(83, 10).put(93, '2').put(94, 'N').put(106, '2');
      comumDetalhe(r, t, '000', '12', '00000');
      r.txt(235, 40, t.pagador.nome).txt(275, 40, `${t.pagador.endereco}${t.pagador.cidade ? ` ${t.pagador.cidade}` : ''}${t.pagador.uf ? ` ${t.pagador.uf}` : ''}`);
      const cep = cepDe(t.pagador);
      r.put(327, cep.slice(0, 5)).put(332, cep.slice(5)).num(395, 6, seq);
      return r;
    },
    trailer: trailerSimples,
  },
  '341': {
    header: (c, e, hoje) => {
      const ag = c.agencia; const cc = c.conta;
      return cabecalhoComum(new Registro()).num(27, 4, ag).put(31, '00').num(33, 5, cc).put(38, String(mod10(ag.padStart(4, '0') + cc.padStart(5, '0')))).txt(47, 30, e.nome).put(77, '341').txt(80, 15, 'BANCO ITAU SA').put(95, ddmmaa(hoje)).num(395, 6, 1);
    },
    detalhe: (c, e, t, seq) => {
      const ag = c.agencia.padStart(4, '0'); const cc = c.conta.padStart(5, '0');
      const r = new Registro().put(1, '1').put(2, tipoInscEmpresa(e)).num(4, 14, e.documento).put(18, ag).put(22, '00').put(24, cc).put(29, String(mod10(ag + cc))).zeros(34, 4);
      r.txt(38, 25, t.seuNumero).num(63, 8, t.nossoCampo).zeros(71, 13).num(84, 3, c.carteira).put(108, 'I');
      comumDetalhe(r, t, '341', '99', '00000');
      const p = t.pagador;
      r.txt(235, 30, p.nome).txt(275, 40, p.endereco).put(327, cepDe(p)).txt(335, 15, p.cidade ?? '').txt(350, 2, p.uf ?? '').zeros(386, 6).put(392, '00').num(395, 6, seq);
      return r;
    },
    trailer: trailerSimples,
  },
  '033': {
    header: (c, e, hoje, seq) => cabecalhoComum(new Registro()).num(27, 20, c.convenio ?? '').txt(47, 30, e.nome).put(77, '033').txt(80, 15, 'SANTANDER').put(95, ddmmaa(hoje)).zeros(101, 16).num(392, 3, seq).num(395, 6, 1),
    detalhe: (c, e, t, seq) => {
      const r = new Registro().put(1, '1').put(2, tipoInscEmpresa(e)).num(4, 14, e.documento).num(18, 4, c.agencia).num(22, 8, c.conta).num(30, 8, c.conta);
      r.txt(38, 25, t.seuNumero).num(63, 8, t.nossoCampo).zeros(71, 6);
      r.put(78, t.multaPct > 0 ? '4' : '0').num(79, 4, Math.round(t.multaPct * 100)).put(83, '00').zeros(85, 13);
      r.put(102, t.multaPct > 0 ? ddmmaa(new Date(Date.UTC(+t.vencimento.slice(0, 4), +t.vencimento.slice(5, 7) - 1, +t.vencimento.slice(8, 10) + 1)).toISOString().slice(0, 10)) : '000000');
      r.put(108, c.carteira === '104' ? '1' : '5');
      comumDetalhe(r, t, '033', '01', '00000');
      const p = t.pagador; const cep = cepDe(p);
      r.txt(235, 40, p.nome).txt(275, 40, p.endereco).put(327, cep.slice(0, 5)).put(332, cep.slice(5)).txt(335, 15, p.cidade ?? '').txt(350, 2, p.uf ?? '').put(392, '00').num(395, 6, seq);
      return r;
    },
    trailer: (titulos, seq) => new Registro().put(1, '9').num(2, 6, titulos.length).num(8, 13, centavos(titulos.reduce((s, t) => s + t.valor, 0))).zeros(21, 374).num(395, 6, seq),
  },
  '001': {
    header: (c, e, hoje, seq) => new Registro().put(1, '0').put(2, '1').put(3, 'REMESSA').put(10, '01').put(12, 'COBRANCA').num(27, 4, c.agencia).put(31, (c.agenciaDv || '0').slice(0, 1)).num(32, 8, c.conta).put(40, (c.contaDv || '0').slice(0, 1))
      .zeros(41, 6).txt(47, 30, e.nome).put(77, '001BANCODOBRASIL').put(95, ddmmaa(hoje)).num(101, 7, seq).num(130, 7, c.convenio ?? '').num(395, 6, 1),
    detalhe: (c, e, t, seq) => {
      const r = new Registro().put(1, '7').put(2, tipoInscEmpresa(e)).num(4, 14, e.documento).num(18, 4, c.agencia).put(22, (c.agenciaDv || '0').slice(0, 1)).num(23, 8, c.conta).put(31, (c.contaDv || '0').slice(0, 1)).num(32, 7, c.convenio ?? '');
      r.txt(39, 25, t.seuNumero).num(64, 17, t.nossoCampo).put(81, '00').put(83, '00').num(92, 3, c.variacaoCarteira ?? '019').put(95, '0').zeros(96, 6).num(107, 2, c.carteira);
      comumDetalhe(r, t, '001', '12', '0000');
      const p = t.pagador;
      r.txt(235, 37, p.nome).txt(275, 40, p.endereco).put(327, cepDe(p)).txt(335, 15, p.cidade ?? '').txt(350, 2, p.uf ?? '').put(392, '00').num(395, 6, seq);
      return r;
    },
    trailer: trailerSimples,
  },
};

/** Gera o arquivo de remessa (linhas de 400 posições separadas por CRLF). */
export function gerarRemessa400(conta: ContaRemessa, empresa: EmpresaRemessa, titulos: TituloRemessa[], seqArquivo: number, hoje: string): string {
  if (!titulos.length) throw new Error('Nenhum título para a remessa');
  const m = MONTADORES[conta.banco];
  const linhas = [m.header(conta, empresa, hoje, seqArquivo).toString()];
  titulos.forEach((t, i) => linhas.push(m.detalhe(conta, empresa, t, i + 2).toString()));
  linhas.push(m.trailer(titulos, titulos.length + 2).toString());
  return linhas.join('\r\n') + '\r\n';
}
