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
