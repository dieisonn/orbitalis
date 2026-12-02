'use client'
import { useState, useTransition } from 'react'
import { Upload } from 'lucide-react'
import { inputCls } from '@/components/ui/modal'
import { brl, dataBr, type Conta } from '@/lib/financeiro'
import { analisarExtrato, confirmarConciliacao, type Analise } from './actions'

const LIMITE = 900_000

export function ConciliacaoClient({ contas }: { contas: Conta[] }) {
  const [contaId, setContaId] = useState(contas[0]?.id ?? '')
  const [analise, setAnalise] = useState<Analise | null>(null)
  const [escolha, setEscolha] = useState<Record<string, string>>({}) // fitid+data+valor → lancamentoId ('' = ignorar)
  const [erro, setErro] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)
  const [pend, iniciar] = useTransition()
  const chave = (l: { fitid: string; data: string; valor: number }) => `${l.fitid}|${l.data}|${l.valor}`

  async function arquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ''
    setErro(null); setOkMsg(null); setAnalise(null)
    if (!f) return
    if (!contaId) { setErro('Escolha a conta do extrato'); return }
    if (f.size > LIMITE) { setErro('Arquivo muito grande. Exporte um período menor no banco.'); return }
    const texto = await f.text()
    iniciar(async () => {
      const r = await analisarExtrato(contaId, texto)
      if (!r.ok) { setErro(r.erro); return }
      setAnalise(r.analise)
      setEscolha(Object.fromEntries(r.analise.linhas.map((l) => [chave(l), l.sugeridoId ?? ''])))
    })
  }
  function confirmar() {
    if (!analise) return
    const itens = analise.linhas.filter((l) => escolha[chave(l)]).map((l) => ({ lancamentoId: escolha[chave(l)], data: l.data, valor: Math.abs(l.valor), fitid: l.fitid }))
    if (!itens.length) { setErro('Nenhuma linha marcada para baixar'); return }
    setErro(null)
    iniciar(async () => {
      const r = await confirmarConciliacao(analise.conta.id, itens)
      if (!r.ok) { setErro(r.erro); return }
      setOkMsg(`${r.baixados} conta(s) baixada(s)${r.falhas ? ` · ${r.falhas} não puderam ser baixadas` : ''}.`)
      setAnalise(null)
    })
  }
  const marcadas = analise ? analise.linhas.filter((l) => escolha[chave(l)]).length : 0

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-500 max-w-2xl">Envie o extrato do banco (<strong>.ofx</strong>) ou o arquivo de retorno de cobrança (<strong>CNAB 240 ou 400</strong>: Bradesco, Itaú, Santander e Banco do Brasil). O Orbitalis sugere qual conta a pagar ou a receber corresponde a cada linha (mesmo valor e vencimento próximo). Nada é baixado até você confirmar.</p>
      <div className="bg-white border border-border rounded-xl p-5 flex flex-wrap items-end gap-4">
        <label className="text-xs font-medium text-gray-600">Conta do extrato
          <select value={contaId} onChange={(e) => setContaId(e.target.value)} className={`${inputCls} mt-1 min-w-56`}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90 cursor-pointer"><Upload size={15} /> {pend && !analise ? 'Lendo…' : 'Enviar extrato ou retorno'}
          <input type="file" accept=".ofx,.OFX,.ret,.RET,.rem,.txt,text/plain" onChange={arquivo} className="sr-only" disabled={pend} /></label>
      </div>
      {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
      {okMsg && <p role="status" className="text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2">{okMsg}</p>}
      {analise && (
        <div className="bg-white border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-700"><strong>{analise.total}</strong> linha(s) no extrato · <strong>{analise.comSugestao}</strong> com conta correspondente{analise.banco ? ` · ${analise.banco}` : ''}</p>
            <button type="button" disabled={pend || !marcadas} onClick={confirmar} className="px-4 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Baixando…' : `Baixar ${marcadas} conta(s)`}</button>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-surface text-xs font-semibold text-gray-500 uppercase tracking-wide"><th className="text-left px-4 py-3">Data</th><th className="text-left px-4 py-3">Extrato</th><th className="text-right px-4 py-3">Valor</th><th className="text-left px-4 py-3">Conta correspondente</th></tr></thead>
            <tbody className="divide-y divide-border">
              {analise.linhas.map((l) => (
                <tr key={chave(l)}>
                  <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{dataBr(l.data)}</td>
                  <td className="px-4 py-3 text-gray-900 max-w-xs truncate">{l.descricao || '—'}</td>
                  <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${l.valor > 0 ? 'text-emerald-700' : 'text-red-700'}`}>{brl(l.valor)}</td>
                  <td className="px-4 py-3">
                    {l.candidatos.length === 0 ? <span className="text-xs text-gray-400">Sem correspondência em aberto</span> : (
                      <select aria-label="Conta correspondente" value={escolha[chave(l)] ?? ''} onChange={(e) => setEscolha((x) => ({ ...x, [chave(l)]: e.target.value }))} className={inputCls}>
                        <option value="">Não baixar</option>
                        {l.candidatos.map((c) => <option key={c.id} value={c.id}>{c.descricao}{c.parte ? ` · ${c.parte}` : ''} · venc. {dataBr(c.vencimento)}</option>)}
                      </select>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}
    </div>
  )
}
