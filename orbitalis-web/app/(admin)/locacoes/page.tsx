import Link from 'next/link'
import { api } from '@/lib/api'
import { LocacoesClient, type Locacao } from './client'

export default async function LocacoesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status = 'ativa', q = '' } = await searchParams
  const qs = new URLSearchParams(); if (status !== 'todas') qs.set('status', status); if (q) qs.set('q', q)
  const [itens, clientes] = await Promise.all([
    api.get<Locacao[]>(`/locacoes?${qs}`).catch(() => [] as Locacao[]),
    api.get<{ data: { id: string; razaoSocial: string; nomeFantasia: string | null }[] }>('/clientes?perPage=1000').then((r) => r.data).catch(() => []),
  ])
  const abas = [['ativa', 'Ativas'], ['devolvida', 'Devolvidas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']]
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Locações</h1>
        <p className="text-sm text-gray-500 mt-1">Equipamentos e bens alugados a clientes: período, valor e devolução. Pode lançar a cobrança em contas a receber.</p>
      </div>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por bem ou cliente…" className="flex-1 min-w-56 px-3 py-2 text-sm bg-white border border-border rounded-lg" />
        <input type="hidden" name="status" value={status} />
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Buscar</button>
      </form>
      <div className="flex gap-1.5">{abas.map(([k, r]) => <Link key={k} href={`/locacoes?status=${k}`} className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${status === k ? 'bg-primary text-white border-primary' : 'border-border text-gray-700 hover:bg-surface'}`}>{r}</Link>)}</div>
      <LocacoesClient itens={itens} clientes={clientes.map((c) => ({ id: c.id, nome: c.nomeFantasia ?? c.razaoSocial }))} />
    </div>
  )
}
