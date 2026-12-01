import Link from 'next/link'
import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import { brl, dataBr } from '@/lib/financeiro'
import { formatarDocumento } from '@/lib/suprimentos'
import { STATUS_PEDIDO, type StatusPedido } from '@/lib/compras'

type Painel = {
  fornecedor: { id: string; razaoSocial: string; nomeFantasia: string | null; cpfCnpj: string | null; telefone: string | null; email: string | null; cidade?: string | null; uf?: string | null }
  totais: { pagoNoTotal: number; pagamentos: number; emAberto: number; vencido: number; pedidosEmAndamento: number }
  contasAbertas: { id: string; descricao: string; valor: number; vencimento: string; vencida: boolean }[]
  pedidos: { id: string; numero: number; status: StatusPedido; total: number; criadoEm: string }[]
  notas: { id: string; numero: string | null; dataEmissao: string | null; valorTotal: number }[]
}

export default async function FornecedorPainelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let p: Painel
  try { p = await api.get<Painel>(`/fornecedores/${id}/painel`) } catch { notFound() }
  const f = p.fornecedor
  const cards = [
    ['Total pago', brl(p.totais.pagoNoTotal), `${p.totais.pagamentos} pagamento${p.totais.pagamentos === 1 ? '' : 's'}`, ''],
    ['A pagar', brl(p.totais.emAberto), 'contas em aberto', ''],
    ['Vencido', brl(p.totais.vencido), 'precisa de atenção', p.totais.vencido > 0 ? 'text-red-700' : ''],
    ['Pedidos em andamento', String(p.totais.pedidosEmAndamento), 'cotações e entregas', ''],
  ]
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <Link href="/fornecedores" className="text-sm text-gray-500 hover:text-primary">← Fornecedores</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-2">{f.nomeFantasia ?? f.razaoSocial}</h1>
        <p className="text-sm text-gray-500">{[f.razaoSocial !== (f.nomeFantasia ?? f.razaoSocial) ? f.razaoSocial : null, formatarDocumento(f.cpfCnpj), f.telefone, f.email].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map(([t, v, d, c]) => <div key={t} className="bg-white border border-border rounded-xl p-4"><p className="text-xs text-gray-500">{t}</p><p className={`text-lg font-bold mt-1 ${c || 'text-gray-900'}`}>{v}</p><p className="text-[11px] text-gray-400">{d}</p></div>)}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="bg-white border border-border rounded-xl overflow-hidden">
          <h2 className="px-5 py-3 border-b border-border text-sm font-semibold text-gray-900">Contas a pagar em aberto</h2>
          {p.contasAbertas.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Nenhuma conta em aberto.</p> : <ul className="divide-y divide-border">{p.contasAbertas.map((c) => (
            <li key={c.id} className="px-5 py-2.5 text-sm flex justify-between gap-3"><span className="text-gray-700 truncate">{c.descricao}<span className={`block text-[11px] ${c.vencida ? 'text-red-600' : 'text-gray-400'}`}>{c.vencida ? 'Venceu em ' : 'Vence em '}{dataBr(c.vencimento)}</span></span><span className="font-semibold text-gray-900">{brl(c.valor)}</span></li>))}</ul>}
        </section>
        <section className="bg-white border border-border rounded-xl overflow-hidden">
          <h2 className="px-5 py-3 border-b border-border text-sm font-semibold text-gray-900">Pedidos de compra</h2>
          {p.pedidos.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Nenhum pedido com este fornecedor.</p> : <ul className="divide-y divide-border">{p.pedidos.map((o) => (
            <li key={o.id} className="px-5 py-2.5 text-sm flex items-center justify-between gap-3"><Link href={`/pedidos-compra/${o.id}`} className="text-primary font-semibold hover:underline">#{String(o.numero).padStart(4, '0')}</Link><span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_PEDIDO[o.status].cor}`}>{STATUS_PEDIDO[o.status].rotulo}</span><span className="font-semibold text-gray-900">{brl(o.total)}</span></li>))}</ul>}
        </section>
      </div>
      <section className="bg-white border border-border rounded-xl overflow-hidden">
        <h2 className="px-5 py-3 border-b border-border text-sm font-semibold text-gray-900">Notas de compra recentes</h2>
        {p.notas.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Nenhuma nota de compra gerada.</p> : <ul className="divide-y divide-border">{p.notas.map((n) => (
          <li key={n.id} className="px-5 py-2.5 text-sm flex justify-between"><span className="text-gray-700">NF {n.numero ?? '—'} · {dataBr(n.dataEmissao)}</span><span className="font-semibold text-gray-900">{brl(n.valorTotal)}</span></li>))}</ul>}
      </section>
    </div>
  )
}
