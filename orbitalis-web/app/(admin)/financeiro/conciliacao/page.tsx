import { api } from '@/lib/api'
import type { Conta } from '@/lib/financeiro'
import { ConciliacaoClient } from './client'

export default async function ConciliacaoPage() {
  const contas = await api.get<Conta[]>('/financeiro/contas').catch(() => [] as Conta[])
  return <ConciliacaoClient contas={contas.filter((c) => c.ativa)} />
}
