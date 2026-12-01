'use client'

import { CartesianGrid, Line, LineChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { brl } from '@/lib/financeiro'
import type { ComprasProduto } from './historico-compras'

const COR_PAGOU = '#3b5bdb'
const COR_CUSTO = '#d98a1c'

/** Evolução do preço pago em cada compra (linha azul) e do custo do produto (linha âmbar, em degraus). */
export function GraficoCusto({ compras, custoAtual }: { compras: ComprasProduto['compras']; custoAtual: number }) {
  const ordem = [...compras].reverse() // da mais antiga para a mais nova
  if (ordem.length < 2) return null
  const dados = ordem.map((c, i) => ({
    rotulo: new Date(c.data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }),
    pagou: c.custoUnitario,
    custo: c.custoMedioApos ?? (i === ordem.length - 1 ? custoAtual : null),
    qtd: c.quantidade,
    fornecedor: c.fornecedor,
  }))
  const valores = dados.flatMap((d) => [d.pagou, d.custo ?? d.pagou])
  const min = Math.min(...valores), max = Math.max(...valores)
  const folga = Math.max((max - min) * 0.25, max * 0.05, 1)

  return (
    <div role="img" aria-label="Gráfico do preço pago em cada compra e do custo do produto ao longo do tempo" className="mb-4">
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={dados} margin={{ top: 24, right: 24, left: 0, bottom: 4 }}>
          <defs>
            <linearGradient id="gPagou" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={COR_PAGOU} stopOpacity={0.18} /><stop offset="100%" stopColor={COR_PAGOU} stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" stroke="#e5e7e3" vertical={false} />
          <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis domain={[Math.max(0, Math.floor(min - folga)), Math.ceil(max + folga)]} tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} width={52} tickFormatter={(v) => `R$ ${v}`} />
          <Tooltip
            cursor={{ stroke: '#cbd5e1' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as (typeof dados)[number]
              return (
                <div style={{ background: '#fff', border: '1px solid #d9ddd7', borderRadius: 10, padding: '8px 10px', fontSize: 12, color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
                  <p style={{ margin: '0 0 4px', fontWeight: 600 }}>Compra de {label}{d.fornecedor ? ` · ${d.fornecedor}` : ''}</p>
                  <p style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 4, background: COR_PAGOU }} />Pagou: <strong>{brl(d.pagou)}</strong> · {d.qtd.toLocaleString('pt-BR')} un</p>
                  {d.custo !== null && <p style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: COR_CUSTO }} />Custo ficou: <strong>{brl(d.custo)}</strong></p>}
                </div>
              )
            }}
          />
          <Line type="stepAfter" dataKey="custo" stroke={COR_CUSTO} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
          <Line type="monotone" dataKey="pagou" stroke={COR_PAGOU} strokeWidth={2.5} dot={{ r: 5, fill: '#fff', stroke: COR_PAGOU, strokeWidth: 2.5 }} activeDot={{ r: 6 }} isAnimationActive={false}>
            <LabelList dataKey="pagou" position="top" offset={10} formatter={(v) => brl(Number(v))} style={{ fontSize: 11, fontWeight: 600, fill: '#16226b' }} />
          </Line>
        </LineChart>
      </ResponsiveContainer>
      <div className="flex flex-wrap gap-4 text-xs text-gray-600 mt-1 pl-1">
        <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 rounded" style={{ background: COR_PAGOU }} />Preço pago em cada compra</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" style={{ borderColor: COR_CUSTO }} />Custo do produto (após a compra)</span>
      </div>
    </div>
  )
}
