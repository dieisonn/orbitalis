'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Trash2, Loader2, Package, Wrench, AlertTriangle, CalendarClock } from 'lucide-react'
import { ChecklistSelect } from '@/components/ui/checklist-select'
import { TIPO_OS_LABEL, type ModeloResumo, type TipoOs } from '@/lib/checklist'
import { ClienteSelect } from '@/components/ui/cliente-select'
import { ClienteRapidoModal } from '@/components/ui/cliente-rapido-modal'
import { calcularTotais, FORMAS_PAGAMENTO, gerarParcelas, somaParcelas, type OrcamentoCompleto } from '@/lib/orcamento'

type Cliente = { id: string; razaoSocial: string; nomeFantasia: string | null }
type Ambiente = { id: string; nome: string; clienteId: string }
type TipoServico = { id: string; sigla: string; nome: string; corHex: string }
export type ProdutoOpt = { id: string; nome: string; codigo: string | null; unidade: string; preco: number; controlaEstoque: boolean; saldo: number }
export type ServicoOpt = { id: string; nome: string; codigo: string | null; unidade: string; preco: number }
type ItemRow = { key: number; descricao: string; quantidade: string; unidade: string; precoUnitario: string; categoria: 'servico' | 'peca'; produtoId?: string; servicoId?: string; observacao?: string }
type ParcelaRow = { vencimento: string; valor: string }
type OpcaoCatalogo = { id: string; nome: string; codigo: string | null; unidade: string; preco: number; estoque?: number }

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Descrição do item que também é a busca no cadastro: sem acento, por qualquer parte do nome ou do código. */
function CampoItem({ valor, vinculado, opcoes, aria, placeholder, className = '', onTexto, onEscolher }: {
  valor: string; vinculado: boolean; opcoes: OpcaoCatalogo[]; aria: string; placeholder: string; className?: string
  onTexto: (t: string) => void; onEscolher: (o: OpcaoCatalogo) => void
}) {
  const [aberto, setAberto] = useState(false)
  const lista = useMemo(() => {
    const termos = norm(valor).split(/\s+/).filter(Boolean)
    const base = vinculado || !termos.length ? opcoes : opcoes.filter((o) => { const alvo = norm(`${o.nome} ${o.codigo ?? ''}`); return termos.every((t) => alvo.includes(t)) })
    return base.slice(0, 40)
  }, [valor, vinculado, opcoes])
  return (
    <div className={`relative ${className}`}>
      <input value={valor} aria-label={aria} placeholder={placeholder} autoComplete="off"
        onChange={(e) => { onTexto(e.target.value); setAberto(true) }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)}
        className={`${inputCls} ${vinculado ? 'pr-16' : ''}`} />
      {vinculado && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-primary bg-primary/10 rounded px-1.5 py-0.5 pointer-events-none">cadastro</span>}
      {aberto && (
        <ul className="absolute z-30 mt-1 w-full min-w-72 bg-white border border-border rounded-lg shadow-lg max-h-64 overflow-auto" role="listbox">
          {lista.length === 0 && <li className="px-3 py-3 text-sm text-gray-500">Nada no cadastro com esse nome. Continue digitando para usar como item avulso.</li>}
          {lista.map((o) => (
            <li key={o.id} role="option" aria-selected={false}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onEscolher(o); setAberto(false) }} className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-surface text-sm">
                <span className="flex-1 min-w-0 truncate text-gray-900">{o.nome}{o.codigo ? <span className="text-gray-400"> · {o.codigo}</span> : null}</span>
                {o.estoque !== undefined && <span className={`text-[11px] ${o.estoque <= 0 ? 'text-red-600' : 'text-gray-500'}`}>estoque {o.estoque}</span>}
                <span className="text-xs font-medium text-gray-700 shrink-0">{brl(o.preco)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const inputCls = 'w-full px-3 py-2 text-sm bg-surface border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30'
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const hojeMais = (dias: number) => new Date(Date.now() - 3 * 3600_000 + dias * 86_400_000).toISOString().slice(0, 10)
let seq = 1

/** Aceita só números com vírgula ou ponto e no máximo `casas` decimais (digitar 3 casas era o que quebrava o valor). */
const limparDecimal = (v: string, casas: number) => {
  const s = v.replace(',', '.').replace(/[^0-9.]/g, '')
  const [int, ...resto] = s.split('.')
  return resto.length ? `${int}.${resto.join('').slice(0, casas)}` : int
}
const mostrar = (v: string) => v.replace('.', ',')
const doisDec = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
type TipoOsOrc = TipoOs | 'nao_se_aplica'

export function OrcamentoForm({
  clientes, ambientes, tiposServico, modelos, visitas = [], produtos, servicos, inicial, prefill, padroes, modoVenda = false,
}: {
  /** Venda direta: sem O.S., já nasce aprovada (baixa estoque e libera financeiro) */
  modoVenda?: boolean
  clientes: Cliente[]
  ambientes: Ambiente[]
  visitas?: { id: string; clienteId: string; numero: number | null; sigla: string; dataConclusao: string | null }[]
  tiposServico: TipoServico[]
  modelos: ModeloResumo[]
  produtos: ProdutoOpt[]
  servicos: ServicoOpt[]
  /** Textos padrão da empresa (Orçamentos → Configurações): entram preenchidos em orçamento novo */
  padroes?: { introducao: string; observacoes: string }
  /** Preenchido na edição */
  inicial?: OrcamentoCompleto
  /** Novo orçamento vindo de uma visita */
  prefill?: { clienteId: string; ambienteId: string; visitaOrigemId: string; titulo: string }
}) {
  const router = useRouter()
  const editando = !!inicial
  const [titulo, setTitulo] = useState(inicial?.titulo ?? prefill?.titulo ?? '')
  const [clienteId, setClienteId] = useState(inicial?.clienteId ?? prefill?.clienteId ?? '')
  const [validadeDias, setValidadeDias] = useState(String(inicial?.validadeDias ?? 30))
  const [ambienteId, setAmbienteId] = useState(inicial?.ambienteId ?? prefill?.ambienteId ?? '')
  const [visitaOrigemId, setVisitaOrigemId] = useState(inicial?.visitaOrigemId ?? prefill?.visitaOrigemId ?? '')
  const [tipoOs, setTipoOs] = useState<TipoOsOrc>(inicial?.tipoOs ?? 'corretiva')
  const [geraOs, setGeraOs] = useState(modoVenda ? false : (inicial?.geraOs ?? true))
  const [novoCliente, setNovoCliente] = useState<string | null>(null)
  const [clientesExtras, setClientesExtras] = useState<Cliente[]>([])
  const [ambientesExtras, setAmbientesExtras] = useState<Ambiente[]>([])
  const [tipoServicoId, setTipoServicoId] = useState(inicial?.tipoServicoId ?? '')
  const [modeloChecklistId, setModeloChecklistId] = useState(inicial?.modeloChecklistId ?? '')
  const [introducao, setIntroducao] = useState(inicial ? inicial.introducao ?? '' : padroes?.introducao ?? '')
  const [observacoes, setObservacoes] = useState(inicial ? inicial.observacoes ?? '' : padroes?.observacoes ?? '')
  const [observacoesInternas, setObservacoesInternas] = useState(inicial?.observacoesInternas ?? '')
  const [itens, setItens] = useState<ItemRow[]>(() =>
    inicial?.itens.length
      ? inicial.itens.map((i) => ({
          key: seq++, descricao: i.descricao, quantidade: String(Number(i.quantidade)), unidade: i.unidade,
          precoUnitario: String(Number(i.precoUnitario)), categoria: i.categoria, produtoId: i.produtoId ?? undefined, servicoId: i.servicoId ?? undefined, observacao: i.observacao ?? '',
        }))
      : [],
  )
  const [descontoTipo, setDescontoTipo] = useState<'valor' | 'percentual'>(inicial?.descontoTipo ?? 'valor')
  const [desconto, setDesconto] = useState(inicial && Number(inicial.desconto) ? String(Number(inicial.desconto)) : '')
  const [frete, setFrete] = useState(inicial && Number(inicial.frete) ? String(Number(inicial.frete)) : '')
  // Pagamento já vem pré-fixado: à vista, PIX. À vista não tem número de parcelas.
  const [formaPagamento, setFormaPagamento] = useState(inicial ? inicial.formaPagamento ?? '' : 'PIX')
  const [condicao, setCondicao] = useState<'avista' | 'parcelado'>(inicial?.condicaoPagamento ?? ((inicial?.parcelas.length ?? 0) > 1 ? 'parcelado' : 'avista'))
  const [parcelas, setParcelas] = useState<ParcelaRow[]>(() => (inicial?.parcelas ?? []).map((p) => ({ vencimento: p.vencimento?.slice(0, 10) ?? '', valor: String(Number(p.valor)) })))
  const [nParcelas, setNParcelas] = useState(String(Math.max(2, inicial?.parcelas.length ?? 2)))
  // Data do pagamento (à vista) ou 1º vencimento (parcelado): pode ficar em branco no orçamento; na venda é obrigatória
  const [primeiroVenc, setPrimeiroVenc] = useState(inicial?.parcelas[0]?.vencimento?.slice(0, 10) ?? (modoVenda ? hojeMais(0) : ''))
  const [intervalo, setIntervalo] = useState('30')
  const [loading, setLoading] = useState(false)
  const [erro, setErro] = useState('')

  const todosClientes = [...clientes, ...clientesExtras]
  const visitasDoCliente = visitas.filter((v) => v.clienteId === clienteId)
  const ambientesDoCliente = [...ambientes, ...ambientesExtras].filter((a) => a.clienteId === clienteId)
  const prodPorId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  const totais = calcularTotais(itens, descontoTipo, desconto, frete)
  const somaParc = somaParcelas(parcelas)
  const parcelasDifere = condicao === 'parcelado' && parcelas.length > 0 && Math.abs(somaParc - totais.total) > 0.011

  function addItem(categoria: 'servico' | 'peca') { setItens((p) => [...p, { key: seq++, descricao: '', quantidade: '1', unidade: 'un', precoUnitario: '', categoria }]) }
  /** Escolhe do cadastro dentro da própria linha: troca os dados do item sem mudar a ordem. */
  function escolherDoCatalogo(key: number, o: OpcaoCatalogo) {
    setItens((prev) => prev.map((r) => r.key !== key ? r : {
      ...r, descricao: o.nome, unidade: o.unidade, precoUnitario: String(o.preco),
      produtoId: r.categoria === 'peca' ? o.id : undefined, servicoId: r.categoria === 'servico' ? o.id : undefined,
    }))
  }
  /** Digitar na descrição solta o vínculo com o cadastro (vira item avulso). */
  function digitarDescricao(key: number, texto: string) {
    setItens((prev) => prev.map((r) => r.key !== key ? r : { ...r, descricao: texto, produtoId: undefined, servicoId: undefined }))
  }
  function removeItem(key: number) { setItens((p) => p.filter((r) => r.key !== key)) }
  function updateItem(key: number, field: keyof ItemRow, val: string) { setItens((p) => p.map((r) => (r.key === key ? { ...r, [field]: val } : r))) }

  function gerar() {
    const n = parseInt(nParcelas) || 2
    setParcelas(gerarParcelas(totais.total, Math.max(2, n), primeiroVenc || null, parseInt(intervalo) || 30).map((p) => ({ vencimento: p.vencimento, valor: String(p.valor) })))
  }
  function updateParcela(i: number, campo: keyof ParcelaRow, v: string) { setParcelas((p) => p.map((r, idx) => (idx === i ? { ...r, [campo]: v } : r))) }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro('')
    if (!clienteId) { setErro('Selecione um cliente'); return }
    if (itens.length === 0) { setErro('Adicione pelo menos um item'); return }
    if (itens.some((it) => !it.descricao.trim() || it.precoUnitario === '' || !(parseFloat(it.quantidade) > 0))) {
      setErro('Preencha descrição, quantidade e preço de todos os itens'); return
    }
    if (parcelasDifere) { setErro(`A soma das parcelas (${brl(somaParc)}) precisa ser igual ao total (${brl(totais.total)}). Use "Gerar parcelas" para refazer.`); return }
    // À vista = uma parcela só (sem número de parcelas); parcelado = as parcelas geradas/editadas
    const linhasParc: { vencimento: string; valor: number }[] = condicao === 'avista'
      ? [{ vencimento: primeiroVenc, valor: totais.total }]
      : (parcelas.length ? parcelas : gerarParcelas(totais.total, Math.max(2, parseInt(nParcelas) || 2), primeiroVenc || null, parseInt(intervalo) || 30).map((p) => ({ vencimento: p.vencimento, valor: String(p.valor) })))
          .map((p) => ({ vencimento: p.vencimento, valor: parseFloat(p.valor) || 0 }))
    if (modoVenda && linhasParc.some((p) => !p.vencimento)) { setErro(condicao === 'avista' ? 'Informe a data do pagamento.' : 'Informe o vencimento de todas as parcelas.'); return }
    if (condicao === 'parcelado' && Math.abs(linhasParc.reduce((t, p) => t + p.valor, 0) - totais.total) > 0.011) { setErro(`A soma das parcelas precisa ser igual ao total (${brl(totais.total)}). Use "Refazer parcelas".`); return }
    setLoading(true)
    try {
      const body = {
        titulo, clienteId,
        ambienteId: ambienteId || (editando ? null : undefined),
        visitaOrigemId: visitaOrigemId || (editando ? null : undefined),
        tipoOs,
        geraOs,
        tipoServicoId: tipoServicoId || (editando ? null : undefined),
        modeloChecklistId: modeloChecklistId || (editando ? null : undefined),
        validadeDias: parseInt(validadeDias) || 30,
        // sempre enviados: texto apagado de propósito não pode voltar ao padrão da empresa
        introducao,
        observacoes,
        observacoesInternas: observacoesInternas || (editando ? '' : undefined),
        descontoTipo, desconto: parseFloat(desconto) || 0, frete: parseFloat(frete) || 0,
        formaPagamento: formaPagamento || (editando ? '' : undefined),
        condicaoPagamento: condicao,
        parcelas: totais.total > 0 ? linhasParc.map((p) => ({ vencimento: p.vencimento || null, valor: p.valor })) : (editando ? [] : undefined),
        itens: itens.map((it) => ({
          descricao: it.descricao.trim(), unidade: it.unidade || 'un', quantidade: doisDec(parseFloat(it.quantidade)) || 1,
          precoUnitario: parseFloat(it.precoUnitario), categoria: it.categoria,
          produtoId: it.produtoId, servicoId: it.servicoId,
          observacao: it.observacao?.trim() || (editando ? '' : undefined),
        })),
      }
      // na edição o cliente só vai quando foi trocado (a API barra se já houver O.S., conta ou nota)
      const { clienteId: _c, ...semCliente } = body
      void _c
      const bodyEdicao = clienteId !== inicial?.clienteId ? { ...semCliente, clienteId } : semCliente
      const res = await fetch(editando ? `/api/orcamentos/${inicial!.id}` : modoVenda ? '/api/vendas/direta' : '/api/orcamentos', {
        method: editando ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editando ? bodyEdicao : body),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(Array.isArray(d.message) ? d.message[0] : (d.message ?? 'Erro ao salvar'))
      const avisos: string[] = d.avisos ?? []
      if (modoVenda && d.vendaId) { router.push(`/vendas/${d.vendaId}${avisos.length ? `?aviso=${encodeURIComponent(avisos.join(' | '))}` : ''}`); router.refresh(); return }
      router.push(`/orcamentos/${d.id}${avisos.length ? `?aviso=${encodeURIComponent(avisos.join(' | '))}` : ''}`)
      router.refresh()
    } catch (err: any) {
      setErro(err.message ?? 'Erro ao salvar')
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Informações gerais */}
      <div className="bg-white border border-border rounded-lg p-5 space-y-4">
        <h2 className="text-sm font-semibold text-gray-900">Informações gerais</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-500 mb-1">Título da proposta *</label>
            <input value={titulo} onChange={(e) => setTitulo(e.target.value)} required placeholder="Ex: Manutenção preventiva semestral — Sede" className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Cliente *</label>
            <ClienteSelect clientes={todosClientes} value={clienteId} required ariaLabel="Cliente" onCriar={(busca) => setNovoCliente(busca)} onChange={(id) => { if (id !== clienteId) { setAmbienteId(''); setVisitaOrigemId('') } setClienteId(id) }} />
            {editando && clienteId !== inicial!.clienteId && <p className="text-[11px] text-amber-700 mt-1">Ao trocar o cliente, o ambiente e a visita de origem são limpos.</p>}
          </div>
          {novoCliente !== null && (
            <ClienteRapidoModal nomeInicial={novoCliente} comAmbiente onFechar={() => setNovoCliente(null)}
              onCriado={({ cliente, ambiente }) => {
                setClientesExtras((l) => [...l, { id: cliente.id, razaoSocial: cliente.razaoSocial, nomeFantasia: null }])
                if (ambiente) { setAmbientesExtras((l) => [...l, { id: ambiente.id, nome: ambiente.nome, clienteId: cliente.id }]); setAmbienteId(ambiente.id) } else setAmbienteId('')
                setClienteId(cliente.id); setVisitaOrigemId(''); setNovoCliente(null)
              }} />
          )}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Validade (dias)</label>
            <input type="number" min="1" value={validadeDias} onChange={(e) => setValidadeDias(e.target.value)} className={inputCls} />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-500 mb-1">Introdução (abre a proposta)</label>
            <textarea value={introducao} onChange={(e) => setIntroducao(e.target.value)} rows={3} placeholder="Ex.: Segue proposta elaborada com base em sua solicitação…" className={`${inputCls} resize-y`} />
            <p className="text-[11px] text-gray-400 mt-1">Vem do texto padrão da empresa; você pode mudar só neste orçamento.</p>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-500 mb-1">Observações (aparecem para o cliente)</label>
            <textarea value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={5} placeholder="Condições comerciais, prazo de execução, garantias..." className={`${inputCls} resize-y`} />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-500 mb-1">Observações internas (só a equipe vê)</label>
            <textarea value={observacoesInternas} onChange={(e) => setObservacoesInternas(e.target.value)} rows={2} placeholder="Margem, combinados, lembretes..." className={`${inputCls} resize-none`} />
          </div>
        </div>
      </div>

      {/* Itens: serviços e materiais em seções separadas; a busca no cadastro é feita na própria linha */}
      {(['servico', 'peca'] as const).map((cat) => {
        const doTipo = itens.filter((it) => it.categoria === cat)
        const opcoes: OpcaoCatalogo[] = cat === 'servico'
          ? servicos.map((x) => ({ id: x.id, nome: x.nome, codigo: x.codigo, unidade: x.unidade, preco: x.preco }))
          : produtos.map((x) => ({ id: x.id, nome: x.nome, codigo: x.codigo, unidade: x.unidade, preco: x.preco, estoque: x.controlaEstoque ? x.saldo : undefined }))
        const titulo = cat === 'servico' ? 'Serviços' : 'Materiais'
        const singular = cat === 'servico' ? 'Serviço' : 'Material'
        const soma = doisDec(doTipo.reduce((t, it) => t + (parseFloat(it.quantidade) || 0) * (parseFloat(it.precoUnitario) || 0), 0))
        return (
          <div key={cat} className="bg-white border border-border rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                {cat === 'servico' ? <Wrench size={14} className="text-primary" aria-hidden /> : <Package size={14} className="text-primary" aria-hidden />}
                {titulo} <span className="text-xs font-normal text-gray-500">{doTipo.length ? `${doTipo.length} · ${brl(soma)}` : ''}</span>
              </h2>
              <button type="button" onClick={() => addItem(cat)} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:text-primary/80 transition-colors">
                <Plus size={13} /> {cat === 'servico' ? 'Adicionar serviço' : 'Adicionar material'}
              </button>
            </div>

            {doTipo.length === 0 ? (
              <p className="text-sm text-gray-500 py-4 text-center border border-dashed border-border rounded-lg">
                {cat === 'servico' ? 'Nenhum serviço neste orçamento.' : 'Nenhum material neste orçamento.'} Use “{cat === 'servico' ? 'Adicionar serviço' : 'Adicionar material'}” e busque no cadastro ou digite.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-2 px-1 text-[10px] font-semibold text-gray-500 uppercase tracking-wide hidden md:grid">
                  <div className="col-span-5">{cat === 'servico' ? 'Serviço' : 'Material'} (busque ou digite)</div><div className="col-span-1">Qtd</div>
                  <div className="col-span-1">Un.</div><div className="col-span-2">Preço unit.</div><div className="col-span-3 text-right">Total</div>
                </div>
                {doTipo.map((item, i) => {
                  const subtotal = doisDec((parseFloat(item.quantidade) || 0) * (parseFloat(item.precoUnitario) || 0))
                  const prod = item.produtoId ? prodPorId.get(item.produtoId) : undefined
                  const faltaEstoque = prod?.controlaEstoque && inicial?.status !== 'aprovado' && (parseFloat(item.quantidade) || 0) > prod.saldo
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <CampoItem className="col-span-12 md:col-span-5" valor={item.descricao} vinculado={!!(item.produtoId || item.servicoId)} opcoes={opcoes}
                          aria={`${singular} ${i + 1}: descrição`} placeholder={cat === 'servico' ? 'Buscar serviço cadastrado ou digitar…' : 'Buscar material cadastrado ou digitar…'}
                          onTexto={(t) => digitarDescricao(item.key, t)} onEscolher={(o) => escolherDoCatalogo(item.key, o)} />
                        <input type="text" inputMode="decimal" autoComplete="off" aria-label={`Quantidade: ${singular.toLowerCase()} ${i + 1}`} value={mostrar(item.quantidade)} onChange={(e) => updateItem(item.key, 'quantidade', limparDecimal(e.target.value, 2))} className={`col-span-4 md:col-span-1 ${inputCls}`} />
                        <input aria-label={`Unidade: ${singular.toLowerCase()} ${i + 1}`} value={item.unidade} onChange={(e) => updateItem(item.key, 'unidade', e.target.value)} className={`col-span-4 md:col-span-1 ${inputCls}`} />
                        <input type="text" inputMode="decimal" autoComplete="off" placeholder="0,00" aria-label={`Preço unitário: ${singular.toLowerCase()} ${i + 1}`} value={mostrar(item.precoUnitario)} onChange={(e) => updateItem(item.key, 'precoUnitario', limparDecimal(e.target.value, 2))} className={`col-span-4 md:col-span-2 ${inputCls}`} />
                        <div className="col-span-12 md:col-span-3 flex items-center justify-end gap-1">
                          <span className="text-xs text-gray-500">{brl(subtotal)}</span>
                          <button type="button" aria-label={`Remover ${singular.toLowerCase()} ${i + 1}`} onClick={() => removeItem(item.key)} className="p-1 text-gray-500 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                        </div>
                      </div>
                      <input aria-label={`Observação: ${singular.toLowerCase()} ${i + 1}`} value={item.observacao ?? ''} maxLength={500} placeholder="Observação deste item (opcional)"
                        onChange={(e) => updateItem(item.key, 'observacao', e.target.value)} className={`${inputCls} !py-1.5 !text-xs`} />
                      {faltaEstoque && (
                        <p className="flex items-center gap-1 text-[11px] text-amber-700 pl-1"><AlertTriangle size={11} aria-hidden /> Estoque de {prod!.nome}: {prod!.saldo} {prod!.unidade}. Ao aprovar, a baixa não será feita enquanto faltar saldo.</p>
                      )}
                    </div>
                  )
                })}
                <div className="flex justify-end items-center gap-3 pt-2 border-t border-border text-sm">
                  <span className="text-gray-500">Subtotal de {cat === 'servico' ? 'serviços' : 'materiais'}</span>
                  <span className="font-semibold text-gray-900 w-28 text-right">{brl(soma)}</span>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* Totais */}
      <div className="bg-white border border-border rounded-lg p-5 space-y-3">
        <div className="grid md:grid-cols-2 gap-4">
          <div className="grid grid-cols-2 gap-3 content-start">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Desconto</label>
              <div className="flex gap-1.5">
                <input type="number" min="0" step="0.01" aria-label="Desconto" value={desconto} onChange={(e) => setDesconto(e.target.value)} placeholder="0" className={inputCls} />
                <select aria-label="Tipo de desconto" value={descontoTipo} onChange={(e) => setDescontoTipo(e.target.value as 'valor' | 'percentual')} className="px-2 py-2 text-sm bg-surface border border-border rounded-lg">
                  <option value="valor">R$</option><option value="percentual">%</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Frete / outras despesas (R$)</label>
              <input type="number" min="0" step="0.01" aria-label="Frete" value={frete} onChange={(e) => setFrete(e.target.value)} placeholder="0" className={inputCls} />
            </div>
          </div>
          <dl className="text-sm space-y-1 md:text-right">
            <div className="flex md:justify-end gap-6"><dt className="text-gray-500 w-40 text-left md:text-right">Subtotal de serviços</dt><dd className="w-28 text-right">{brl(doisDec(itens.filter((it) => it.categoria === 'servico').reduce((t, it) => t + (parseFloat(it.quantidade) || 0) * (parseFloat(it.precoUnitario) || 0), 0)))}</dd></div>
            <div className="flex md:justify-end gap-6"><dt className="text-gray-500 w-40 text-left md:text-right">Subtotal de materiais</dt><dd className="w-28 text-right">{brl(doisDec(itens.filter((it) => it.categoria === 'peca').reduce((t, it) => t + (parseFloat(it.quantidade) || 0) * (parseFloat(it.precoUnitario) || 0), 0)))}</dd></div>
            <div className="flex md:justify-end gap-6 pt-1 border-t border-border"><dt className="text-gray-500 w-40 text-left md:text-right">Subtotal</dt><dd className="w-28 text-right">{brl(totais.subtotal)}</dd></div>
            {totais.descontoValor > 0 && <div className="flex md:justify-end gap-6"><dt className="text-gray-500 w-28 text-left md:text-right">Desconto</dt><dd className="w-28 text-right text-red-600">− {brl(totais.descontoValor)}</dd></div>}
            {totais.frete > 0 && <div className="flex md:justify-end gap-6"><dt className="text-gray-500 w-28 text-left md:text-right">Frete / despesas</dt><dd className="w-28 text-right">{brl(totais.frete)}</dd></div>}
            <div className="flex md:justify-end gap-6 pt-1 border-t border-border"><dt className="font-semibold text-gray-900 w-28 text-left md:text-right">Total</dt><dd className="w-28 text-right text-lg font-bold text-gray-900">{brl(totais.total)}</dd></div>
          </dl>
        </div>
      </div>

      {/* Pagamento */}
      <div className="bg-white border border-border rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Pagamento</h2>
          <p className="text-xs text-gray-500 mt-0.5">Informativo: aparece no PDF e no link do cliente.</p>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Condição</label>
            <select aria-label="Condição de pagamento" value={condicao} onChange={(e) => { setCondicao(e.target.value as 'avista' | 'parcelado'); setParcelas([]) }} className={inputCls}>
              <option value="avista">À vista</option>
              <option value="parcelado">Parcelado</option>
            </select>
          </div>
          <div className="col-span-2 md:col-span-1">
            <label className="block text-xs font-medium text-gray-500 mb-1">Forma de pagamento</label>
            <select aria-label="Forma de pagamento" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} className={inputCls}>
              <option value="">Não informar</option>
              {[...FORMAS_PAGAMENTO, ...(formaPagamento && !FORMAS_PAGAMENTO.includes(formaPagamento) ? [formaPagamento] : [])].map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          {condicao === 'parcelado' && (
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Parcelas</label>
              <input type="number" min="2" max="60" aria-label="Número de parcelas" value={nParcelas} onChange={(e) => setNParcelas(e.target.value)} className={inputCls} />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">{condicao === 'avista' ? 'Data do pagamento' : '1º vencimento'}{!modoVenda && <span className="font-normal"> (opcional)</span>}</label>
            <input type="date" aria-label={condicao === 'avista' ? 'Data do pagamento' : 'Primeiro vencimento'} value={primeiroVenc} required={modoVenda} onChange={(e) => setPrimeiroVenc(e.target.value)} className={inputCls} />
          </div>
          {condicao === 'parcelado' && (
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">A cada (dias)</label>
              <input type="number" min="1" max="365" aria-label="Intervalo em dias" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} className={inputCls} />
            </div>
          )}
        </div>
        {!modoVenda && <p className="text-[11px] text-gray-400 -mt-2">Se ainda não souber a data, deixe em branco: ela passa a ser obrigatória quando o orçamento for aprovado (vira venda).</p>}
        {condicao === 'parcelado' && <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={gerar} disabled={totais.total <= 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border rounded-lg hover:bg-surface disabled:opacity-50">
            <CalendarClock size={13} aria-hidden /> {parcelas.length ? 'Refazer parcelas' : 'Gerar parcelas'}
          </button>
          {parcelas.length > 0 && <button type="button" onClick={() => setParcelas([])} className="text-xs text-gray-500 hover:text-red-600">Remover parcelas</button>}
        </div>}
        {condicao === 'parcelado' && parcelas.length > 0 && (
          <div className="space-y-1.5">
            {parcelas.map((p, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <span className="col-span-2 md:col-span-1 text-xs text-gray-500">{i + 1}ª</span>
                <input type="date" aria-label={`Vencimento da parcela ${i + 1}`} value={p.vencimento} onChange={(e) => updateParcela(i, 'vencimento', e.target.value)} className={`col-span-6 md:col-span-3 ${inputCls}`} />
                <input type="number" min="0" step="0.01" aria-label={`Valor da parcela ${i + 1}`} value={p.valor} onChange={(e) => updateParcela(i, 'valor', e.target.value)} className={`col-span-4 md:col-span-3 ${inputCls}`} />
              </div>
            ))}
            <p className={`text-xs ${parcelasDifere ? 'text-red-600 font-medium' : 'text-gray-500'}`}>
              Soma das parcelas: {brl(somaParc)} {parcelasDifere ? `— difere do total (${brl(totais.total)}). Clique em “Refazer parcelas”.` : '— confere com o total.'}
            </p>
          </div>
        )}
      </div>

      {/* Execução: como a O.S. nasce quando o orçamento for aprovado */}
      <div className="bg-white border border-border rounded-lg p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">Execução do serviço</h2>
          <p className="text-xs text-gray-500 mt-0.5">Dados que já vêm preenchidos quando você criar a O.S. deste orçamento depois de aprovado (data, hora e técnico você define na hora de criar).</p>
        </div>
        {visitasDoCliente.length > 0 && (
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Visita de origem (opcional)</label>
            <select value={visitaOrigemId} onChange={(e) => setVisitaOrigemId(e.target.value)} className={inputCls}>
              <option value="">Sem visita (orçamento direto)</option>
              {visitasDoCliente.map((v) => (
                <option key={v.id} value={v.id}>{v.sigla}-{String(v.numero ?? 0).padStart(4, '0')}{v.dataConclusao ? ` · ${new Date(v.dataConclusao).toLocaleDateString('pt-BR')}` : ''}</option>
              ))}
            </select>
            <p className="text-[11px] text-gray-400 mt-1">Liga este orçamento à visita que o originou, para medir quantas visitas viram serviço fechado.</p>
          </div>
        )}
        {!modoVenda && <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Ao aprovar o orçamento</label>
          <select value={geraOs ? 'os' : 'venda'} onChange={(e) => setGeraOs(e.target.value === 'os')} className={inputCls}>
            <option value="os">Abrir uma O.S. de serviço</option>
            <option value="venda">Não abrir O.S. (venda de produtos)</option>
          </select>
          {!geraOs && <p className="text-[11px] text-gray-400 mt-1">Ideal para venda de produtos: a aprovação só baixa o estoque e libera o financeiro. Se precisar, dá para gerar a O.S. depois.</p>}
        </div>}
        {geraOs && !modoVenda && <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Ambiente</label>
            <select value={ambienteId} onChange={(e) => setAmbienteId(e.target.value)} disabled={!clienteId} className={`${inputCls} disabled:opacity-50`}>
              <option value="">{clienteId ? 'Definir na aprovação' : 'Selecione o cliente primeiro'}</option>
              {ambientesDoCliente.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Tipo de manutenção</label>
            <select value={tipoOs} onChange={(e) => setTipoOs(e.target.value as TipoOsOrc)} className={inputCls}>
              {(Object.keys(TIPO_OS_LABEL) as TipoOs[]).map((t) => <option key={t} value={t}>{TIPO_OS_LABEL[t]}</option>)}
              <option value="nao_se_aplica">Não se aplica (sem manutenção)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Tipo de serviço</label>
            <select value={tipoServicoId} onChange={(e) => setTipoServicoId(e.target.value)} className={inputCls}>
              <option value="">Não definido</option>
              {tiposServico.map((t) => <option key={t.id} value={t.id}>{t.sigla} — {t.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Checklist da O.S.</label>
            <ChecklistSelect modelos={modelos} tipo={tipoOs === 'nao_se_aplica' ? null : tipoOs} tipoServicoId={tipoServicoId || null} value={modeloChecklistId} onChange={setModeloChecklistId} className={inputCls} />
          </div>
        </div>}
      </div>

      {erro && <p role="alert" className="text-sm text-red-500">{erro}</p>}

      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={() => router.back()} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-900 transition-colors">Cancelar</button>
        <button type="submit" disabled={loading} className="inline-flex items-center gap-2 px-5 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90 disabled:opacity-50 transition-colors">
          {loading ? <><Loader2 size={14} className="animate-spin" /> Salvando...</> : editando ? 'Salvar alterações' : modoVenda ? 'Registrar venda' : 'Salvar rascunho'}
        </button>
      </div>
    </form>
  )
}
