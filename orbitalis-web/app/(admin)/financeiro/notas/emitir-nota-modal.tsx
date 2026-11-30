'use client'
import { useState, useTransition } from 'react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { CodigoSugestao } from '@/components/ui/codigo-sugestao'
import { brl, hojeIso } from '@/lib/financeiro'
import { cpfCnpjValido, docBr, soDigitos, type NotaFiscal } from '@/lib/nfse'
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
  // Tomador desta nota: começa com os dados do cliente, mas pode ser outro CPF/CNPJ (o mesmo cliente pode ter vários)
  const [tomDoc, setTomDoc] = useState(soDigitos(prefill.clienteDocumento ?? ''))
  const [tomNome, setTomNome] = useState(prefill.clienteNome)
  const [salvarNoCliente, setSalvarNoCliente] = useState(true)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [notaPendente, setNotaPendente] = useState<NotaFiscal | null>(null)

  const cli = clientes?.find((c) => c.id === clienteId)
  const docCliente = soDigitos((clientes ? cli?.documento : prefill.clienteDocumento) ?? '')
  const nome = clientes ? cli?.nome : prefill.clienteNome
  function escolherCliente(id: string) {
    setClienteId(id)
    const c = clientes?.find((x) => x.id === id)
    setTomDoc(soDigitos(c?.documento ?? '')); setTomNome(c?.nome ?? ''); setSalvarNoCliente(true)
  }
  const docValido = cpfCnpjValido(tomDoc)
  const outroDoc = docValido && !!docCliente && tomDoc !== docCliente
  const valorNum = Number(valor.replace(/\./g, '').replace(',', '.'))
  const valido = !!clienteId && docValido && tomNome.trim().length >= 2 && descricao.trim().length >= 5 && valorNum > 0 && /^\d{6}$/.test(codigo) && (nbs === '' || /^\d{9}$/.test(nbs))

  function enviar() {
    setErro(null)
    iniciar(async () => {
      const r = notaPendente
        ? await reenviarNota(notaPendente.id)
        : await emitirNota({ clienteId, orcamentoId: prefill.orcamentoId, tomadorDocumento: tomDoc, tomadorNome: tomNome.trim(), salvarDocumentoNoCliente: !docCliente && salvarNoCliente, descricao: descricao.trim(), valor: valorNum, codTribNac: codigo, nbs: nbs || undefined, competencia })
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
            <select value={clienteId} onChange={(e) => escolherCliente(e.target.value)} className={inputCls}>
              <option value="">Escolha…</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </Campo>
        ) : (
          <p className="text-sm"><span className="text-gray-500">Tomador:</span> <strong>{nome}</strong></p>
        )}
        {clienteId && (
          <div className="rounded-lg border border-border p-3 space-y-3">
            <p className="text-xs font-medium text-gray-700">Quem recebe a nota (tomador)</p>
            <div className="grid grid-cols-2 gap-3">
              <Campo rotulo="CPF ou CNPJ *">
                <input inputMode="numeric" value={docBr(tomDoc)} onChange={(e) => setTomDoc(soDigitos(e.target.value).slice(0, 14))} className={inputCls} disabled={!!notaPendente} placeholder="só números" />
              </Campo>
              <Campo rotulo="Nome / razão social *"><input value={tomNome} onChange={(e) => setTomNome(e.target.value)} maxLength={300} className={inputCls} disabled={!!notaPendente} /></Campo>
            </div>
            {tomDoc.length > 0 && !docValido && <p role="alert" className="text-xs text-red-600">CPF/CNPJ inválido, confira os números.</p>}
            {!docCliente && docValido && (
              <label className="flex items-center gap-2 text-xs text-gray-700">
                <input type="checkbox" checked={salvarNoCliente} onChange={(e) => setSalvarNoCliente(e.target.checked)} /> Salvar este CPF/CNPJ no cadastro do cliente
              </label>
            )}
            {!docCliente && !tomDoc && <p className="text-xs text-gray-500">Este cliente ainda não tem CPF/CNPJ. Digite aqui: a nota já sai e, se marcar abaixo, o cadastro é atualizado.</p>}
            {outroDoc && <p className="text-xs text-gray-500">Este CPF/CNPJ vale só para esta nota; o cadastro do cliente não muda.</p>}
          </div>
        )}
        <Campo rotulo="Descrição do serviço *" dica="Sai na nota. Descreva o que foi feito.">
          <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={3} maxLength={2000} className={`${inputCls} resize-none`} disabled={!!notaPendente} />
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Valor (R$) *"><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={inputCls} placeholder="0,00" disabled={!!notaPendente} /></Campo>
          <Campo rotulo="Data da prestação *"><input type="date" max={hojeIso()} value={competencia} onChange={(e) => setCompetencia(e.target.value)} className={inputCls} disabled={!!notaPendente} /></Campo>
          <Campo rotulo="Código de tributação nacional *" dica="Digite o número ou uma palavra (ex.: manutenção) e escolha na lista.">
            <CodigoSugestao lista="servico" value={codigo} onChange={setCodigo} disabled={!!notaPendente} />
          </Campo>
          <Campo rotulo="NBS (se o contador pedir)" dica="Opcional. Digite o número ou uma palavra e escolha na lista.">
            <CodigoSugestao lista="nbs" value={nbs} onChange={setNbs} disabled={!!notaPendente} />
          </Campo>
        </div>
        {valorNum > 0 && <p className="text-sm text-gray-600">Valor da nota: <strong>{brl(valorNum)}</strong></p>}
        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {notaPendente && <p className="text-xs text-gray-600">A nota já foi criada ({notaPendente.status === 'desconhecido' ? 'aguardando confirmação do governo' : 'rejeitada'}). “Tentar de novo” confere o governo antes de reenviar, sem duplicar.</p>}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Fechar</button>
          <button type="button" onClick={enviar} disabled={pendente || !valido} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90 disabled:opacity-50">
            {pendente ? 'Enviando ao governo…' : notaPendente ? 'Tentar de novo' : 'Emitir NFS-e'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
