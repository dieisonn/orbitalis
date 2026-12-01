'use client'
import { useState, useTransition } from 'react'
import { PRIORIDADES_OS, corPrioridade } from '@/lib/prioridade-os'
import { mudarPrioridade } from './actions'

export function PrioridadeSelect({ osId, valor }: { osId: string; valor: string }) {
  const [v, setV] = useState(valor)
  const [pend, iniciar] = useTransition()
  return (
    <select aria-label="Prioridade da O.S." value={v} disabled={pend} onChange={(e) => { const n = e.target.value; const ant = v; setV(n); iniciar(async () => { const r = await mudarPrioridade(osId, n); if (!r.ok) { setV(ant); alert(r.erro) } }) }}
      className={`text-xs font-semibold px-2 py-1 rounded-md border ${corPrioridade(v)}`}>
      {PRIORIDADES_OS.map((p) => <option key={p.valor} value={p.valor}>{p.rotulo}</option>)}
    </select>
  )
}
