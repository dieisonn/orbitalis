'use client'

import { useState, useTransition } from 'react'
import { Link2 } from 'lucide-react'
import { vincularVisitas } from './actions'

export type Sugestao = {
  orcamentoId: string; numero: number; titulo: string; cliente: string
  visita: { id: string; numero: number | null; sigla: string; dataConclusao: string | null }
}

const num = (sigla: string, n: number | null) => `${sigla}-${String(n ?? 0).padStart(4, '0')}`

export function VincularAntigos({ sugestoes }: { sugestoes: Sugestao[] }) {
  const [aberto, setAberto] = useState(false)
  const [marcados, setMarcados] = useState<Set<string>>(new Set(sugestoes.map((s) => s.orcamentoId)))
  const [msg, setMsg] = useState('')
  const [pendente, iniciar] = useTransition()
  if (sugestoes.length === 0) return null

  const aplicar = () =>
    iniciar(async () => {
      const itens = sugestoes.filter((s) => marcados.has(s.orcamentoId)).map((s) => ({ orcamentoId: s.orcamentoId, visitaId: s.visita.id }))
      const r = await vincularVisitas(itens)
      setMsg(r.ok ? `${r.vinculados} orçamento(s) vinculado(s).` : (r.erro ?? 'Erro'))
    })

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-amber-900">
          <b>{sugestoes.length}</b> orçamento(s) antigo(s) não estão ligados a nenhuma visita, por isso não aparecem no funil. Encontramos a visita provável de cada um (mesmo cliente, concluída antes do orçamento).
        </p>
        <button onClick={() => setAberto(!aberto)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-amber-300 rounded-lg">
          <Link2 size={14} /> {aberto ? 'Ocultar' : 'Revisar e vincular'}
        </button>
      </div>
      {aberto && (
        <div className="mt-3 space-y-2">
          <div className="max-h-72 overflow-y-auto bg-white border border-amber-200 rounded-lg divide-y divide-amber-100">
            {sugestoes.map((s) => (
              <label key={s.orcamentoId} className="flex items-start gap-2 px-3 py-2 text-xs cursor-pointer">
                <input
                  type="checkbox" className="mt-0.5" checked={marcados.has(s.orcamentoId)}
                  onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(s.orcamentoId)) n.delete(s.orcamentoId); else n.add(s.orcamentoId); return n })}
                />
                <span className="text-gray-700">
                  Orç. #{s.numero} — {s.titulo} <span className="text-gray-400">({s.cliente})</span>
                  <br />↳ visita {num(s.visita.sigla, s.visita.numero)}{s.visita.dataConclusao ? ` de ${new Date(s.visita.dataConclusao).toLocaleDateString('pt-BR')}` : ''}
                </span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button onClick={aplicar} disabled={pendente || marcados.size === 0} className="px-4 py-2 text-xs font-medium bg-primary text-white rounded-lg disabled:opacity-50">
              {pendente ? 'Vinculando…' : `Vincular ${marcados.size} selecionado(s)`}
            </button>
            {msg && <span className="text-xs text-amber-900">{msg}</span>}
          </div>
        </div>
      )}
    </div>
  )
}
