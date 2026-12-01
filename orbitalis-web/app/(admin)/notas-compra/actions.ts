'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')

export type ResultadoImportacao = { resultados: { nome: string; ok: boolean; id?: string; numero?: string | null; aviso?: string; erro?: string }[]; importadas: number; falhas: number }

export async function importarXmls(arquivos: { nome: string; xml: string }[]): Promise<{ ok: true; dados: ResultadoImportacao } | { ok: false; erro: string }> {
  try {
    const dados = await api.post<ResultadoImportacao>('/notas-compra/importar', { arquivos })
    revalidatePath('/notas-compra')
    return { ok: true, dados }
  } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function ignorarNota(id: string, ignorar: boolean): Promise<Resultado> {
  try { await api.post(`/notas-compra/${id}/${ignorar ? 'ignorar' : 'reabrir'}`, {}); revalidatePath('/notas-compra'); return { ok: true } }
  catch (e) { return { ok: false, erro: msg(e) } }
}

export async function excluirNota(id: string): Promise<Resultado> {
  try { await api.delete(`/notas-compra/${id}`); revalidatePath('/notas-compra'); return { ok: true } }
  catch (e) { return { ok: false, erro: msg(e) } }
}

export type CorpoCompra = {
  itens: { indice: number; acao: 'vincular' | 'criar' | 'ignorar'; produtoId?: string; novo?: { nome: string; codigoInterno?: string; unidade?: string }; fator?: number; custoUnitario?: number; precoVenda?: number }[]
  pagamento: { forma: 'nenhum' | 'avista' | 'prazo'; parcelas?: { vencimento: string; valor: number }[]; valorAvista?: number }
}

export async function gerarCompra(id: string, corpo: CorpoCompra): Promise<{ ok: true; entradas: number; produtosCriados: number; lancamentos: number } | { ok: false; erro: string }> {
  try {
    const r = await api.post<{ entradas: number; produtosCriados: number; lancamentos: number }>(`/notas-compra/${id}/gerar-compra`, corpo)
    revalidatePath('/notas-compra'); revalidatePath('/produtos'); revalidatePath('/estoque'); revalidatePath('/financeiro'); revalidatePath('/fornecedores')
    return { ok: true, ...r }
  } catch (e) { return { ok: false, erro: msg(e) } }
}

export type ResultadoSefaz = { novas: number; atualizadas: number; canceladas: number; ignoradas: number; lotes: number; mensagem: string; bloqueadoAte: string | null }

export async function sincronizarSefaz(): Promise<{ ok: true; dados: ResultadoSefaz } | { ok: false; erro: string }> {
  try {
    const dados = await api.post<ResultadoSefaz>('/notas-compra/sefaz/sincronizar', {})
    revalidatePath('/notas-compra')
    return { ok: true, dados }
  } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function manifestarNota(id: string, tipo: 'ciencia' | 'confirmada' | 'desconhecida' | 'nao_realizada', justificativa?: string): Promise<{ ok: true; mensagem: string } | { ok: false; erro: string }> {
  try {
    const r = await api.post<{ mensagem: string }>(`/notas-compra/${id}/manifestar`, { tipo, ...(justificativa ? { justificativa } : {}) })
    revalidatePath('/notas-compra')
    return { ok: true, mensagem: r.mensagem }
  } catch (e) { return { ok: false, erro: msg(e) } }
}
