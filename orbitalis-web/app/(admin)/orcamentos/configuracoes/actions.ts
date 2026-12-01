'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { OpcoesImpressao } from '@/lib/config-orcamento'

export async function salvarConfigOrcamento(dados: { orcamentoIntroducao: string; observacoesOrcamento: string; orcamentoImpressao: OpcoesImpressao }) {
  try {
    await api.patch('/configuracao', dados)
    revalidatePath('/orcamentos/configuracoes')
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao salvar' }
  }
}
