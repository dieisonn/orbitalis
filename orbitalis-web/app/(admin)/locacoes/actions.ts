'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
const atualizar = () => { revalidatePath('/locacoes'); revalidatePath('/financeiro', 'layout') }

export type DadosLocacao = { clienteId: string; descricao: string; dataInicio: string; dataPrevistaFim?: string | null; valor: number; observacoes?: string; gerarReceber?: boolean; vencimentoReceber?: string }

export async function criarLocacao(d: DadosLocacao): Promise<Resultado> {
  try { await api.post('/locacoes', d); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function devolverLocacao(id: string, dataDevolucao?: string): Promise<Resultado> {
  try { await api.post(`/locacoes/${id}/devolver`, dataDevolucao ? { dataDevolucao } : {}); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function cancelarLocacao(id: string): Promise<Resultado> {
  try { await api.post(`/locacoes/${id}/cancelar`, {}); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
