'use client'
import { Area, Bar, CartesianGrid, ComposedChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import type { PeriodoFluxo } from '@/lib/financeiro'
import { brl } from '@/lib/financeiro'

const ROTULO: Record<string, string> = { entradas: 'Entradas', saidas: 'Saídas', saldoProjetado: 'Saldo projetado' }
const COR: Record<string, string> = { entradas: '#2f9e6b', saidas: '#d64545', saldoProjetado: '#3b5bdb' }
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

function rotuloPeriodo(p: string) {
  if (p.length === 7) return `${MESES[Number(p.slice(5)) - 1]}/${p.slice(2, 4)}`
  return `${p.slice(8)}/${p.slice(5, 7)}`
}
const curto = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : String(Math.round(v)))

export function FluxoChart({ periodos }: { periodos: PeriodoFluxo[] }) {
  const dados = periodos.map((p) => ({
    rotulo: rotuloPeriodo(p.periodo),
    entradas: p.entradasRealizadas + p.entradasPrevistas,
    saidas: -(p.saidasRealizadas + p.saidasPrevistas),
    saldoProjetado: p.saldoProjetado,
  }))
  return (
    <div role="img" aria-label="Gráfico do fluxo de caixa: entradas, saídas e saldo projetado por período">
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={dados} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} stackOffset="sign" barCategoryGap="22%">
          <defs>
            <linearGradient id="gSaldo" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b5bdb" stopOpacity={0.22} /><stop offset="100%" stopColor="#3b5bdb" stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 4" stroke="#e5e7e3" vertical={false} />
          <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
          <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} tickFormatter={curto} width={44} tickLine={false} axisLine={false} />
          <ReferenceLine y={0} stroke="#9ca3af" />
          <Tooltip
            cursor={{ fill: 'rgba(59,91,219,0.06)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              return (
                <div style={{ background: '#fff', border: '1px solid #d9ddd7', borderRadius: 10, padding: '8px 10px', fontSize: 12, color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
                  <p style={{ margin: '0 0 4px', fontWeight: 600 }}>{label}</p>
                  {payload.map((x) => (
                    <p key={String(x.dataKey)} style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: COR[String(x.dataKey)] }} />
                      {ROTULO[String(x.dataKey)]}: <strong>{brl(Math.abs(Number(x.value)))}</strong>
                    </p>
                  ))}
                </div>
              )
            }}
          />
          <Legend formatter={(n) => ROTULO[n] ?? n} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="entradas" stackId="f" fill={COR.entradas} radius={[4, 4, 0, 0]} />
          <Bar dataKey="saidas" stackId="f" fill={COR.saidas} radius={[0, 0, 4, 4]} />
          <Area type="monotone" dataKey="saldoProjetado" stroke={COR.saldoProjetado} strokeWidth={2.5} fill="url(#gSaldo)" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
