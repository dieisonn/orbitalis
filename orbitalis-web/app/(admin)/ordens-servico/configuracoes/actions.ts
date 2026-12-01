'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

export async function salvarConfigOs(dados: { instrucoesOs: string; agrupamentoOsPadrao: 'cliente' | 'ambiente' }) {
  try {
    await api.patch('/configuracao', dados)
    revalidatePath('/ordens-servico/configuracoes')
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao salvar' }
  }
}
