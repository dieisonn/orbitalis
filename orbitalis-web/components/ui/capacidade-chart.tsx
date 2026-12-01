'use client'

import { fmtHoras } from '@/lib/horas'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export type DiaCap = { data: string; capacidadeMin: number; programadoMin: number; realizadoMin: number; tecnicosEmCampo: number }

const ROTULO: Record<string, string> = { capacidade: 'Disponível', programado: 'Programado', realizado: 'Realizado' }
const COR: Record<string, string> = { capacidade: '#94a3b8', programado: '#3b5bdb', realizado: '#2f9e6b' }
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']


export function CapacidadeChart({ dias }: { dias: DiaCap[] }) {
  const dados = dias.map((d) => {
    const dt = new Date(`${d.data}T12:00:00-03:00`)
    return {
      dataIso: d.data,
      rotulo: dias.length <= 7 ? `${DIAS[dt.getDay()]} ${d.data.slice(8)}` : d.data.slice(8),
      capacidade: +(d.capacidadeMin / 60).toFixed(2),
      programado: +(d.programadoMin / 60).toFixed(2),
      realizado: +(d.realizadoMin / 60).toFixed(2),
    }
  })
  return (
    <div role="img" aria-label="Gráfico de horas disponíveis, programadas e realizadas por dia">
      <ResponsiveContainer width="100%" height={280}>
        <BarChart data={dados} margin={{ top: 4, right: 8, left: -12, bottom: 0 }} barCategoryGap="12%" barGap={2}>
          <CartesianGrid strokeDasharray="2 4" stroke="#d9ddd7" vertical={false} />
          <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: '#6b7280' }} tickLine={false} interval={0} />
          <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} unit="h" allowDecimals={false} />
          <Tooltip
            cursor={{ fill: 'rgba(79,111,181,0.08)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const iso = String((payload[0].payload as { dataIso: string }).dataIso)
              const dt = new Date(`${iso}T12:00:00-03:00`)
              return (
                <div style={{ background: '#fff', border: '1px solid #d9ddd7', borderRadius: 8, padding: '8px 10px', fontSize: 12, color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
                  <p style={{ margin: '0 0 4px', fontWeight: 600 }}>{DIAS[dt.getDay()]}, {iso.slice(8)}/{iso.slice(5, 7)}</p>
                  {payload.map((x) => (
                    <p key={String(x.dataKey)} style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: COR[String(x.dataKey)] }} />
                      {ROTULO[String(x.dataKey)]}: <strong>{fmtHoras(Number(x.value) * 60)}</strong>
                    </p>
                  ))}
                </div>
              )
            }}
          />
          <Legend formatter={(n) => ROTULO[n] ?? n} wrapperStyle={{ fontSize: 12 }} />
          {Object.keys(COR).map((k) => <Bar key={k} dataKey={k} fill={COR[k]} radius={[3, 3, 0, 0]} maxBarSize={dados.length > 10 ? 8 : 26} minPointSize={0} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
