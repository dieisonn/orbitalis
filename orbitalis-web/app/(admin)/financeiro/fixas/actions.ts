'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
const atualizar = () => { revalidatePath('/financeiro', 'layout') }

export type DadosFixa = {
  tipo: 'receber' | 'pagar'; descricao: string; valor: number; frequencia: 'semanal' | 'mensal' | 'anual'; inicio: string; fim?: string | null
  categoriaId?: string | null; contaId?: string | null; centroCustoId?: string | null; clienteId?: string | null; fornecedorId?: string | null; formaPagamento?: string | null; ativo?: boolean
}

export async function salvarFixa(id: string | null, d: DadosFixa): Promise<Resultado> {
  try { if (id) await api.patch(`/financeiro/recorrencias/${id}`, d); else await api.post('/financeiro/recorrencias', d); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function alternarFixa(id: string, ativo: boolean): Promise<Resultado> {
  try { await api.patch(`/financeiro/recorrencias/${id}`, { ativo }); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function excluirFixa(id: string): Promise<Resultado> {
  try { await api.delete(`/financeiro/recorrencias/${id}`); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
