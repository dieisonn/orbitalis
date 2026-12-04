'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Copy, FileText, DollarSign } from 'lucide-react'
import { dispensarOs, marcarCobrancaEnviada, mensagemCobranca } from './actions'

export type Pendencias = {
  osSemOrcamento: { id: string; numero: number | null; cliente: string; ambiente: string; servico: string | null; concluidaEm: string | null; dias: number }[]
  orcamentosParados: { id: string; numero: number; titulo: string; cliente: string; dias: number }[]
  cobrancasPendentes: { id: string; numero: number; descricao: string; valor: number; cliente: string; vencimento: string; atrasada: boolean }[]
  total: number
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataBr = (d: string) => d.split('-').reverse().join('/')
const quando = (dias: number) => (dias === 0 ? 'hoje' : dias === 1 ? 'há 1 dia' : `há ${dias} dias`)
const btn = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-gray-700 hover:bg-surface disabled:opacity-60'
const btnPrim = 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-action text-white hover:bg-action/90 disabled:opacity-60'

function Secao({ titulo, vazio, n, children }: { titulo: string; vazio: string; n: number; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-border">
      <h2 className="px-4 py-3 border-b border-border text-sm font-bold text-gray-900 flex items-center gap-2">
        {titulo}{n > 0 && <span className="text-xs font-semibold bg-amber-100 text-amber-800 rounded-full px-2 py-0.5">{n}</span>}
      </h2>
      {n === 0 ? <p className="px-4 py-4 text-sm text-gray-600 flex items-center gap-2"><CheckCircle2 size={15} className="text-green-600" /> {vazio}</p> : <ul className="divide-y divide-border">{children}</ul>}
    </section>
  )
}

export function PendenciasClient({ dados }: { dados: Pendencias }) {
  const router = useRouter()
  const [pendente, start] = useTransition()
  const [aviso, setAviso] = useState<string | null>(null)
  const [dispensando, setDispensando] = useState<string | null>(null)
  const [motivo, setMotivo] = useState('')

  function cobrar(id: string) {
    setAviso(null)
    start(async () => {
      const m = await mensagemCobranca(id)
      if (!m.ok) return setAviso(m.erro)
      try { await navigator.clipboard.writeText(m.texto) } catch { return setAviso('Não consegui copiar automaticamente. Tente novamente.') }
      const r = await marcarCobrancaEnviada(id)
      if (!r.ok) return setAviso(r.erro)
      setAviso('Mensagem de cobrança copiada (com a chave PIX). Cole no WhatsApp ou e-mail do cliente.')
      router.refresh()
    })
  }

  function dispensar(id: string) {
    setAviso(null)
    start(async () => {
      const r = await dispensarOs(id, motivo)
      if (!r.ok) return setAviso(r.erro)
      setDispensando(null); setMotivo(''); router.refresh()
    })
  }

  return (
    <div className="space-y-5">
      {aviso && <p role="status" className="text-sm bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-lg">{aviso}</p>}

      <Secao titulo="Serviços concluídos sem orçamento" n={dados.osSemOrcamento.length} vazio="Todo serviço concluído já tem orçamento ou foi dispensado.">
        {dados.osSemOrcamento.map((o) => (
          <li key={o.id} className="px-4 py-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 truncate">{o.cliente}</p>
                <p className="text-xs text-gray-600 truncate">{o.servico ?? 'O.S.'} · {o.ambiente} · concluída {quando(o.dias)}</p>
              </div>
              <div className="flex gap-2">
                <a href={`/ordens-servico/${o.id}`} className={btn}>Ver O.S.</a>
                <button type="button" className={btn} onClick={() => { setDispensando(dispensando === o.id ? null : o.id); setMotivo('') }}>Não cobrar</button>
                <a href={`/orcamentos/novo?visita=${o.id}`} className={btnPrim}><DollarSign size={12} /> Gerar orçamento</a>
              </div>
            </div>
            {dispensando === o.id && (
              <div className="mt-2 flex gap-2 items-center">
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Motivo (garantia, contrato, cortesia…)" className="flex-1 px-3 py-1.5 border border-border rounded-lg text-sm" />
                <button type="button" disabled={pendente || motivo.trim().length < 3} onClick={() => dispensar(o.id)} className={btnPrim}>Confirmar</button>
              </div>
            )}
          </li>
        ))}
      </Secao>

      <Secao titulo="Orçamentos criados e não enviados" n={dados.orcamentosParados.length} vazio="Nenhum orçamento parado em rascunho.">
        {dados.orcamentosParados.map((o) => (
          <li key={o.id} className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate">{o.cliente}</p>
              <p className="text-xs text-gray-600 truncate">Orçamento nº {o.numero} · {o.titulo} · criado {quando(o.dias)}</p>
            </div>
            <a href={`/orcamentos/${o.id}`} className={btnPrim}><FileText size={12} /> Abrir e enviar</a>
          </li>
        ))}
      </Secao>

      <Secao titulo="Cobranças não enviadas" n={dados.cobrancasPendentes.length} vazio="Toda conta a receber próxima do vencimento já teve a cobrança enviada.">
        {dados.cobrancasPendentes.map((l) => (
          <li key={l.id} className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <p className="font-semibold text-gray-900 truncate">{l.cliente} · {brl(l.valor)}</p>
              <p className={`text-xs truncate ${l.atrasada ? 'text-destructive font-medium' : 'text-gray-600'}`}>{l.descricao} · {l.atrasada ? 'venceu em' : 'vence em'} {dataBr(l.vencimento)}</p>
            </div>
            <button type="button" disabled={pendente} onClick={() => cobrar(l.id)} className={btnPrim}><Copy size={12} /> Copiar cobrança com PIX</button>
          </li>
        ))}
      </Secao>
    </div>
  )
}
