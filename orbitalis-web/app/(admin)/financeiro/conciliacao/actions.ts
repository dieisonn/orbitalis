'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')

export type Candidato = { id: string; descricao: string; valor: number; vencimento: string; parte: string | null }
export type LinhaExtrato = { fitid: string; data: string; valor: number; descricao: string; tipo: 'receber' | 'pagar'; candidatos: Candidato[]; sugeridoId: string | null }
export type Analise = { conta: { id: string; nome: string }; banco: string | null; total: number; comSugestao: number; linhas: LinhaExtrato[] }

export async function analisarExtrato(contaId: string, ofx: string): Promise<{ ok: true; analise: Analise } | { ok: false; erro: string }> {
  try { return { ok: true, analise: await api.post<Analise>('/financeiro/conciliacao/analisar', { contaId, ofx }) } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function confirmarConciliacao(contaId: string, itens: { lancamentoId: string; data: string; valor: number; fitid: string }[]): Promise<{ ok: true; baixados: number; falhas: number } | { ok: false; erro: string }> {
  try {
    const r = await api.post<{ baixados: number; resultado: { ok: boolean }[] }>('/financeiro/conciliacao/confirmar', { contaId, itens })
    revalidatePath('/financeiro', 'layout')
    return { ok: true, baixados: r.baixados, falhas: r.resultado.filter((x) => !x.ok).length }
  } catch (e) { return { ok: false, erro: msg(e) } }
}
