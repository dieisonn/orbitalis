import Link from 'next/link'
import { api } from '@/lib/api'
import { brl } from '@/lib/financeiro'

type Rel = { de: string; ate: string; quantidade: number; total: number; devolvido: number; ticketMedio: number; porMes: { mes: string; vendas: number; total: number }[]; topClientes: { id: string; nome: string; vendas: number; total: number }[] }

export default async function RelatorioVendasPage({ searchParams }: { searchParams: Promise<{ de?: string; ate?: string }> }) {
  const { de, ate } = await searchParams
  const qs = new URLSearchParams(); if (de) qs.set('de', de); if (ate) qs.set('ate', ate)
  const r = await api.get<Rel>(`/vendas/relatorio?${qs}`).catch(() => null)
  const max = Math.max(1, ...(r?.porMes.map((m) => m.total) ?? [1]))
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <Link href="/vendas" className="text-sm text-gray-500 hover:text-primary">← Vendas</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-2">Relatório de vendas</h1>
        <p className="text-sm text-gray-500">Vendas ativas do período, já descontadas as devoluções.</p>
      </div>
      <form className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-gray-500">De<input type="date" name="de" defaultValue={r?.de} className="block mt-1 px-3 py-2 text-sm bg-white border border-border rounded-lg" /></label>
        <label className="text-xs text-gray-500">Até<input type="date" name="ate" defaultValue={r?.ate} className="block mt-1 px-3 py-2 text-sm bg-white border border-border rounded-lg" /></label>
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Filtrar</button>
      </form>
      {!r ? <p className="text-sm text-gray-500">Não foi possível carregar o relatório.</p> : (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[['Vendas', String(r.quantidade)], ['Total vendido', brl(r.total)], ['Ticket médio', brl(r.ticketMedio)], ['Devolvido', brl(r.devolvido)]].map(([t, v]) => <div key={t} className="bg-white border border-border rounded-xl p-4"><p className="text-xs text-gray-500">{t}</p><p className="text-lg font-bold text-gray-900 mt-1">{v}</p></div>)}
        </div>
        <section className="bg-white border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-900 mb-3">Por mês</h2>
          {r.porMes.length === 0 ? <p className="text-sm text-gray-400">Sem vendas no período.</p> : <div className="space-y-2">{r.porMes.map((m) => (
            <div key={m.mes} className="flex items-center gap-3 text-sm"><span className="w-16 text-gray-500">{m.mes.split('-').reverse().join('/')}</span><div className="flex-1 h-5 bg-surface rounded"><div className="h-5 rounded bg-primary" style={{ width: `${(m.total / max) * 100}%` }} /></div><span className="w-28 text-right font-medium text-gray-900">{brl(m.total)}</span><span className="w-16 text-right text-xs text-gray-400">{m.vendas} venda{m.vendas === 1 ? '' : 's'}</span></div>))}</div>}
        </section>
        <section className="bg-white border border-border rounded-xl overflow-hidden">
          <h2 className="px-5 py-3 border-b border-border text-sm font-semibold text-gray-900">Maiores clientes</h2>
          {r.topClientes.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Sem vendas no período.</p> : <ul className="divide-y divide-border">{r.topClientes.map((c) => <li key={c.id} className="px-5 py-2.5 text-sm flex justify-between"><Link href={`/clientes/${c.id}`} className="text-gray-900 hover:underline">{c.nome}</Link><span className="text-gray-500">{c.vendas} · <span className="font-semibold text-gray-900">{brl(c.total)}</span></span></li>)}</ul>}
        </section>
      </>)}
    </div>
  )
}
