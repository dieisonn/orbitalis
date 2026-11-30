'use client'
import { useState, useTransition } from 'react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { brl, hojeIso } from '@/lib/financeiro'
import { docBr, soDigitos, type NotaFiscal } from '@/lib/nfse'
import { emitirNota, reenviarNota } from './actions'

export type PrefillNota = {
  clienteId: string; clienteNome: string; clienteDocumento: string | null; orcamentoId?: string
  descricao: string; valor: number; codTribNac: string; nbs: string; aviso?: string | null
}

/** Confere o que vai na nota e envia ao governo. A nota é do cliente (tomador) informado e fica ligada ao orçamento, se houver. */
export function EmitirNotaModal({ prefill, clientes, onFechar, onEmitida }: {
  prefill: PrefillNota; clientes?: { id: string; nome: string; documento: string | null }[]; onFechar: () => void; onEmitida?: (n: NotaFiscal) => void
}) {
  const [clienteId, setClienteId] = useState(prefill.clienteId)
  const [descricao, setDescricao] = useState(prefill.descricao)
  const [valor, setValor] = useState(prefill.valor ? String(prefill.valor).replace('.', ',') : '')
  const [codigo, setCodigo] = useState(prefill.codTribNac)
  const [nbs, setNbs] = useState(prefill.nbs)
  const [competencia, setCompetencia] = useState(hojeIso())
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [notaPendente, setNotaPendente] = useState<NotaFiscal | null>(null)

  const cli = clientes?.find((c) => c.id === clienteId)
  const doc = clientes ? cli?.documento : prefill.clienteDocumento
  const nome = clientes ? cli?.nome : prefill.clienteNome
  const valorNum = Number(valor.replace(/\./g, '').replace(',', '.'))
  const valido = !!clienteId && descricao.trim().length >= 5 && valorNum > 0 && /^\d{6}$/.test(codigo) && (nbs === '' || /^\d{9}$/.test(nbs))

  function enviar() {
    setErro(null)
    iniciar(async () => {
      const r = notaPendente
        ? await reenviarNota(notaPendente.id)
        : await emitirNota({ clienteId, orcamentoId: prefill.orcamentoId, descricao: descricao.trim(), valor: valorNum, codTribNac: codigo, nbs: nbs || undefined, competencia })
      if (r.ok) { onEmitida?.(r.nota); onFechar(); return }
      setErro(r.erro)
      if (r.nota) setNotaPendente(r.nota)
    })
  }

  return (
    <Modal titulo="Emitir NFS-e" onFechar={onFechar} largura="max-w-xl">
      <div className="space-y-4">
        {prefill.aviso && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{prefill.aviso}</p>}
        {clientes ? (
          <Campo rotulo="Cliente (tomador) *">
            <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} className={inputCls}>
              <option value="">Escolha…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </Campo>
        ) : (
          <p className="text-sm"><span className="text-gray-500">Tomador:</span> <strong>{nome}</strong></p>
        )}
        {clienteId && !doc && <p role="alert" className="text-xs text-red-600">Este cliente não tem CPF/CNPJ cadastrado. Preencha no cadastro do cliente antes de emitir.</p>}
        {clienteId && doc && <p className="text-xs text-gray-500">CPF/CNPJ do tomador: {docBr(doc)}</p>}
        <Campo rotulo="Descrição do serviço *" dica="Sai na nota. Descreva o que foi feito.">
          <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} maxLength={2000} className={`${inputCls} resize-none`} disabled={!!notaPendente} />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Valor (R$) *"><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={inputCls} placeholder="0,00" disabled={!!notaPendente} /></Campo>
          <Campo rotulo="Data da prestação *"><input type="date" max={hojeIso()} value={competencia} onChange={(e) => setCompetencia(e.target.value)} className={inputCls} disabled={!!notaPendente} /></Campo>
          <Campo rotulo="Código de tributação nacional *" dica="6 dígitos (ex.: 140101). Pergunte ao seu contador ou cadastre no serviço do catálogo.">
            <input inputMode="numeric" value={codigo} onChange={(e) => setCodigo(soDigitos(e.target.value).slice(0, 6))} className={inputCls} maxLength={6} disabled={!!notaPendente} />
          </Campo>
          <Campo rotulo="NBS (se o contador pedir)" dica="9 dígitos">
            <input inputMode="numeric" value={nbs} onChange={(e) => setNbs(soDigitos(e.target.value).slice(0, 9))} className={inputCls} maxLength={9} disabled={!!notaPendente} />
          </Campo>
        </div>
        {valorNum > 0 && <p className="text-sm text-gray-600">Valor da nota: <strong>{brl(valorNum)}</strong></p>}
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {notaPendente && <p className="text-xs text-gray-600">A nota já foi criada ({notaPendente.status === 'desconhecido' ? 'aguardando confirmação do governo' : 'rejeitada'}). “Tentar de novo” confere o governo antes de reenviar, sem duplicar.</p>}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Fechar</button>
          <button type="button" onClick={enviar} disabled={pendente || !valido || (clienteId !== '' && !doc)} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90 disabled:opacity-50">
            {pendente ? 'Enviando ao governo…' : notaPendente ? 'Tentar de novo' : 'Emitir NFS-e'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
