'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

export async function salvarCobranca(d: { pixChave: string; pixBeneficiario: string; pixCidade: string; instrucoes: string; multaPercentual: number; jurosMensalPercentual: number }): Promise<Resultado> {
  try { await api.put('/financeiro/cobranca-config', d); revalidatePath('/financeiro/cobranca'); return { ok: true } } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível salvar' } }
}
