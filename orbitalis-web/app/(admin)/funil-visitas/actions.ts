'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

export async function vincularVisitas(itens: { orcamentoId: string; visitaId: string }[]): Promise<{ ok: boolean; vinculados?: number; erro?: string }> {
  try {
    const r = await api.post<{ vinculados: number }>('/orcamentos/funil/vinculos', { itens })
    revalidatePath('/funil-visitas')
    return { ok: true, vinculados: r.vinculados }
  } catch (e) {
    if (e && typeof e === 'object' && 'digest' in e) throw e // redirecionamentos do Next
    return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível vincular' }
  }
}
