import type { TransacaoOfx } from './ofx';

// Retorno de cobrança CNAB 240 (padrão FEBRABAN): segmentos T (título) e U (valores pagos).
// Lê só liquidações (códigos de movimento 06 e 17). Posições do layout padrão; bancos com variação devem ser conferidos na tela
// de conciliação, que sempre pede confirmação antes de baixar.
const MOVIMENTOS_LIQUIDACAO = ['06', '17'];

const ddmmaaaa = (s: string) => (/^\d{8}$/.test(s) && s !== '00000000' ? `${s.slice(4, 8)}-${s.slice(2, 4)}-${s.slice(0, 2)}` : '');
const valor = (s: string) => (/^\d+$/.test(s) ? Number(s) / 100 : NaN);

export function pareceCnab240(conteudo: string): boolean {
  const linhas = conteudo.split(/\r?\n/).filter((l) => l.trim());
  return linhas.length >= 3 && linhas.slice(0, 5).every((l) => l.length === 240);
}

export function lerRetornoCnab240(conteudo: string): { transacoes: TransacaoOfx[]; banco: string | null } {
  const linhas = conteudo.split(/\r?\n/).filter((l) => l.length === 240);
  const banco = linhas[0]?.slice(0, 3) ?? null;
  const transacoes: TransacaoOfx[] = [];
  let atual: { nosso: string; seu: string; movimento: string } | null = null;
  for (const l of linhas) {
    const tipo = l[7];
    const seg = l[13];
    if (tipo !== '3') continue;
    if (seg === 'T') {
      atual = { movimento: l.slice(15, 17), nosso: l.slice(37, 57).trim(), seu: l.slice(58, 73).trim() };
    } else if (seg === 'U' && atual && MOVIMENTOS_LIQUIDACAO.includes(atual.movimento)) {
      const pago = valor(l.slice(77, 92));
      const data = ddmmaaaa(l.slice(145, 153)) || ddmmaaaa(l.slice(137, 145));
      if (Number.isFinite(pago) && pago > 0 && data) {
        transacoes.push({ fitid: atual.nosso || atual.seu, data, valor: pago, descricao: `Liquidação ${atual.seu || atual.nosso}`.slice(0, 200) });
      }
      atual = null;
    }
  }
  return { transacoes, banco };
}

// ---------------------------------------------------------------------------------------------
// Retorno de cobrança CNAB 400 por banco. Posições (1-based, inclusivas) conferidas nos manuais oficiais:
//  Bradesco (Layout Cobrança 400), Itaú (Cobrança 400 bytes, jan/2017), Santander (Cobrança 400, 2024),
//  Banco do Brasil (CBR643, convênio 7 dígitos, set/2009). Cada banco é só uma linha de dados em PERFIS_400:
//  ajustar uma posição após validar com arquivo real é uma mudança de uma linha.
// ---------------------------------------------------------------------------------------------
type Faixa = [number, number];
export type PerfilRetorno400 = {
  codigo: string;
  nome: string;
  tipoDetalhe: string; // BB usa registro "7"; os demais "1"
  nossoNumero: Faixa;
  dataCredito: Faixa;
  liquidacao: string[]; // códigos de ocorrência (109-110) que significam dinheiro recebido
  somaJuros: boolean; // true quando o valor do campo 254-266 NÃO inclui os juros de mora (267-279)
};

export const PERFIS_400: Record<string, PerfilRetorno400> = {
  '237': { codigo: '237', nome: 'Bradesco', tipoDetalhe: '1', nossoNumero: [71, 82], dataCredito: [296, 301], liquidacao: ['06', '15', '17'], somaJuros: false },
  '341': { codigo: '341', nome: 'Itaú', tipoDetalhe: '1', nossoNumero: [63, 70], dataCredito: [296, 301], liquidacao: ['06', '08'], somaJuros: true },
  '033': { codigo: '033', nome: 'Santander', tipoDetalhe: '1', nossoNumero: [63, 70], dataCredito: [296, 301], liquidacao: ['06', '07', '08', '17'], somaJuros: false },
  '001': { codigo: '001', nome: 'Banco do Brasil', tipoDetalhe: '7', nossoNumero: [64, 80], dataCredito: [176, 181], liquidacao: ['05', '06', '07', '08', '15'], somaJuros: false },
};
PERFIS_400['353'] = { ...PERFIS_400['033'], codigo: '353' }; // código antigo do Santander (Banespa) no header

const campo = (l: string, [a, b]: Faixa) => l.slice(a - 1, b);
const ddmmaa = (s: string) => (/^\d{6}$/.test(s) && s !== '000000' ? `20${s.slice(4, 6)}-${s.slice(2, 4)}-${s.slice(0, 2)}` : '');

export function pareceCnab400(conteudo: string): boolean {
  const l = conteudo.split(/\r?\n/).find((x) => x.trim());
  return !!l && l.length >= 394 && l.length <= 400 && l.startsWith('02RETORNO');
}

export type RetornoLido = { transacoes: TransacaoOfx[]; banco: string | null; suportado: boolean; /** código FEBRABAN do banco (033, 237, 341, 001…), para casar só com boletos da mesma conta */ codigoBanco?: string };

export function lerRetornoCnab400(conteudo: string): RetornoLido {
  const linhas = conteudo.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.padEnd(400, ' '));
  const codigo = linhas[0]?.slice(76, 79) ?? '';
  const perfil = PERFIS_400[codigo];
  if (!perfil) return { transacoes: [], banco: codigo || null, suportado: false };
  const transacoes: TransacaoOfx[] = [];
  for (const l of linhas) {
    if (l[0] !== perfil.tipoDetalhe) continue;
    if (!perfil.liquidacao.includes(l.slice(108, 110))) continue;
    let pago = valor(l.slice(253, 266));
    if (!Number.isFinite(pago) || pago <= 0) continue;
    if (perfil.somaJuros) { const j = valor(l.slice(266, 279)); if (Number.isFinite(j)) pago = Math.round((pago + j) * 100) / 100; }
    const data = ddmmaa(campo(l, perfil.dataCredito)) || ddmmaa(l.slice(110, 116));
    if (!data) continue;
    const nosso = campo(l, perfil.nossoNumero).trim();
    const seu = l.slice(116, 126).trim();
    const titulo = valor(l.slice(152, 165));
    transacoes.push({ fitid: nosso || seu, data, valor: pago, descricao: `Liquidação ${seu || nosso}`.slice(0, 200), ...(Number.isFinite(titulo) && titulo > 0 ? { valorTitulo: titulo } : {}) });
  }
  return { transacoes, banco: `${perfil.nome} (${perfil.codigo})`, suportado: true, codigoBanco: perfil.codigo === '353' ? '033' : perfil.codigo };
}

/** Reconhece sozinho CNAB 400 ou 240. Devolve null se o conteúdo não parece nenhum dos dois. */
export function lerRetornoBancario(conteudo: string): RetornoLido | null {
  if (pareceCnab400(conteudo)) return lerRetornoCnab400(conteudo);
  if (pareceCnab240(conteudo)) { const r = lerRetornoCnab240(conteudo); return { ...r, suportado: true, codigoBanco: r.banco === '353' ? '033' : r.banco ?? undefined }; }
  return null;
}
