'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

export async function mudarPrioridade(osId: string, prioridade: string) {
  try { await api.patch(`/ordens-servico/${osId}`, { prioridade }); revalidatePath('/ordens-servico', 'layout'); return { ok: true as const } }
  catch (e) { return { ok: false as const, erro: e instanceof Error ? e.message : 'Não foi possível alterar' } }
}
