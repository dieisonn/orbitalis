'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, Ban } from 'lucide-react'
import { resolverAviso } from '../actions'

export type AvisoOs = {
  id: string; tipo: 'recusa' | 'alerta'; categoria: string | null; mensagem: string
  usuarioNome: string | null; criadoEm: string; resolvidoEm: string | null; resolvidoPorNome: string | null
}
const CATEGORIA: Record<string, string> = { endereco: 'Endereço', cliente: 'Nome do cliente', horario: 'Horário', outro: 'Outro' }
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' })

/** Recusas (vermelho) e alertas (amarelo) registrados pelo técnico responsável. Só a equipe interna vê. */
export function AvisosOs({ osId, avisos }: { osId: string; avisos: AvisoOs[] }) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  if (!avisos.length) return null
  const mudar = (a: AvisoOs) => start(async () => {
    setErro(null)
    const r = await resolverAviso(osId, a.id, !a.resolvidoEm)
    if (!r.ok) setErro(r.error); else router.refresh()
  })
  return (
    <div className="space-y-2">
      {avisos.map((a) => {
        const recusa = a.tipo === 'recusa'
        const cor = a.resolvidoEm ? 'bg-gray-50 border-border text-gray-600' : recusa ? 'bg-red-50 border-red-300 text-red-900' : 'bg-yellow-50 border-yellow-300 text-yellow-900'
        const Icone = recusa ? Ban : AlertTriangle
        return (
          <div key={a.id} className={`rounded-xl border px-4 py-3 text-sm ${cor}`}>
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold flex items-center gap-1.5">
                <Icone size={14} />
                {recusa ? 'Recusa do responsável' : `Alerta do responsável${a.categoria ? ` · ${CATEGORIA[a.categoria] ?? a.categoria}` : ''}`}
                {a.resolvidoEm && <span className="text-xs font-medium opacity-70">· resolvido</span>}
              </p>
              <button type="button" disabled={pendente} onClick={() => mudar(a)} className="shrink-0 text-xs underline disabled:opacity-50">
                {a.resolvidoEm ? 'Reabrir' : 'Marcar como resolvido'}
              </button>
            </div>
            <p className="mt-1 whitespace-pre-wrap">{a.mensagem}</p>
            <p className="mt-1 text-xs opacity-70">
              {a.usuarioNome ?? 'Responsável'} em {quando(a.criadoEm)}
              {a.resolvidoEm ? ` · resolvido por ${a.resolvidoPorNome ?? '—'} em ${quando(a.resolvidoEm)}` : ''}
            </p>
          </div>
        )
      })}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  )
}
