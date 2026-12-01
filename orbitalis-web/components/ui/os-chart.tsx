'use client'

import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, ReferenceLine,
} from 'recharts'

type Ponto = {
  mes: string
  aberta: number
  agendada: number
  em_andamento: number
  concluida: number
  cancelada: number
}

const LABEL: Record<string, string> = {
  aberta: 'Abertas',
  em_andamento: 'Em Andamento',
  concluida: 'Concluídas',
  cancelada: 'Canceladas',
}

const COR: Record<string, string> = {
  aberta: '#3b82f6',
  em_andamento: '#d98a1c',
  concluida: '#2f9e6b',
  cancelada: '#d64545',
}

function mesAtual() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function formatMes(mes: string) {
  const [ano, m] = mes.split('-')
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']
  return `${meses[parseInt(m, 10) - 1]}/${ano.slice(2)}`
}

function CustomTick({ x, y, payload, atualLabel }: {
  x?: number | string; y?: number | string; payload?: { value: string }; atualLabel: string
}) {
  if (!payload) return null
  const isAtual = payload.value === atualLabel
  const cx = Number(x ?? 0)
  const cy = Number(y ?? 0)
  return (
    <g transform={`translate(${cx},${cy})`}>
      <text
        x={0} y={0} dy={4}
        textAnchor="end"
        transform="rotate(-40)"
        fontSize={isAtual ? 11 : 10}
        fontWeight={isAtual ? 700 : 400}
        fill={isAtual ? '#16226b' : '#6b7280'}
      >
        {payload.value}
      </text>
    </g>
  )
}

export function OsChart({ data, ano }: { data: Ponto[]; ano: number }) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-gray-400 text-sm">
        Sem dados históricos ainda.
      </div>
    )
  }

  const atual = mesAtual()
  const atualLabel = formatMes(atual)
  const anoAtual = new Date().getFullYear()
  const mostrarLinha = ano === anoAtual
  const formatted = data.map((d) => ({ ...d, mes: formatMes(d.mes) }))

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={formatted} margin={{ top: 4, right: 16, left: -16, bottom: 0 }} barCategoryGap="25%">
        <CartesianGrid strokeDasharray="2 4" stroke="#e5e7e3" vertical={false} />
        <XAxis
          dataKey="mes"
          tick={(props) => <CustomTick {...props} atualLabel={mostrarLinha ? atualLabel : ''} />}
          interval={0}
          height={48}
          tickLine={false}
        />
        <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} allowDecimals={false} />
        <Tooltip
          cursor={{ fill: 'rgba(59,91,219,0.06)' }}
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null
            return (
              <div style={{ background: '#fff', border: '1px solid #d9ddd7', borderRadius: 10, padding: '8px 10px', fontSize: 12, color: '#111827', boxShadow: '0 2px 8px rgba(0,0,0,.08)' }}>
                <p style={{ margin: '0 0 4px', fontWeight: 600 }}>{label}</p>
                {payload.filter((x) => Number(x.value) > 0).map((x) => (
                  <p key={String(x.dataKey)} style={{ margin: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: COR[String(x.dataKey)] }} />
                    {LABEL[String(x.dataKey)] ?? String(x.dataKey)}: <strong>{String(x.value)}</strong>
                  </p>
                ))}
              </div>
            )
          }}
        />
        <Legend formatter={(name) => LABEL[name] ?? name} wrapperStyle={{ fontSize: 12 }} />
        {mostrarLinha && (
          <ReferenceLine x={atualLabel} stroke="#16226b" strokeDasharray="4 2" strokeWidth={1.5} />
        )}
        {Object.keys(COR).map((key) => (
          <Bar key={key} dataKey={key} fill={COR[key]} stackId="a" radius={key === 'cancelada' ? [4, 4, 0, 0] : undefined} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
