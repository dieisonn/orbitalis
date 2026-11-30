'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

type R = { ok: true; urlFatura?: string | null } | { ok: false; erro: string }
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')

type Detalhes = { pagamentos: { status: string; urlFatura: string | null }[] }

export async function assinar(dados: { cpfCnpj?: string; email?: string }): Promise<R> {
  try {
    const r = await api.post<Detalhes>('/cobranca/assinar', dados)
    revalidatePath('/assinatura')
    const aberta = r.pagamentos.find((p) => p.status === 'pendente' || p.status === 'vencido')
    return { ok: true, urlFatura: aberta?.urlFatura ?? null }
  } catch (e) {
    return { ok: false, erro: msg(e) }
  }
}

export async function cancelarAssinatura(): Promise<R> {
  try {
    await api.post('/cobranca/cancelar', {})
    revalidatePath('/assinatura')
    return { ok: true }
  } catch (e) {
    return { ok: false, erro: msg(e) }
  }
}
