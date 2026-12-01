'use client'
import { useState, useTransition } from 'react'
import { Pencil } from 'lucide-react'
import { alterarNumeroVenda } from '@/app/(admin)/configuracoes/actions'

export function NumeroVenda({ id, numero }: { id: string; numero: number }) {
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState(String(numero))
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const rotulo = `#${String(numero).padStart(4, '0')}`

  if (!editando) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-mono text-gray-500">
        {rotulo}
        <button type="button" onClick={() => setEditando(true)} aria-label="Alterar número da venda" title="Alterar número" className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700"><Pencil size={12} /></button>
      </span>
    )
  }
  function salvar() {
    setErro(null)
    iniciar(async () => {
      const r = await alterarNumeroVenda(id, Number(valor))
      if (r.ok) setEditando(false)
      else setErro(r.error)
    })
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <input type="number" min={1} step={1} value={valor} onChange={(e) => setValor(e.target.value)} aria-label="Número da venda" autoFocus
        className="w-28 px-2 py-1 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
      <button type="button" onClick={salvar} disabled={pendente || !(Number(valor) >= 1) || Number(valor) === numero} className="px-2.5 py-1 text-xs font-semibold text-white bg-action rounded-lg disabled:opacity-40">{pendente ? 'Salvando…' : 'Salvar'}</button>
      <button type="button" onClick={() => { setEditando(false); setValor(String(numero)); setErro(null) }} className="text-xs text-gray-500 hover:underline">Cancelar</button>
      {erro && <span role="alert" className="text-xs text-red-600">{erro}</span>}
    </span>
  )
}
