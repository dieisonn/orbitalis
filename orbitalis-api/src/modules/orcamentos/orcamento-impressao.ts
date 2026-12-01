/** O que sai (e em que tamanho) no PDF do orçamento. Cada empresa escolhe em Orçamentos → Configurações. */
export interface OpcoesImpressao {
  itemNumero: boolean;
  codigo: boolean;
  unidade: boolean;
  descricaoProduto: boolean;
  ncm: boolean;
  valorUnitario: boolean;
  subtotal: boolean;
  descricaoServico: boolean;
  anexos: boolean;
  imagemAnexo: boolean;
  vendedor: boolean;
  fonte: 'pequena' | 'normal' | 'grande';
}

export const IMPRESSAO_PADRAO: OpcoesImpressao = {
  itemNumero: true, codigo: true, unidade: false, descricaoProduto: false, ncm: false, valorUnitario: true, subtotal: true,
  descricaoServico: false, anexos: true, imagemAnexo: false, vendedor: true, fonte: 'normal',
};

const BOOLEANOS = Object.keys(IMPRESSAO_PADRAO).filter((k) => k !== 'fonte') as (keyof OpcoesImpressao)[];

/** Aceita qualquer JSON salvo e devolve opções completas e válidas (chaves ausentes ficam no padrão). */
export function normalizarImpressao(raw: unknown): OpcoesImpressao {
  const base: any = { ...IMPRESSAO_PADRAO };
  if (raw && typeof raw === 'object') {
    for (const k of BOOLEANOS) if (typeof (raw as any)[k] === 'boolean') base[k] = (raw as any)[k];
    const f = (raw as any).fonte;
    if (f === 'pequena' || f === 'normal' || f === 'grande') base.fonte = f;
  }
  return base;
}
