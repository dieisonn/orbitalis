'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { registrarAviso, desfazerNaoConcluida } from './actions'

/** Fim da O.S.: o técnico responsável marca que o serviço NÃO foi concluído. A equipe recebe um alerta para programar a extensão. */
export function NaoConcluida({ osId, aberto }: { osId: string; aberto: { mensagem: string } | null }) {
  const router = useRouter()
  const [marcado, setMarcado] = useState(false)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, start] = useTransition()

  function enviar() {
    setErro(null)
    start(async () => {
      const r = await registrarAviso(osId, 'continuacao', texto)
      if (!r.ok) { setErro(r.error); return }
      setMarcado(false); setTexto(''); router.refresh()
    })
  }
  function desfazer() {
    setErro(null)
    start(async () => {
      const r = await desfazerNaoConcluida(osId)
      if (!r.ok) { setErro(r.error); return }
      router.refresh()
    })
  }

  if (aberto) {
    return (
      <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-orange-900 space-y-2">
        <p className="font-semibold">Você informou que o serviço não foi concluído</p>
        <p className="whitespace-pre-wrap">{aberto.mensagem}</p>
        <p className="text-xs">A equipe foi avisada e vai programar a continuação.</p>
        {erro && <p className="text-xs text-red-600">{erro}</p>}
        <button type="button" disabled={pendente} onClick={desfazer} className="text-xs underline disabled:opacity-50">Desfazer</button>
      </div>
    )
  }
  return (
    <div className="rounded-xl border border-border bg-white p-4 space-y-3">
      <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
        <input type="checkbox" checked={marcado} onChange={(e) => setMarcado(e.target.checked)} className="mt-0.5 h-4 w-4" />
        <span><strong>O serviço não foi concluído</strong><br /><span className="text-xs text-gray-500">Marque se ainda falta trabalho nesta O.S. e será preciso voltar.</span></span>
      </label>
      {marcado && (
        <div className="space-y-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={2000} placeholder="O que faltou concluir e por quê? (ex.: faltou peça, serviço maior que o previsto)" className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20" />
          {erro && <p className="text-xs text-red-600">{erro}</p>}
          <button type="button" disabled={pendente} onClick={enviar} className="rounded-lg bg-orange-600 hover:bg-orange-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pendente ? 'Enviando…' : 'Avisar a equipe'}</button>
        </div>
      )}
    </div>
  )
}
