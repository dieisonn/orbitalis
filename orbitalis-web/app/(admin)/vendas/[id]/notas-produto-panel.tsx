'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { STATUS_NOTA_PRODUTO, type NotaProduto } from '@/lib/nfe'
import { acaoNota, cartaCorrecao } from './emitir/actions'

const brl = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function NotasProdutoPanel({ vendaId, notas, pronta, pendencias }: { vendaId: string; notas: NotaProduto[]; pronta: boolean; pendencias: string[] }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  function rodar(id: string, acao: 'consultar' | 'reenviar' | 'cancelar') {
    let justificativa: string | undefined
    if (acao === 'cancelar') {
      justificativa = window.prompt('Justificativa do cancelamento (mínimo 15 caracteres):') ?? undefined
      if (!justificativa) return
    }
    setErro(null)
    iniciar(async () => {
      const r = await acaoNota(id, acao, vendaId, justificativa)
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  function corrigir(id: string) {
    const texto = window.prompt('Carta de correção (15 a 1000 caracteres). Não vale para valores, dados do destinatário ou datas:')
    if (!texto) return
    setErro(null)
    iniciar(async () => {
      const r = await cartaCorrecao(id, vendaId, texto)
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  return (
    <section className="bg-white border border-border rounded-lg overflow-hidden">
      <div className="px-5 py-3 border-b border-border flex flex-wrap items-center gap-2 justify-between">
        <h2 className="text-sm font-semibold text-gray-900">NF-e / NFC-e (produtos)</h2>
        <div className="flex gap-2">
          <Link href={`/vendas/${vendaId}/emitir?modelo=55`} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-action text-white hover:bg-action/90">Emitir NF-e</Link>
          <Link href={`/vendas/${vendaId}/emitir?modelo=65`} className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-border text-gray-700 hover:bg-gray-50">Emitir NFC-e</Link>
        </div>
      </div>
      {!pronta && <p className="px-5 py-2 text-xs bg-amber-50 text-amber-900">Configure antes em Financeiro → Notas → Configurações: {pendencias.join(', ')}.</p>}
      {erro && <p role="alert" className="px-5 py-2 text-sm text-red-600">{erro}</p>}
      {notas.length === 0 ? <p className="px-5 py-4 text-sm text-gray-500">Nenhuma nota de produto emitida para esta venda.</p> : (
        <ul className="divide-y divide-border">
          {notas.map((n) => {
            const s = STATUS_NOTA_PRODUTO[n.status]
            return (
              <li key={n.id} className="px-5 py-3 text-sm space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900">{n.modelo === '55' ? 'NF-e' : 'NFC-e'} {n.nNF}/{n.serie}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${s.cor}`}>{s.rotulo}</span>
                  {n.ambiente === 'restrita' && <span className="text-[11px] text-gray-500">homologação</span>}
                  <span className="ml-auto font-medium">{brl(n.valorTotal)}</span>
                </div>
                {n.motivo && n.status !== 'autorizada' && <p className="text-xs text-gray-500">{n.cStat}: {n.motivo}</p>}
                <p className="text-[11px] font-mono text-gray-400 break-all">{n.chave}</p>
                {!!n.cartasCorrecao?.length && <ul className="text-xs text-gray-600 list-disc pl-5">{n.cartasCorrecao.map((c) => <li key={c.seq}>Carta {c.seq}: {c.texto}</li>)}</ul>}
                <div className="flex flex-wrap gap-3 text-xs">
                  {(n.status === 'autorizada' || n.status === 'cancelada') && <a className="text-primary hover:underline" href={`/api/notas-produto/${n.id}/xml`}>Baixar XML</a>}
                  {(n.status === 'autorizada' || n.status === 'cancelada') && <a className="text-primary hover:underline" href={`/api/notas-produto/${n.id}/danfe`} target="_blank" rel="noopener">Ver DANFE (PDF)</a>}
                  {n.status === 'autorizada' && n.modelo === '55' && <button disabled={pendente} onClick={() => corrigir(n.id)} className="text-primary hover:underline">Carta de correção</button>}
                  {(n.status === 'pendente' || n.status === 'desconhecido') && <button disabled={pendente} onClick={() => rodar(n.id, 'consultar')} className="text-primary hover:underline">Consultar na SEFAZ</button>}
                  {n.status === 'rejeitada' && <button disabled={pendente} onClick={() => rodar(n.id, 'reenviar')} className="text-primary hover:underline">Reenviar</button>}
                  {n.status === 'autorizada' && <button disabled={pendente} onClick={() => rodar(n.id, 'cancelar')} className="text-red-600 hover:underline">Cancelar</button>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
