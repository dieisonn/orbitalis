import Link from 'next/link'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { Dica } from '@/components/ui/dash'
import { brl, dataBr } from '@/lib/financeiro'
import { GraficoCusto } from './grafico-custo'

export type ComprasProduto = {
  custoAtual: number
  compras: { id: string; data: string; quantidade: number; custoUnitario: number; custoMedioApos: number | null; variacaoPct: number | null; fornecedor: string | null; documento: string | null; notaCompraId: string | null }[]
}

const qtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })

export function HistoricoCompras({ dados, unidade }: { dados: ComprasProduto; unidade?: string }) {
  return (
    <section aria-labelledby="hist-compras" className="bg-white border border-border rounded-2xl p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="max-w-xl">
          <h2 id="hist-compras" className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">Histórico de custo · últimas {Math.min(4, dados.compras.length) || 4} compras
            <Dica texto="O custo do produto é atualizado a cada compra: se veio mais caro, vira a média ponderada pelo estoque; se veio igual ou mais barato, o custo se mantém; sem estoque, vale o custo da nova compra." /></h2>
          <p className="text-xs text-gray-500 mt-1">Mais cara → média ponderada com o estoque · mais barata → custo se mantém · estoque zerado → vale a nova compra.</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-gray-500">Custo atual</p>
          <p className="text-2xl font-bold tabular-nums text-gray-900">{brl(dados.custoAtual)}</p>
        </div>
      </div>
      <GraficoCusto compras={dados.compras} custoAtual={dados.custoAtual} />
      {dados.compras.length === 0 ? (
        <p className="text-sm text-gray-500 py-4">Nenhuma compra registrada ainda. As entradas de estoque com custo (e as notas de compra) aparecem aqui.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-500 border-b border-border">
              <th className="py-2 pr-3 font-medium">Data</th><th className="py-2 pr-3 font-medium">Fornecedor</th>
              <th className="py-2 pr-3 font-medium text-right">Qtd{unidade ? ` (${unidade})` : ''}</th>
              <th className="py-2 pr-3 font-medium text-right">Pagou (unid.)</th>
              <th className="py-2 pr-3 font-medium text-right">vs. compra anterior</th>
              <th className="py-2 font-medium text-right">Custo ficou</th>
            </tr></thead>
            <tbody>
              {dados.compras.slice(0, 4).map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <td className="py-2.5 pr-3 whitespace-nowrap text-gray-700">{dataBr(c.data)}</td>
                  <td className="py-2.5 pr-3 text-gray-700">{c.fornecedor ?? '—'}{c.documento && <span className="block text-[11px] text-gray-400">{c.notaCompraId ? <Link href={`/notas-compra/${c.notaCompraId}`} className="hover:underline">NF {c.documento}</Link> : `Doc. ${c.documento}`}</span>}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{qtd(c.quantidade)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">{brl(c.custoUnitario)}</td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">
                    {c.variacaoPct === null ? <span className="text-gray-400">—</span> : (
                      <span className={`inline-flex items-center gap-1 ${c.variacaoPct > 0 ? 'text-red-700' : c.variacaoPct < 0 ? 'text-emerald-700' : 'text-gray-500'}`}>
                        {c.variacaoPct > 0 ? <TrendingUp size={13} aria-hidden /> : c.variacaoPct < 0 ? <TrendingDown size={13} aria-hidden /> : null}
                        {c.variacaoPct > 0 ? '+' : ''}{c.variacaoPct.toLocaleString('pt-BR')}%
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-right tabular-nums text-gray-900">{c.custoMedioApos === null ? <span className="text-gray-400" title="Compra anterior à regra de custo médio">—</span> : brl(c.custoMedioApos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
