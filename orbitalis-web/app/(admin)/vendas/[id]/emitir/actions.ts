'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { NotaProduto } from '@/lib/nfe'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')

export async function emitirNota(corpo: Record<string, unknown>, vendaId: string): Promise<{ ok: true; nota: NotaProduto } | { ok: false; erro: string }> {
  try {
    const nota = await api.post<NotaProduto>('/notas-produto', corpo)
    revalidatePath(`/vendas/${vendaId}`)
    return { ok: true, nota }
  } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function acaoNota(id: string, acao: 'consultar' | 'reenviar' | 'cancelar', vendaId: string, justificativa?: string): Promise<{ ok: true; nota: NotaProduto } | { ok: false; erro: string }> {
  try {
    const nota = await api.post<NotaProduto>(`/notas-produto/${id}/${acao}`, acao === 'cancelar' ? { justificativa } : {})
    revalidatePath(`/vendas/${vendaId}`)
    return { ok: true, nota }
  } catch (e) { return { ok: false, erro: msg(e) } }
}
