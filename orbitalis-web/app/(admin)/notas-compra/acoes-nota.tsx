'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { excluirNota, ignorarNota } from './actions'

export function AcoesNota({ id, situacao, temXml }: { id: string; situacao: string; temXml: boolean }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState('')
  const rodar = (fn: () => Promise<{ ok: boolean; erro?: string }>) => iniciar(async () => { const r = await fn(); if (!r.ok) setErro(r.erro ?? 'Falhou'); else router.refresh() })
  const btn = 'px-2 py-1 text-xs border border-border rounded-md bg-white hover:bg-surface disabled:opacity-60'
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {temXml && <a href={`/api/notas-compra/${id}/xml`} className={btn}>XML</a>}
      {situacao !== 'compra_gerada' && (
        situacao === 'ignorada'
          ? <button type="button" disabled={pendente} onClick={() => rodar(() => ignorarNota(id, false))} className={btn}>Reabrir</button>
          : <button type="button" disabled={pendente} onClick={() => rodar(() => ignorarNota(id, true))} className={btn}>Ignorar</button>
      )}
      {situacao !== 'compra_gerada' && (
        <button type="button" disabled={pendente} onClick={() => { if (confirm('Excluir esta nota importada? O XML será removido do sistema.')) rodar(() => excluirNota(id)) }} className={`${btn} text-red-600`}>Excluir</button>
      )}
      {erro && <span role="alert" className="text-xs text-red-600">{erro}</span>}
    </div>
  )
}
