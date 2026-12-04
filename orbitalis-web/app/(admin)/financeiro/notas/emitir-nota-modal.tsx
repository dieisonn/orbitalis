'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { CodigoSugestao } from '@/components/ui/codigo-sugestao'
import { brl, hojeIso } from '@/lib/financeiro'
import { cpfCnpjValido, docBr, soDigitos, type NotaFiscal } from '@/lib/nfse'
import { emitirNota, enderecoCadastro, regimeFiscal, reenviarNota } from './actions'
import { analisarEndereco, semAcento } from '@/lib/endereco-parse'
import { previaTributos, type Regime } from '@/lib/tributos'

export type PrefillNota = {
  clienteId: string; clienteNome: string; clienteDocumento: string | null; orcamentoId?: string
  descricao: string; valor: number; codTribNac: string; nbs: string; aviso?: string | null
  clienteEmail?: string | null; clienteTelefone?: string | null
}

/** Confere o que vai na nota e envia ao governo. A nota é do cliente (tomador) informado e fica ligada ao orçamento, se houver. */
export function EmitirNotaModal({ prefill, clientes, onFechar, onEmitida }: {
  prefill: PrefillNota; clientes?: { id: string; nome: string; documento: string | null; email?: string | null; telefone?: string | null }[]; onFechar: () => void; onEmitida?: (n: NotaFiscal) => void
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
  const [tomIm, setTomIm] = useState('')
  const [tomEmail, setTomEmail] = useState(prefill.clienteEmail ?? '')
  const [tomTel, setTomTel] = useState(soDigitos(prefill.clienteTelefone ?? ''))
  const [end, setEnd] = useState<Endereco>(ENDERECO_VAZIO)
  const [desconto, setDesconto] = useState('')
  const [regime, setRegime] = useState<Regime | null>(null)
  const [issRetido, setIssRetido] = useState(false)
  const [issAliq, setIssAliq] = useState('')
  const [retPisCofins, setRetPisCofins] = useState(false)
  const [retIrrf, setRetIrrf] = useState(false)
  const [retCsll, setRetCsll] = useState(false)
  const [retInss, setRetInss] = useState(false)
  useEffect(() => { regimeFiscal().then(setRegime) }, [])
  // Endereço do tomador: vem do cadastro do cliente (logradouro, número e bairro separados do texto; CEP e município pelo ViaCEP)
  const [endMsg, setEndMsg] = useState<string | null>(null)
  const endEditado = useRef(false)
  useEffect(() => {
    if (!clienteId) return
    let vivo = true
    endEditado.current = false
    setEnd(ENDERECO_VAZIO); setEndMsg(null)
    ;(async () => {
      const c = await enderecoCadastro(clienteId)
      if (!vivo || !c.ok || !c.endereco.trim()) return
      const a = analisarEndereco(c.endereco, { cidade: c.cidade, uf: c.uf, cep: c.cep })
      let e: Endereco = { ...ENDERECO_VAZIO, logradouro: a.logradouro, numero: a.numero, bairro: a.bairro, cidade: a.cidade, uf: a.uf }
      try {
        if (a.cep.length === 8) {
          const r = await fetch(`/api/cep/${a.cep}`)
          if (r.ok) { const d = await r.json(); e = { ...e, cep: a.cep, logradouro: e.logradouro || d.logradouro, bairro: e.bairro || d.bairro, cidade: d.cidade, uf: d.uf, ibge: d.ibge } }
          else e = { ...e, cep: a.cep }
        } else if (a.uf && a.cidade && a.logradouro) {
          const r = await fetch(`/api/cep/buscar?uf=${a.uf}&cidade=${encodeURIComponent(a.cidade)}&logradouro=${encodeURIComponent(a.logradouro)}`)
          const lista: { cep: string; bairro: string; cidade: string; uf: string; ibge: string }[] = r.ok ? await r.json() : []
          if (lista.length) {
            const doBairro = a.bairro ? lista.filter((x) => semAcento(x.bairro) === semAcento(a.bairro)) : []
            const ceps = new Set((doBairro.length ? doBairro : lista).map((x) => x.cep))
            e = { ...e, cidade: lista[0].cidade, uf: lista[0].uf, ibge: lista[0].ibge, cep: ceps.size === 1 ? [...ceps][0] : '' }
          }
        }
      } catch { /* sem consulta de CEP: o usuário completa */ }
      if (!vivo || endEditado.current) return
      setEnd(e)
      setEndMsg(e.cep.length === 8 && e.ibge ? 'Endereço preenchido a partir do cadastro do cliente. Confira antes de emitir.' : 'Endereço preenchido do cadastro, mas não consegui confirmar o CEP: digite o CEP para completar.')
    })()
    return () => { vivo = false }
  }, [clienteId])
  const [outroLocal, setOutroLocal] = useState(false)
  const [local, setLocal] = useState<Endereco>(ENDERECO_VAZIO)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [notaPendente, setNotaPendente] = useState<NotaFiscal | null>(null)

  const cli = clientes?.find((c) => c.id === clienteId)
  const docCliente = soDigitos((clientes ? cli?.documento : prefill.clienteDocumento) ?? '')
  const nome = clientes ? cli?.nome : prefill.clienteNome
  function escolherCliente(id: string) {
    setClienteId(id)
    const c = clientes?.find((x) => x.id === id)
    setTomDoc(soDigitos(c?.documento ?? '')); setTomNome(c?.nome ?? ''); setSalvarNoCliente(true); setTomEmail(c?.email ?? ''); setTomTel(soDigitos(c?.telefone ?? ''))
  }
  const docValido = cpfCnpjValido(tomDoc)
  const outroDoc = docValido && !!docCliente && tomDoc !== docCliente
  const valorNum = Number(valor.replace(/\./g, '').replace(',', '.'))
  const descNum = Number(desconto.replace(/\./g, '').replace(',', '.')) || 0
  const issAliqNum = issAliq.trim() === '' ? null : Number(issAliq.replace(',', '.'))
  const previa = regime
    ? previaTributos(valorNum || 0, descNum, regime, { issRetido, retPisCofins, retIrrf, retCsll, retInss, issAliquota: issAliqNum })
    : null
  const liquido = Math.max(valorNum - descNum, 0)
  const aReceber = previa ? previa.liquido : liquido
  const algumEnd = !!(end.cep || end.logradouro || end.numero || end.bairro)
  const endOk = !algumEnd || (end.cep.length === 8 && !!end.logradouro.trim() && !!end.numero.trim() && !!end.bairro.trim() && end.ibge.length === 7)
  const localOk = !outroLocal || local.ibge.length === 7
  const valido = endOk && localOk && descNum >= 0 && descNum < (valorNum || 0) && !!clienteId && docValido && tomNome.trim().length >= 2 && descricao.trim().length >= 5 && valorNum > 0 && (issAliqNum === null || (issAliqNum >= 0 && issAliqNum <= 5)) && /^\d{6}$/.test(codigo) && (nbs === '' || /^\d{9}$/.test(nbs))

  function enviar() {
    setErro(null)
    iniciar(async () => {
      const r = notaPendente
        ? await reenviarNota(notaPendente.id)
        : await emitirNota({ clienteId, orcamentoId: prefill.orcamentoId, tomadorDocumento: tomDoc, tomadorNome: tomNome.trim(), tomadorIm: tomIm.trim() || undefined, tomadorEmail: tomEmail.trim() || undefined, tomadorTelefone: tomTel || undefined,
          ...(algumEnd ? { tomadorCep: end.cep, tomadorLogradouro: end.logradouro.trim(), tomadorNumero: end.numero.trim(), tomadorComplemento: end.complemento.trim() || undefined, tomadorBairro: end.bairro.trim(), tomadorCidade: end.cidade || undefined, tomadorUf: end.uf || undefined, tomadorCodMunicipio: end.ibge } : {}),
          localPrestacaoIbge: outroLocal ? local.ibge : undefined, desconto: descNum || undefined,
          issRetido: issRetido || undefined, issAliquota: regime?.normal ? issAliqNum : undefined,
          ...(regime?.normal ? { retPisCofins: retPisCofins || undefined, retIrrf: retIrrf || undefined, retCsll: retCsll || undefined, retInss: retInss || undefined } : {}),
          salvarDocumentoNoCliente: !docCliente && salvarNoCliente, descricao: descricao.trim(), valor: valorNum, codTribNac: codigo, nbs: nbs || undefined, competencia })
      if (r.ok) { onEmitida?.(r.nota); onFechar(); return }
      setErro(r.erro)
      if (r.nota) setNotaPendente(r.nota)
    })
  }

  const bloqueado = !!notaPendente
  return (
    <Modal titulo="Emitir NFS-e" onFechar={onFechar} largura="max-w-5xl">
      <div className="space-y-4">
        {prefill.aviso && <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{prefill.aviso}</p>}

        <Secao titulo="Dados gerais" sub="Data da prestação e local de incidência do ISS">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Campo rotulo="Nº da DPS" dica="Automático: segue a sequência da série."><input value="Automático" disabled className={`${inputCls} bg-gray-50`} /></Campo>
            <Campo rotulo="Data da prestação *"><input type="date" max={hojeIso()} value={competencia} onChange={(e) => setCompetencia(e.target.value)} className={inputCls} disabled={bloqueado} /></Campo>
            <Campo rotulo="Data e hora de emissão" dica="Registradas no momento do envio."><input value="Agora" disabled className={`${inputCls} bg-gray-50`} /></Campo>
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-gray-700">
            <input type="checkbox" checked={outroLocal} onChange={(e) => setOutroLocal(e.target.checked)} disabled={bloqueado} /> Informar local da prestação (padrão: município da empresa)
          </label>
          {outroLocal && <div className="mt-2 max-w-md"><EnderecoCep valor={local} onChange={setLocal} somenteCidade desabilitado={bloqueado} /></div>}
        </Secao>

        <Secao titulo="Para quem será emitida" sub="Tomador do serviço. O endereço é opcional, mas se preencher, preencha completo.">
          {clientes ? (
            <Campo rotulo="Cliente *">
              <select value={clienteId} onChange={(e) => escolherCliente(e.target.value)} className={inputCls} disabled={bloqueado}>
                <option value="">Escolha…</option>
                {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Campo>
          ) : (
            <p className="text-sm"><span className="text-gray-500">Cliente:</span> <strong>{nome}</strong></p>
          )}
          {clienteId && (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <Campo rotulo="Tipo"><input value={tomDoc.length === 14 ? 'Pessoa jurídica' : tomDoc.length === 11 ? 'Pessoa física' : '—'} disabled className={`${inputCls} bg-gray-50`} /></Campo>
                <Campo rotulo="CPF ou CNPJ *"><input inputMode="numeric" value={docBr(tomDoc)} onChange={(e) => setTomDoc(soDigitos(e.target.value).slice(0, 14))} className={inputCls} disabled={bloqueado} placeholder="só números" /></Campo>
                <Campo rotulo="Nome / razão social *" className="sm:col-span-2"><input value={tomNome} onChange={(e) => setTomNome(e.target.value)} maxLength={300} className={inputCls} disabled={bloqueado} /></Campo>
              </div>
              {tomDoc.length > 0 && !docValido && <p role="alert" className="text-xs text-red-600">CPF/CNPJ inválido, confira os números.</p>}
              {!docCliente && docValido && (
                <label className="flex items-center gap-2 text-xs text-gray-700">
                  <input type="checkbox" checked={salvarNoCliente} onChange={(e) => setSalvarNoCliente(e.target.checked)} /> Salvar este CPF/CNPJ no cadastro do cliente
                </label>
              )}
              {!docCliente && !tomDoc && <p className="text-xs text-gray-500">Este cliente ainda não tem CPF/CNPJ. Digite aqui: a nota já sai e, se marcar acima, o cadastro é atualizado.</p>}
              {outroDoc && <p className="text-xs text-gray-500">Este CPF/CNPJ vale só para esta nota; o cadastro do cliente não muda.</p>}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <Campo rotulo="Inscrição municipal"><input value={tomIm} onChange={(e) => setTomIm(e.target.value)} maxLength={15} className={inputCls} disabled={bloqueado} /></Campo>
                <Campo rotulo="Telefone"><input inputMode="tel" value={tomTel} onChange={(e) => setTomTel(soDigitos(e.target.value).slice(0, 13))} className={inputCls} disabled={bloqueado} placeholder="com DDD" /></Campo>
                <Campo rotulo="E-mail" className="sm:col-span-2"><input type="email" value={tomEmail} onChange={(e) => setTomEmail(e.target.value)} maxLength={80} className={inputCls} disabled={bloqueado} /></Campo>
              </div>
              <EnderecoCep valor={end} onChange={(v) => { endEditado.current = true; setEnd(v) }} desabilitado={bloqueado} />
              {endMsg && <p className="text-xs text-gray-600">{endMsg}</p>}
              {algumEnd && !endOk && <p className="text-xs text-amber-700">Para o endereço seguir na nota, falta: CEP válido, logradouro, número, bairro e município (o CEP preenche o município).</p>}
            </div>
          )}
        </Secao>

        <Secao titulo="Serviço" sub="O que foi prestado e como é classificado">
          <Campo rotulo="Descrição do serviço *" dica="Sai na nota. Descreva o que foi feito.">
            <textarea value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={4} maxLength={2000} className={`${inputCls} resize-none`} disabled={bloqueado} />
          </Campo>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Campo rotulo="Código de tributação nacional *" dica="Digite o número ou uma palavra (ex.: manutenção) e escolha na lista.">
              <CodigoSugestao lista="servico" value={codigo} onChange={setCodigo} disabled={bloqueado} />
            </Campo>
            <Campo rotulo="Código NBS" dica="Opcional. Digite o número ou uma palavra e escolha na lista.">
              <CodigoSugestao lista="nbs" value={nbs} onChange={setNbs} disabled={bloqueado} />
            </Campo>
          </div>
        </Secao>

        <Secao titulo="Valores" sub={regime?.normal ? 'Regime normal (Lucro Presumido/Real): informe o que o tomador retém. As alíquotas padrão vêm de Configurações → Fiscal.' : 'No Simples Nacional o ISS e os tributos federais são recolhidos no DAS. Só marque a retenção do ISS se o tomador for obrigado a reter.'}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <Campo rotulo="Valor dos serviços (R$) *"><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={inputCls} placeholder="0,00" disabled={bloqueado} /></Campo>
            <Campo rotulo="Desconto (R$)" dica="Incondicionado: reduz o valor da nota."><input inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} className={inputCls} placeholder="0,00" disabled={bloqueado} /></Campo>
            <div className="rounded-lg bg-gray-50 border border-border px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-gray-500">{previa && previa.retido > 0 ? 'Líquido a receber' : 'Total líquido'}</p>
              <p className="text-2xl font-semibold text-gray-900">{brl(aReceber)}</p>
              <p className="text-xs text-gray-500">Serviços {brl(valorNum || 0)} · Desconto {brl(descNum)}{previa && previa.retido > 0 ? ` · Retenções ${brl(previa.retido)}` : ''}</p>
            </div>
          </div>
          <div className="mt-3 space-y-2">
            <p className="text-xs font-medium text-gray-700">Retenções pelo tomador</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-gray-700">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={issRetido} onChange={(e) => setIssRetido(e.target.checked)} disabled={bloqueado} /> ISS retido</label>
              {regime?.normal && (
                <>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={retPisCofins} onChange={(e) => setRetPisCofins(e.target.checked)} disabled={bloqueado} /> PIS/COFINS</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={retCsll} onChange={(e) => setRetCsll(e.target.checked)} disabled={bloqueado} /> CSLL</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={retIrrf} onChange={(e) => setRetIrrf(e.target.checked)} disabled={bloqueado} /> IRRF</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={retInss} onChange={(e) => setRetInss(e.target.checked)} disabled={bloqueado} /> INSS</label>
                </>
              )}
            </div>
            {regime?.normal && (
              <div className="max-w-[220px]">
                <Campo rotulo="Alíquota do ISS desta nota (%)" dica={regime.issAliquota !== null ? `Vazio = padrão da empresa (${String(regime.issAliquota).replace('.', ',')}%)` : 'Vazio = a do município no sistema nacional'}>
                  <input inputMode="decimal" value={issAliq} onChange={(e) => setIssAliq(e.target.value)} className={inputCls} placeholder="ex.: 2,5" disabled={bloqueado} />
                </Campo>
              </div>
            )}
            {previa && regime?.normal && valorNum > 0 && (
              <p className="text-[11px] text-gray-500">
                Prévia: base {brl(previa.base)}{previa.iss !== null ? ` · ISS ${brl(previa.iss)}${issRetido ? ' (retido)' : ''}` : ''}. O governo confere o cálculo; confirme as alíquotas com o contador.
              </p>
            )}
            {previa?.avisos.map((a) => <p key={a} className="text-[11px] text-amber-700">{a}</p>)}
          </div>
          {descNum > 0 && descNum >= valorNum && <p role="alert" className="mt-2 text-xs text-red-600">O desconto precisa ser menor que o valor do serviço.</p>}
        </Secao>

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

type Endereco = { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string; ibge: string }
const ENDERECO_VAZIO: Endereco = { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', ibge: '' }

function Secao({ titulo, sub, children }: { titulo: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border">
      <header className="px-4 py-2.5 border-b border-border bg-gray-50 rounded-t-xl">
        <h3 className="text-sm font-semibold text-gray-900">{titulo}</h3>
        {sub && <p className="text-[11px] text-gray-500">{sub}</p>}
      </header>
      <div className="p-4">{children}</div>
    </section>
  )
}

/** CEP busca rua, bairro, cidade/UF e o código IBGE do município; o resto pode ser corrigido na mão. */
function EnderecoCep({ valor, onChange, somenteCidade, desabilitado }: { valor: Endereco; onChange: (e: Endereco) => void; somenteCidade?: boolean; desabilitado?: boolean }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const set = (k: keyof Endereco, v: string) => onChange({ ...valor, [k]: v })
  async function buscar(cep: string) {
    setMsg(null); setBuscando(true)
    try {
      const r = await fetch(`/api/cep/${cep}`)
      const d = await r.json()
      if (!r.ok) { setMsg(d.message ?? 'CEP não encontrado'); return }
      onChange({ ...valor, cep, logradouro: valor.logradouro || d.logradouro, bairro: valor.bairro || d.bairro, cidade: d.cidade, uf: d.uf, ibge: d.ibge })
    } catch { setMsg('Não foi possível consultar o CEP agora') } finally { setBuscando(false) }
  }
  const cepFmt = valor.cep.length > 5 ? `${valor.cep.slice(0, 5)}-${valor.cep.slice(5)}` : valor.cep
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <Campo rotulo="CEP" dica={buscando ? 'Buscando…' : msg ?? (valor.ibge ? `${valor.cidade} / ${valor.uf} (IBGE ${valor.ibge})` : 'Digite o CEP para preencher o endereço')}>
          <input inputMode="numeric" value={cepFmt} disabled={desabilitado}
            onChange={(e) => { const c = soDigitos(e.target.value).slice(0, 8); onChange({ ...valor, cep: c, ...(c.length < 8 ? { ibge: '', cidade: '', uf: '' } : {}) }); if (c.length === 8) void buscar(c) }}
            className={inputCls} placeholder="00000-000" />
        </Campo>
        {!somenteCidade && (
          <>
            <Campo rotulo="Logradouro" className="sm:col-span-2"><input value={valor.logradouro} onChange={(e) => set('logradouro', e.target.value)} maxLength={255} className={inputCls} disabled={desabilitado} /></Campo>
            <Campo rotulo="Número"><input value={valor.numero} onChange={(e) => set('numero', e.target.value)} maxLength={60} className={inputCls} disabled={desabilitado} placeholder="ou S/N" /></Campo>
            <Campo rotulo="Complemento"><input value={valor.complemento} onChange={(e) => set('complemento', e.target.value)} maxLength={156} className={inputCls} disabled={desabilitado} /></Campo>
            <Campo rotulo="Bairro"><input value={valor.bairro} onChange={(e) => set('bairro', e.target.value)} maxLength={60} className={inputCls} disabled={desabilitado} /></Campo>
            <Campo rotulo="Cidade / UF"><input value={valor.cidade ? `${valor.cidade} / ${valor.uf}` : ''} disabled className={`${inputCls} bg-gray-50`} placeholder="vem do CEP" /></Campo>
          </>
        )}
      </div>
    </div>
  )
}
