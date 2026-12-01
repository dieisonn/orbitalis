import Link from 'next/link'
import { api } from '@/lib/api'
import { Hash, ShoppingBag } from 'lucide-react'
import { ConfigSecao } from '@/components/ui/config-secao'
import { NumeracaoLinhas, type Numeracao } from '../configuracoes/numeracao-card'

type Venda = {
  id: string; numero: number; status: 'ativa' | 'cancelada'; titulo: string; total: number; criadoEm: string
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  orcamento: { id: string; numero: number } | null
  notasAutorizadas: number; notasTotal: number
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default async function VendasPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const sp = await searchParams
  const q = (sp.q ?? '').trim()
  const status = sp.status === 'cancelada' ? 'cancelada' : sp.status === 'todas' ? '' : 'ativa'
  const qs = new URLSearchParams()
  if (q) qs.set('q', q)
  if (status) qs.set('status', status)
  const [vendas, numeracoes] = await Promise.all([
    api.get<Venda[]>(`/vendas?${qs}`).catch(() => [] as Venda[]),
    api.get<Numeracao[]>('/configuracao/numeracao').catch(() => [] as Numeracao[]),
  ])
  const aba = (v: string, rotulo: string, atual: boolean) => (
    <Link href={`/vendas?status=${v}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className={`px-3 py-1.5 text-sm rounded-lg border ${atual ? 'bg-primary text-white border-primary' : 'border-border text-gray-600 hover:bg-white'}`}>{rotulo}</Link>
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Vendas</h1>
          <p className="text-sm text-gray-500 mt-0.5">Cada orçamento aprovado vira uma venda. É dela que saem a nota fiscal e as contas a receber.</p>
        </div>
        <div className="flex gap-2"><Link href="/vendas/relatorio" className="inline-flex items-center px-4 py-2 border border-border text-sm font-medium text-gray-600 rounded-lg hover:bg-surface">Relatório</Link><Link href="/vendas/nova" className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90">+ Nova venda</Link></div>
      </div>

      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por cliente, título ou número…" className="flex-1 min-w-56 px-3 py-2 text-sm bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30" />
        <input type="hidden" name="status" value={sp.status ?? ''} />
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Buscar</button>
        <div className="flex gap-1.5">{aba('ativa', 'Ativas', status === 'ativa')}{aba('cancelada', 'Canceladas', status === 'cancelada')}{aba('todas', 'Todas', status === '')}</div>
      </form>

      {vendas.length === 0 ? (
        <div className="bg-white border border-dashed border-border rounded-xl py-14 text-center text-sm text-gray-500">
          <ShoppingBag size={28} className="mx-auto text-gray-300 mb-2" aria-hidden />
          Nenhuma venda{q ? ' encontrada' : ' ainda'}. Aprove um orçamento para gerar a primeira.
        </div>
      ) : (
        <div className="bg-white border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/20 text-xs text-gray-500">
                <th className="px-4 py-2.5 text-left font-medium">Nº</th>
                <th className="px-4 py-2.5 text-left font-medium">Cliente</th>
                <th className="px-4 py-2.5 text-left font-medium hidden md:table-cell">Origem</th>
                <th className="px-4 py-2.5 text-left font-medium">Data</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="px-4 py-2.5 text-left font-medium">Notas</th>
                <th className="px-4 py-2.5 text-right font-medium">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {vendas.map((v) => (
                <tr key={v.id} className="hover:bg-surface/60">
                  <td className="px-4 py-3 font-mono text-xs"><Link href={`/vendas/${v.id}`} className="text-primary font-semibold hover:underline">#{String(v.numero).padStart(4, '0')}</Link></td>
                  <td className="px-4 py-3">
                    <Link href={`/vendas/${v.id}`} className="font-medium text-gray-900 hover:underline">{v.cliente.nomeFantasia ?? v.cliente.razaoSocial}</Link>
                    <p className="text-xs text-gray-500 truncate max-w-xs">{v.titulo}</p>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{v.orcamento ? <Link href={`/orcamentos/${v.orcamento.id}`} className="hover:underline">Orçamento #{String(v.orcamento.numero).padStart(4, '0')}</Link> : '—'}</td>
                  <td className="px-4 py-3 text-gray-600">{new Date(v.criadoEm).toLocaleDateString('pt-BR')}</td>
                  <td className="px-4 py-3 text-right font-medium text-gray-900">{brl(v.total)}</td>
                  <td className="px-4 py-3">
                    {v.status === 'cancelada'
                      ? <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-50 text-red-700">Cancelada</span>
                      : v.notasTotal === 0
                        ? <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">Sem nota</span>
                        : <span className="text-[11px] px-2 py-0.5 rounded-full bg-green-50 text-green-700">{v.notasAutorizadas} emitida{v.notasAutorizadas === 1 ? '' : 's'}</span>}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {v.status === 'ativa'
                      ? <Link href={`/vendas/${v.id}`} className="inline-flex px-3 py-1.5 text-xs font-semibold rounded-lg bg-action text-white hover:bg-action/90">Emitir nota</Link>
                      : <span className="text-xs text-gray-400">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="group">
        <summary className="cursor-pointer text-sm text-gray-600 hover:text-gray-900 inline-flex items-center gap-1.5"><Hash size={14} aria-hidden />Numeração das vendas</summary>
        <div className="mt-3">
          <ConfigSecao icone={<Hash size={16} />} titulo="Numeração" descricao="Vindo de outro sistema? Defina o número da próxima venda. Para mudar o número de uma venda já criada, abra a venda e clique no lápis ao lado do número.">
            <NumeracaoLinhas numeracoes={numeracoes.filter((n) => n.nome === 'venda')} />
          </ConfigSecao>
        </div>
      </details>
    </div>
  )
}
