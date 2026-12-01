'use client'
import { useState, useTransition } from 'react'
import { Plus } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { brl, dataBr, hojeIso } from '@/lib/financeiro'
import { cancelarLocacao, criarLocacao, devolverLocacao } from './actions'

export type Locacao = {
  id: string; numero: number; descricao: string; status: 'ativa' | 'devolvida' | 'cancelada'; dataInicio: string; dataPrevistaFim: string | null; dataDevolucao: string | null
  valor: number; atrasada: boolean; observacoes: string | null; cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
}
const COR = { ativa: 'bg-blue-50 text-blue-700', devolvida: 'bg-green-50 text-green-700', cancelada: 'bg-red-50 text-red-700' }
const ROT = { ativa: 'Ativa', devolvida: 'Devolvida', cancelada: 'Cancelada' }

export function LocacoesClient({ itens, clientes }: { itens: Locacao[]; clientes: { id: string; nome: string }[] }) {
  const [aberto, setAberto] = useState(false)
  const [f, setF] = useState({ clienteId: '', descricao: '', dataInicio: hojeIso(), dataPrevistaFim: '', valor: '', observacoes: '', gerarReceber: true, vencimentoReceber: hojeIso() })
  const [erro, setErro] = useState<string | null>(null)
  const [pend, iniciar] = useTransition()
  const acao = (fn: () => Promise<{ ok: boolean; erro?: string }>) => iniciar(async () => { const r = await fn(); if (!r.ok) alert(r.erro) })
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const valor = parseFloat(f.valor.replace(',', '.')); if (!(valor >= 0)) { setErro('Informe o valor'); return }
    iniciar(async () => {
      const r = await criarLocacao({ clienteId: f.clienteId, descricao: f.descricao, dataInicio: f.dataInicio, dataPrevistaFim: f.dataPrevistaFim || null, valor, observacoes: f.observacoes || undefined, gerarReceber: f.gerarReceber && valor > 0, vencimentoReceber: f.vencimentoReceber })
      if (!r.ok) { setErro(r.erro); return } setAberto(false)
    })
  }
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button type="button" onClick={() => { setErro(null); setAberto(true) }} className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90"><Plus size={15} /> Nova locação</button></div>
      <div className="bg-white border border-border rounded-xl overflow-x-auto">
        {itens.length === 0 ? <p className="px-5 py-12 text-center text-sm text-gray-500">Nenhuma locação nesta lista.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-surface text-xs font-semibold text-gray-500 uppercase tracking-wide"><th className="text-left px-4 py-3">Nº</th><th className="text-left px-4 py-3">Bem / Cliente</th><th className="text-left px-4 py-3 hidden md:table-cell">Período</th><th className="text-right px-4 py-3">Valor</th><th className="text-left px-4 py-3">Situação</th><th className="px-4 py-3"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody className="divide-y divide-border">
              {itens.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">#{String(l.numero).padStart(4, '0')}</td>
                  <td className="px-4 py-3"><p className="font-medium text-gray-900">{l.descricao}</p><p className="text-xs text-gray-500">{l.cliente.nomeFantasia ?? l.cliente.razaoSocial}</p></td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{dataBr(l.dataInicio)} → {l.dataDevolucao ? <>{dataBr(l.dataDevolucao)} <span className="text-xs text-gray-400">(devolvida)</span></> : l.dataPrevistaFim ? <span className={l.atrasada ? 'text-red-700 font-medium' : ''}>{dataBr(l.dataPrevistaFim)}{l.atrasada ? ' · atrasada' : ''}</span> : 'sem data'}</td>
                  <td className="px-4 py-3 text-right font-semibold text-gray-900">{brl(l.valor)}</td>
                  <td className="px-4 py-3"><span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${COR[l.status]}`}>{ROT[l.status]}</span></td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {l.status === 'ativa' && <>
                      <button type="button" disabled={pend} onClick={() => confirm('Registrar a devolução hoje?') && acao(() => devolverLocacao(l.id))} className="px-2 text-xs font-medium text-primary hover:underline">Devolver</button>
                      <button type="button" disabled={pend} onClick={() => confirm('Cancelar a locação? As contas a receber em aberto também serão canceladas.') && acao(() => cancelarLocacao(l.id))} className="px-2 text-xs text-gray-500 hover:text-red-700">Cancelar</button>
                    </>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {aberto && (
        <Modal titulo="Nova locação" onFechar={() => setAberto(false)}>
          <form onSubmit={salvar} className="space-y-4">
            <Campo rotulo="Cliente *"><select required value={f.clienteId} onChange={(e) => setF({ ...f, clienteId: e.target.value })} className={inputCls}><option value="">Escolha…</option>{clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
            <Campo rotulo="Bem alugado *"><input required minLength={2} maxLength={255} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="Ex.: Ar-condicionado portátil 12.000 BTU" className={inputCls} /></Campo>
            <div className="grid grid-cols-3 gap-4">
              <Campo rotulo="Início *"><input required type="date" value={f.dataInicio} onChange={(e) => setF({ ...f, dataInicio: e.target.value })} className={inputCls} /></Campo>
              <Campo rotulo="Devolução prevista"><input type="date" value={f.dataPrevistaFim} onChange={(e) => setF({ ...f, dataPrevistaFim: e.target.value })} className={inputCls} /></Campo>
              <Campo rotulo="Valor total *"><input required inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} className={inputCls} /></Campo>
            </div>
            <div className="rounded-lg border border-border p-3 space-y-3">
              <label className="flex items-center gap-2 text-sm text-gray-800"><input type="checkbox" checked={f.gerarReceber} onChange={(e) => setF({ ...f, gerarReceber: e.target.checked })} /> Lançar a cobrança em contas a receber</label>
              {f.gerarReceber && <Campo rotulo="Vencimento"><input type="date" value={f.vencimentoReceber} onChange={(e) => setF({ ...f, vencimentoReceber: e.target.value })} className={inputCls} /></Campo>}
            </div>
            <Campo rotulo="Observações"><textarea rows={2} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} className={`${inputCls} resize-none`} /></Campo>
            {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setAberto(false)} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
              <button disabled={pend} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Salvando…' : 'Registrar locação'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
