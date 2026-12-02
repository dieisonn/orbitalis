// Reconhece a qual produto do estoque cada item de uma nota de compra corresponde.
// Ordem (da mais para a menos segura): vínculo já feito (fornecedor + código) > código de barras > mesma descrição
// já vinculada (qualquer fornecedor) > código do fornecedor igual ao código interno > mesmo nome > nome parecido.
// A semelhança de nome compara palavras ponderadas (números e modelos pesam mais) e só escolhe sozinha quando é clara.

export type Origem = 'vinculo' | 'ean' | 'descricao' | 'codigo' | 'nome' | 'parecido';
export type ItemParaMatch = { codigo: string; ean: string | null; nome: string; ncm: string | null };
export type ProdutoMatch = { id: string; nome: string; codigoBarras: string | null; codigoInterno: string | null; ncm: string | null };
export type VinculoMatch = { cnpj: string; codigo: string; descricao: string | null; produtoId: string; fator: number };
export type Sugestao = { produtoId: string; fator: number; origem: Origem; score?: number };
export type Resultado = { sugestao: Sugestao | null; alternativas: { produtoId: string; score: number }[] };

export const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'para', 'com', 'sem', 'em', 'no', 'na', 'un', 'und', 'unid', 'unidade', 'pc', 'pcs', 'pca', 'peca', 'pecas', 'kit', 'cx', 'caixa', 'ref', 'cod']);
const temDigito = (t: string) => /\d/.test(t);

/** Palavras significativas, no singular (btus → btu). */
export function palavras(s: string): Set<string> {
  const out = new Set<string>();
  // separa número colado na unidade: 35uf -> 35 uf, 440v -> 440 v
  for (let t of semAcento(s).replace(/(\d)([a-z])/g, '$1 $2').split(' ')) {
    if (!t || STOP.has(t)) continue;
    if (t.length === 1 && !temDigito(t)) continue;
    if (!temDigito(t) && t.length > 3 && t.endsWith('s')) t = t.slice(0, -1);
    out.add(t);
  }
  return out;
}
const peso = (t: string) => (temDigito(t) ? 2 : 1);
const soma = (ts: Iterable<string>) => { let n = 0; for (const t of ts) n += peso(t); return n; };

/** 0 a 1: quanto do nome do produto do estoque aparece na descrição da nota (e vice-versa, com peso menor). */
export function similaridade(descNota: string, nomeProduto: string, ncmNota?: string | null, ncmProduto?: string | null): number {
  const a = palavras(descNota);
  const b = palavras(nomeProduto);
  if (!a.size || !b.size) return 0;
  const comuns = [...b].filter((t) => a.has(t));
  const wb = soma(b);
  const covProduto = soma(comuns) / wb;
  const covNota = soma(comuns) / soma(a);
  let s = covProduto * 0.7 + covNota * 0.3;
  // nome do estoque tem número/modelo e a nota não: capacidade ou modelo diferente (12000 BTU ≠ 9000 BTU)
  const numB = [...b].filter(temDigito);
  if (numB.length && !numB.some((t) => a.has(t))) s *= 0.4;
  // nome curto demais (uma palavra genérica) não decide sozinho
  if (wb < 2) s = Math.min(s, 0.6);
  if (ncmNota && ncmProduto && ncmNota.replace(/\D/g, '').slice(0, 4) === ncmProduto.replace(/\D/g, '').slice(0, 4)) s = Math.min(1, s + 0.05);
  return Math.round(s * 1000) / 1000;
}

const eanValido = (e: string | null) => !!e && /^\d{8,14}$/.test(e) && !/^0+$/.test(e);
export { eanValido };

export const LIMIAR_AUTOMATICO = 0.75;
export const LIMIAR_ALTERNATIVA = 0.45;

export function sugerirProduto(item: ItemParaMatch, cnpj: string | null, ctx: { vinculos: VinculoMatch[]; produtos: ProdutoMatch[] }): Resultado {
  const existe = new Set(ctx.produtos.map((p) => p.id));
  const porId = (id: string) => ctx.produtos.find((p) => p.id === id);
  const ok = (s: Sugestao | null): Resultado => ({ sugestao: s, alternativas: s ? [] : [] });
  const nomeNorm = semAcento(item.nome);

  if (cnpj && item.codigo) {
    const v = ctx.vinculos.find((x) => x.cnpj === cnpj && x.codigo === item.codigo.slice(0, 60) && existe.has(x.produtoId));
    if (v) return ok({ produtoId: v.produtoId, fator: v.fator, origem: 'vinculo' });
  }
  if (eanValido(item.ean)) {
    const p = ctx.produtos.find((x) => x.codigoBarras === item.ean);
    if (p) return ok({ produtoId: p.id, fator: 1, origem: 'ean' });
  }
  if (nomeNorm) {
    const v = ctx.vinculos.find((x) => x.descricao && semAcento(x.descricao) === nomeNorm && existe.has(x.produtoId));
    if (v) return ok({ produtoId: v.produtoId, fator: v.cnpj === cnpj ? v.fator : 1, origem: 'descricao' });
  }
  const cod = semAcento(item.codigo).replace(/ /g, '');
  if (cod.length >= 3) {
    const p = ctx.produtos.find((x) => x.codigoInterno && semAcento(x.codigoInterno).replace(/ /g, '') === cod);
    if (p) return ok({ produtoId: p.id, fator: 1, origem: 'codigo' });
  }
  const igual = nomeNorm ? ctx.produtos.find((x) => semAcento(x.nome) === nomeNorm) : undefined;
  if (igual) return ok({ produtoId: igual.id, fator: 1, origem: 'nome' });

  const ranking = ctx.produtos
    .map((p) => ({ p, score: similaridade(item.nome, p.nome, item.ncm, p.ncm) }))
    .filter((x) => x.score >= LIMIAR_ALTERNATIVA)
    .sort((a, b) => b.score - a.score);
  const [primeiro, segundo] = ranking;
  // escolhe sozinho só quando é claro: acima do limiar e sem empate com o segundo colocado
  if (primeiro && primeiro.score >= LIMIAR_AUTOMATICO && (!segundo || primeiro.score - segundo.score >= 0.05)) {
    return { sugestao: { produtoId: primeiro.p.id, fator: 1, origem: 'parecido', score: primeiro.score }, alternativas: ranking.slice(1, 4).map((x) => ({ produtoId: x.p.id, score: x.score })) };
  }
  return { sugestao: null, alternativas: ranking.slice(0, 4).map((x) => ({ produtoId: x.p.id, score: x.score })) };
}
