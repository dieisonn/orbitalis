'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { excluirNota, ignorarNota, manifestarNota } from './actions'

export function AcoesNota({ id, situacao, temXml, manifestacao }: { id: string; situacao: string; temXml: boolean; manifestacao: string | null }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState('')
  const rodar = (fn: () => Promise<{ ok: boolean; erro?: string }>) => iniciar(async () => { const r = await fn(); if (!r.ok) setErro(r.erro ?? 'Falhou'); else router.refresh() })
  const [aviso, setAviso] = useState('')
  const [menu, setMenu] = useState(false)
  function manifestar(tipo: 'ciencia' | 'confirmada' | 'desconhecida' | 'nao_realizada') {
    setMenu(false); setErro(''); setAviso('')
    let just: string | undefined
    if (tipo === 'nao_realizada') {
      just = window.prompt('Justificativa (mínimo 15 caracteres):') ?? undefined
      if (!just) return
    } else if (tipo === 'desconhecida' && !confirm('Informar à SEFAZ que você NÃO reconhece esta operação? Use só para notas que não são suas.')) return
    iniciar(async () => { const r = await manifestarNota(id, tipo, just); if (!r.ok) setErro(r.erro); else { setAviso(r.mensagem); router.refresh() } })
  }
  const btn = 'px-2 py-1 text-xs border border-border rounded-md bg-white hover:bg-surface disabled:opacity-60'
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {situacao !== 'cancelada' && situacao !== 'compra_gerada' && (
        <div className="relative">
          <button type="button" disabled={pendente} onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu} className={btn}>Manifestar ▾</button>
          {menu && (
            <div role="menu" className="absolute right-0 z-20 mt-1 w-56 bg-white border border-border rounded-lg shadow-lg text-left text-xs">
              {([['ciencia', 'Ciência da operação'], ['confirmada', 'Confirmar operação'], ['desconhecida', 'Desconheço esta operação'], ['nao_realizada', 'Operação não realizada']] as const).map(([t, r]) => (
                <button key={t} role="menuitem" type="button" onClick={() => manifestar(t)} className={`block w-full text-left px-3 py-2 hover:bg-surface ${manifestacao === t ? 'font-semibold' : ''}`}>{r}{manifestacao === t ? ' ✓' : ''}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {temXml && <a href={`/api/notas-compra/${id}/xml`} className={btn}>XML</a>}
      {situacao !== 'compra_gerada' && (
        situacao === 'ignorada'
          ? <button type="button" disabled={pendente} onClick={() => rodar(() => ignorarNota(id, false))} className={btn}>Reabrir</button>
          : <button type="button" disabled={pendente} onClick={() => rodar(() => ignorarNota(id, true))} className={btn}>Ignorar</button>
      )}
      {situacao !== 'compra_gerada' && (
        <button type="button" disabled={pendente} onClick={() => { if (confirm('Excluir esta nota importada? O XML será removido do sistema.')) rodar(() => excluirNota(id)) }} className={`${btn} text-red-600`}>Excluir</button>
      )}
      {aviso && <span role="status" className="text-xs text-green-700 max-w-[14rem] text-right">{aviso}</span>}
      {erro && <span role="alert" className="text-xs text-red-600">{erro}</span>}
    </div>
  )
}
