'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

export async function inutilizar(d: { modelo: '55' | '65'; serie: number; inicio: number; fim: number; justificativa: string }): Promise<Resultado> {
  try { await api.post('/notas-produto/inutilizar', d); revalidatePath('/financeiro/notas/inutilizacao'); return { ok: true } } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível inutilizar' } }
}
