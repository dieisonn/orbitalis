'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, Trash2, Loader2, Download, Printer, Copy } from 'lucide-react'
import { STATUS_COLOR, STATUS_LABEL as BASE_LABEL } from '@/lib/orcamento'

const STATUS_LABEL: Record<string, string> = { ...BASE_LABEL, enviado: 'Enviado' }

const STATUS_ORDEM = ['rascunho', 'enviado', 'aprovado', 'rejeitado', 'expirado'] as const
const msgErro = (d: any, padrao: string) => (Array.isArray(d?.message) ? d.message[0] : d?.message) ?? padrao

/** Status do orçamento trocável direto na lista (o select tem a cara da etiqueta de status). */
export function StatusInline({ id, status }: { id: string; status: keyof typeof STATUS_COLOR }) {
  const router = useRouter()
  const [carregando, setCarregando] = useState(false)

  async function trocar(novo: string) {
    if (novo === status) return
    setCarregando(true)
    try {
      const res = await fetch(`/api/orcamentos/${id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: novo }) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { alert(msgErro(d, 'Não foi possível mudar o status')); return }
      if (d.avisos?.length) alert(d.avisos.join(' '))
      router.refresh()
    } finally { setCarregando(false) }
  }

  return (
    <span className="inline-flex items-center gap-1">
      <select value={status} disabled={carregando} onChange={(e) => trocar(e.target.value)} aria-label="Status do orçamento"
        className={`appearance-none cursor-pointer pl-2.5 pr-2.5 py-0.5 rounded-full text-[11px] font-medium border-0 focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60 ${STATUS_COLOR[status]}`}>
        {STATUS_ORDEM.map((s) => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}</option>)}
      </select>
      {carregando && <Loader2 size={12} className="animate-spin text-gray-400" />}
    </span>
  )
}

/** Ações do orçamento direto na lista: baixar, imprimir, editar e excluir. */
export function AcoesLinhaOrcamento({ id, numero, status, temOs }: { id: string; numero: number; status: string; temOs: boolean }) {
  const router = useRouter()
  const [carregando, setCarregando] = useState(false)
  const rotulo = `#${String(numero).padStart(4, '0')}`
  const btn = 'p-1.5 text-gray-500 rounded-md hover:bg-surface'

  async function duplicar() {
    setCarregando(true)
    try {
      const res = await fetch(`/api/orcamentos/${id}/duplicar`, { method: 'POST' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok || !d.id) { alert(msgErro(d, 'Não foi possível duplicar')); return }
      router.push(`/orcamentos/${d.id}/editar`)
    } finally { setCarregando(false) }
  }

  async function excluir() {
    if (temOs) { alert('Este orçamento já gerou uma O.S. e não pode ser excluído.'); return }
    if (!confirm(status === 'aprovado' ? `Excluir o orçamento ${rotulo} aprovado? A baixa de estoque será devolvida.` : `Excluir o orçamento ${rotulo}?`)) return
    setCarregando(true)
    const res = await fetch(`/api/orcamentos/${id}`, { method: 'DELETE' })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      alert(msgErro(d, 'Não foi possível excluir'))
      setCarregando(false)
      return
    }
    router.refresh()
    setCarregando(false)
  }

  return (
    <div className="flex items-center justify-end gap-0.5">
      <a href={`/api/orcamentos/${id}/arquivo`} aria-label={`Baixar PDF do orçamento ${rotulo}`} title="Baixar PDF" className={`${btn} hover:text-primary`}>
        <Download size={15} />
      </a>
      <a href={`/api/orcamentos/${id}/arquivo?inline=1`} target="_blank" rel="noreferrer" aria-label={`Imprimir orçamento ${rotulo}`} title="Imprimir" className={`${btn} hover:text-primary`}>
        <Printer size={15} />
      </a>
      <button type="button" onClick={duplicar} disabled={carregando} aria-label={`Duplicar orçamento ${rotulo}`} title="Duplicar" className={`${btn} hover:text-primary disabled:opacity-50`}>
        <Copy size={15} />
      </button>
      <Link href={`/orcamentos/${id}/editar`} aria-label={`Editar orçamento ${rotulo}`} title="Editar" className={`${btn} hover:text-primary`}>
        <Pencil size={15} />
      </Link>
      <button type="button" onClick={excluir} disabled={carregando} aria-label={`Excluir orçamento ${rotulo}`} title="Excluir" className={`${btn} hover:text-red-600 hover:bg-red-50 disabled:opacity-50`}>
        {carregando ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
      </button>
    </div>
  )
}
