import Link from 'next/link'
import { Plus } from 'lucide-react'
import { api } from '@/lib/api'
import { brl, dataBr } from '@/lib/financeiro'
import { STATUS_PEDIDO, type Pedido } from '@/lib/compras'

const ABAS = [['abertos', 'Em andamento'], ['cotacao', 'Cotações'], ['pedido', 'Aguardando entrega'], ['parcial', 'Recebidos em parte'], ['recebido', 'Recebidos'], ['cancelado', 'Cancelados'], ['todos', 'Todos']]

export default async function PedidosCompraPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status = 'abertos', q = '' } = await searchParams
  const qs = new URLSearchParams(); if (q) qs.set('q', q)
  if (status !== 'abertos') qs.set('status', status)
  let pedidos = await api.get<Pedido[]>(`/pedidos-compra?${qs}`).catch(() => [] as Pedido[])
  if (status === 'abertos') pedidos = pedidos.filter((p) => ['cotacao', 'pedido', 'parcial'].includes(p.status))
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Pedidos de compra</h1>
          <p className="text-gray-500 text-sm mt-1">Peça cotação ao fornecedor, transforme em pedido e receba: o estoque, o custo e a conta a pagar se atualizam sozinhos.</p>
        </div>
        <Link href="/pedidos-compra/novo" className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90"><Plus size={15} /> Nova cotação / pedido</Link>
      </div>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={q} placeholder="Buscar por fornecedor ou nº…" className="flex-1 min-w-56 px-3 py-2 text-sm bg-white border border-border rounded-lg" />
        <input type="hidden" name="status" value={status} />
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Buscar</button>
      </form>
      <div className="flex flex-wrap gap-1.5">
        {ABAS.map(([k, r]) => <Link key={k} href={`/pedidos-compra?status=${k}${q ? `&q=${encodeURIComponent(q)}` : ''}`} className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${status === k ? 'bg-primary text-white border-primary' : 'border-border text-gray-700 hover:bg-surface'}`}>{r}</Link>)}
      </div>
      {pedidos.length === 0 ? <div className="bg-white border border-dashed border-border rounded-xl py-14 text-center text-sm text-gray-500">Nenhum pedido nesta lista.</div> : (
        <div className="bg-white border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-surface text-xs font-semibold text-gray-500 uppercase tracking-wide"><th className="text-left px-4 py-3">Nº</th><th className="text-left px-4 py-3">Fornecedor</th><th className="text-left px-4 py-3 hidden md:table-cell">Itens</th><th className="text-left px-4 py-3 hidden md:table-cell">Previsão</th><th className="text-right px-4 py-3">Total</th><th className="text-left px-4 py-3">Situação</th></tr></thead>
            <tbody className="divide-y divide-border">
              {pedidos.map((p) => {
                const s = STATUS_PEDIDO[p.status]
                const rec = p.itens.filter((i) => i.quantidadeRecebida >= i.quantidade).length
                return (
                  <tr key={p.id} className="hover:bg-surface/60">
                    <td className="px-4 py-3 font-mono text-xs"><Link href={`/pedidos-compra/${p.id}`} className="text-primary font-semibold hover:underline">#{String(p.numero).padStart(4, '0')}</Link></td>
                    <td className="px-4 py-3"><Link href={`/pedidos-compra/${p.id}`} className="font-medium text-gray-900 hover:underline">{p.fornecedor ? (p.fornecedor.nomeFantasia ?? p.fornecedor.razaoSocial) : <span className="text-gray-400">Sem fornecedor</span>}</Link></td>
                    <td className="px-4 py-3 hidden md:table-cell text-gray-600">{p.itens.length} item{p.itens.length === 1 ? '' : 's'}{p.status !== 'cotacao' && p.status !== 'cancelado' ? ` · ${rec} recebido${rec === 1 ? '' : 's'}` : ''}</td>
                    <td className="px-4 py-3 hidden md:table-cell text-gray-600">{dataBr(p.previsaoEntrega)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">{brl(p.total)}</td>
                    <td className="px-4 py-3"><span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${s.cor}`}>{s.rotulo}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
