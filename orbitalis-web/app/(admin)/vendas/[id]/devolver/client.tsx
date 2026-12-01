'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Campo, inputCls } from '@/components/ui/modal'
import { brl, hojeIso } from '@/lib/financeiro'
import type { ItemDevolvivel } from '@/lib/compras'
import { registrarDevolucao } from './actions'

const num = (s: string) => parseFloat(s.replace(',', '.')) || 0

export function DevolverClient({ vendaId, itens }: { vendaId: string; itens: ItemDevolvivel[] }) {
  const router = useRouter()
  const [qtd, setQtd] = useState<Record<string, string>>({})
  const [volta, setVolta] = useState<Record<string, boolean>>(() => Object.fromEntries(itens.map((i) => [i.id, i.controlaEstoque])))
  const [motivo, setMotivo] = useState('')
  const [reembolso, setReembolso] = useState(false)
  const [venc, setVenc] = useState(hojeIso())
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const total = itens.reduce((s, i) => s + Math.min(num(qtd[i.id] ?? ''), i.disponivel) * i.valorUnitario, 0)

  function enviar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const sel = itens.filter((i) => num(qtd[i.id] ?? '') > 0).map((i) => ({ orcamentoItemId: i.id, quantidade: num(qtd[i.id]), voltaEstoque: !!volta[i.id] && i.controlaEstoque }))
    if (!sel.length) { setErro('Informe a quantidade devolvida de ao menos um item'); return }
    iniciar(async () => {
      const r = await registrarDevolucao({ vendaId, itens: sel, motivo: motivo || undefined, acaoFinanceira: reembolso ? 'reembolso' : 'nenhuma', vencimentoReembolso: reembolso ? venc : undefined })
      if (!r.ok) { setErro(r.erro); return }
      router.push(`/vendas/${vendaId}`); router.refresh()
    })
  }
  const disponiveis = itens.filter((i) => i.disponivel > 0)
  if (!disponiveis.length) return <p className="bg-white border border-border rounded-xl p-6 text-sm text-gray-500">Todos os itens desta venda já foram devolvidos.</p>
  return (
    <form onSubmit={enviar} className="bg-white border border-border rounded-xl p-5 space-y-4">
      <div className="space-y-3">
        {disponiveis.map((i) => (
          <div key={i.id} className="grid grid-cols-12 gap-3 items-center text-sm">
            <div className="col-span-12 sm:col-span-6"><p className="text-gray-900">{i.descricao}</p><p className="text-[11px] text-gray-500">vendido {i.quantidade} {i.unidade}{i.devolvido > 0 ? ` · já devolvido ${i.devolvido}` : ''} · pode devolver {i.disponivel} · {brl(i.valorUnitario)}/un</p></div>
            <input inputMode="decimal" placeholder="Qtd" aria-label={`Quantidade devolvida de ${i.descricao}`} value={qtd[i.id] ?? ''} onChange={(e) => setQtd((q) => ({ ...q, [i.id]: e.target.value }))} className={`${inputCls} col-span-5 sm:col-span-2`} />
            {i.controlaEstoque ? <label className="col-span-7 sm:col-span-4 flex items-center gap-2 text-xs text-gray-700"><input type="checkbox" checked={!!volta[i.id]} onChange={(e) => setVolta((v) => ({ ...v, [i.id]: e.target.checked }))} /> Volta ao estoque</label> : <span className="col-span-7 sm:col-span-4 text-[11px] text-gray-400">Sem controle de estoque</span>}
          </div>
        ))}
      </div>
      <Campo rotulo="Motivo"><input value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} className={inputCls} /></Campo>
      <div className="rounded-lg border border-border p-3 space-y-3">
        <label className="flex items-center gap-2 text-sm text-gray-800"><input type="checkbox" checked={reembolso} onChange={(e) => setReembolso(e.target.checked)} /> Reembolsar o cliente ({brl(total)}) — lança uma conta a pagar</label>
        {reembolso && <Campo rotulo="Vencimento do reembolso"><input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className={inputCls} /></Campo>}
      </div>
      {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
      <div className="flex justify-end"><button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Registrando…' : 'Registrar devolução'}</button></div>
    </form>
  )
}
