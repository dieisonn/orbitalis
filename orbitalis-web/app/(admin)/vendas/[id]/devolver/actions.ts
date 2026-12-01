'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

export async function registrarDevolucao(d: {
  vendaId: string; itens: { orcamentoItemId: string; quantidade: number; voltaEstoque: boolean }[]
  motivo?: string; acaoFinanceira: 'nenhuma' | 'reembolso'; vencimentoReembolso?: string
}): Promise<Resultado> {
  try {
    await api.post('/devolucoes', d)
    for (const p of ['/vendas', '/estoque', '/produtos', '/financeiro', '/orcamentos']) revalidatePath(p, 'layout')
    return { ok: true }
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível registrar' } }
}
