'use client'
import Link from 'next/link'
import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, PackageCheck, Plus, Trash2 } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { brl, dataBr, hojeIso } from '@/lib/financeiro'
import { STATUS_PEDIDO, type Pedido } from '@/lib/compras'
import { duplicarPedido, excluirPedido, mudarStatusPedido, receberPedido, salvarPedido } from './actions'

type Apoio = { fornecedores: { id: string; nome: string }[]; produtos: { id: string; nome: string; unidade: string; precoCusto: number; controlaEstoque: boolean }[] }
type Linha = { key: number; produtoId: string; descricao: string; unidade: string; quantidade: string; custoUnitario: string }
let seq = 1
const num = (s: string) => parseFloat(s.replace(',', '.')) || 0

export function PedidoClient({ pedido, fornecedores, produtos }: { pedido: Pedido | null } & Apoio) {
  const router = useRouter()
  const editavel = !pedido || pedido.status === 'cotacao' || (pedido.status === 'pedido' && pedido.itens.every((i) => i.quantidadeRecebida === 0))
  const [fornecedorId, setFornecedorId] = useState(pedido?.fornecedor?.id ?? '')
  const [previsao, setPrevisao] = useState(pedido?.previsaoEntrega ?? '')
  const [frete, setFrete] = useState(pedido ? String(pedido.frete) : '')
  const [obs, setObs] = useState(pedido?.observacoes ?? '')
  const [linhas, setLinhas] = useState<Linha[]>(() => (pedido?.itens.length
    ? pedido.itens.map((i) => ({ key: seq++, produtoId: i.produtoId ?? '', descricao: i.descricao, unidade: i.unidade, quantidade: String(i.quantidade), custoUnitario: String(i.custoUnitario) }))
    : [{ key: seq++, produtoId: '', descricao: '', unidade: 'un', quantidade: '1', custoUnitario: '' }]))
  const [erro, setErro] = useState<string | null>(null)
  const [receber, setReceber] = useState(false)
  const [pendente, iniciar] = useTransition()

  const subtotal = useMemo(() => linhas.reduce((s, l) => s + num(l.quantidade) * num(l.custoUnitario), 0), [linhas])
  const setLinha = (key: number, patch: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  function escolherProduto(key: number, id: string) {
    const p = produtos.find((x) => x.id === id)
    setLinha(key, p ? { produtoId: id, descricao: p.nome, unidade: p.unidade, custoUnitario: String(p.precoCusto || '') } : { produtoId: '' })
  }

  function montar(status?: 'cotacao' | 'pedido') {
    if (linhas.some((l) => !l.descricao.trim() || !(num(l.quantidade) > 0) || l.custoUnitario === '')) { setErro('Preencha descrição, quantidade e custo de todos os itens'); return null }
    return {
      fornecedorId: fornecedorId || null, previsaoEntrega: previsao || null, frete: num(frete), observacoes: obs, ...(status ? { status } : {}),
      itens: linhas.map((l) => ({ produtoId: l.produtoId || null, descricao: l.descricao.trim(), unidade: l.unidade || 'un', quantidade: num(l.quantidade), custoUnitario: num(l.custoUnitario) })),
    }
  }
  function salvar(status?: 'cotacao' | 'pedido') {
    setErro(null)
    const d = montar(status); if (!d) return
    iniciar(async () => {
      const r = await salvarPedido(pedido?.id ?? null, d)
      if (!r.ok) { setErro(r.erro); return }
      if (pedido && status === 'pedido' && pedido.status === 'cotacao') { const s = await mudarStatusPedido(pedido.id, 'pedido'); if (!s.ok) { setErro(s.erro); return } }
      if (pedido) router.refresh(); else router.push(`/pedidos-compra/${r.id}`)
    })
  }
  function acao(fn: () => Promise<{ ok: boolean; erro?: string; id?: string }>, destino?: (id?: string) => string) {
    setErro(null)
    iniciar(async () => { const r = await fn(); if (!r.ok) { setErro(r.erro ?? 'Não foi possível concluir'); return } if (destino) router.push(destino(r.id)); else router.refresh() })
  }

  const st = pedido ? STATUS_PEDIDO[pedido.status] : null
  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div>
        <Link href="/pedidos-compra" className="text-sm text-gray-500 hover:text-primary">← Pedidos de compra</Link>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <h1 className="text-xl font-semibold text-gray-900">{pedido ? `Pedido de compra #${String(pedido.numero).padStart(4, '0')}` : 'Nova cotação / pedido'}</h1>
          {st && <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium ${st.cor}`}>{st.rotulo}</span>}
        </div>
      </div>

      <div className="bg-white border border-border rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Campo rotulo="Fornecedor" className="sm:col-span-2"><select disabled={!editavel} value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)} className={inputCls}><option value="">Ainda não escolhido (cotação)</option>{fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Campo>
          <Campo rotulo="Previsão de entrega"><input disabled={!editavel} type="date" value={previsao} onChange={(e) => setPrevisao(e.target.value)} className={inputCls} /></Campo>
        </div>

        <div>
          <p className="text-sm font-medium text-gray-700 mb-2">Itens</p>
          <div className="space-y-2">
            {linhas.map((l, idx) => {
              const rec = pedido?.itens[idx]?.quantidadeRecebida ?? 0
              return (
                <div key={l.key} className="grid grid-cols-12 gap-2 items-start">
                  <select disabled={!editavel} value={l.produtoId} onChange={(e) => escolherProduto(l.key, e.target.value)} aria-label="Produto do cadastro" className={`${inputCls} col-span-12 sm:col-span-4`}><option value="">Item avulso / escolher produto…</option>{produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
                  <input disabled={!editavel} value={l.descricao} onChange={(e) => setLinha(l.key, { descricao: e.target.value })} placeholder="Descrição" aria-label="Descrição" className={`${inputCls} col-span-12 sm:col-span-3`} />
                  <input disabled={!editavel} inputMode="decimal" value={l.quantidade} onChange={(e) => setLinha(l.key, { quantidade: e.target.value })} placeholder="Qtd" aria-label="Quantidade" className={`${inputCls} col-span-4 sm:col-span-1`} />
                  <input disabled={!editavel} inputMode="decimal" value={l.custoUnitario} onChange={(e) => setLinha(l.key, { custoUnitario: e.target.value })} placeholder="Custo un." aria-label="Custo unitário" className={`${inputCls} col-span-4 sm:col-span-2`} />
                  <div className="col-span-3 sm:col-span-1 py-2.5 text-sm text-right font-medium text-gray-900">{brl(num(l.quantidade) * num(l.custoUnitario))}</div>
                  {editavel ? <button type="button" onClick={() => setLinhas((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : ls))} aria-label="Remover item" className="col-span-1 p-2.5 text-gray-400 hover:text-red-600"><Trash2 size={15} /></button>
                    : <span className="col-span-1 py-2.5 text-[11px] text-gray-500">{rec}/{num(l.quantidade)}</span>}
                </div>
              )
            })}
          </div>
          {editavel && <button type="button" onClick={() => setLinhas((ls) => [...ls, { key: seq++, produtoId: '', descricao: '', unidade: 'un', quantidade: '1', custoUnitario: '' }])} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"><Plus size={14} /> Adicionar item</button>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <Campo rotulo="Frete / outras despesas"><input disabled={!editavel} inputMode="decimal" value={frete} onChange={(e) => setFrete(e.target.value)} placeholder="0,00" className={inputCls} /></Campo>
          <div className="sm:col-span-2 text-right text-sm text-gray-600">Itens {brl(subtotal)} · <span className="text-base font-bold text-gray-900">Total {brl(subtotal + num(frete))}</span></div>
        </div>
        <Campo rotulo="Observações"><textarea disabled={!editavel} rows={2} value={obs} onChange={(e) => setObs(e.target.value)} className={`${inputCls} resize-none`} /></Campo>
        {pedido?.recebidoEm && <p className="text-xs text-gray-500">Recebido por completo em {dataBr(pedido.recebidoEm)}.</p>}
        {erro && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-2">
            {pedido && <button type="button" disabled={pendente} onClick={() => acao(() => duplicarPedido(pedido.id), (id) => `/pedidos-compra/${id}`)} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-border rounded-lg hover:bg-surface"><Copy size={14} /> Duplicar como cotação</button>}
            {pedido && ['cotacao', 'pedido'].includes(pedido.status) && <button type="button" disabled={pendente} onClick={() => confirm('Cancelar este pedido?') && acao(() => mudarStatusPedido(pedido.id, 'cancelado'))} className="px-3 py-2 text-sm text-red-700 border border-red-200 rounded-lg hover:bg-red-50">Cancelar</button>}
            {pedido && pedido.status === 'cancelado' && <button type="button" disabled={pendente} onClick={() => acao(() => mudarStatusPedido(pedido.id, 'cotacao'))} className="px-3 py-2 text-sm border border-border rounded-lg hover:bg-surface">Reabrir como cotação</button>}
            {pedido && ['cotacao', 'cancelado'].includes(pedido.status) && <button type="button" disabled={pendente} onClick={() => confirm('Excluir definitivamente?') && acao(() => excluirPedido(pedido.id), () => '/pedidos-compra')} className="px-3 py-2 text-sm text-gray-600 hover:text-red-700">Excluir</button>}
          </div>
          <div className="flex flex-wrap gap-2">
            {editavel && <button type="button" disabled={pendente} onClick={() => salvar()} className="px-4 py-2 text-sm font-medium border border-border rounded-lg hover:bg-surface">{pedido ? 'Salvar' : 'Salvar como cotação'}</button>}
            {(!pedido || pedido.status === 'cotacao') && <button type="button" disabled={pendente} onClick={() => salvar('pedido')} className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg hover:bg-primary/90">Fazer pedido</button>}
            {pedido && ['pedido', 'parcial'].includes(pedido.status) && <button type="button" disabled={pendente} onClick={() => setReceber(true)} className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90"><PackageCheck size={15} /> Receber mercadoria</button>}
          </div>
        </div>
      </div>
      {receber && pedido && <ModalReceber pedido={pedido} onFechar={() => setReceber(false)} onOk={() => { setReceber(false); router.refresh() }} />}
    </div>
  )
}

function ModalReceber({ pedido, onFechar, onOk }: { pedido: Pedido; onFechar: () => void; onOk: () => void }) {
  const pend = pedido.itens.filter((i) => i.quantidade - i.quantidadeRecebida > 0.0005)
  const [qtds, setQtds] = useState<Record<string, string>>(() => Object.fromEntries(pend.map((i) => [i.id, String(Math.round((i.quantidade - i.quantidadeRecebida) * 1000) / 1000)])))
  const [custos, setCustos] = useState<Record<string, string>>(() => Object.fromEntries(pend.map((i) => [i.id, String(i.custoUnitario)])))
  const [documento, setDocumento] = useState('')
  const [gerar, setGerar] = useState(true)
  const [venc, setVenc] = useState(hojeIso())
  const [parcelas, setParcelas] = useState('1')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const total = pend.reduce((s, i) => s + num(qtds[i.id] ?? '0') * num(custos[i.id] ?? '0'), 0)

  function confirmar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const itens = pend.filter((i) => num(qtds[i.id]) > 0).map((i) => ({ itemId: i.id, quantidade: num(qtds[i.id]), ...(num(custos[i.id]) !== i.custoUnitario ? { custoUnitario: num(custos[i.id]) } : {}) }))
    if (!itens.length) { setErro('Informe a quantidade recebida de ao menos um item'); return }
    iniciar(async () => {
      const r = await receberPedido(pedido.id, { itens, documento: documento || undefined, contaPagar: gerar ? { vencimento: venc, parcelas: Math.max(1, parseInt(parcelas) || 1) } : undefined })
      if (!r.ok) { setErro(r.erro); return }
      onOk()
    })
  }
  return (
    <Modal titulo="Receber mercadoria" onFechar={onFechar} largura="max-w-2xl">
      <form onSubmit={confirmar} className="space-y-4">
        <p className="text-sm text-gray-600">Informe o que chegou. Entra no estoque e o custo do produto é atualizado.</p>
        <div className="space-y-2">
          {pend.map((i) => (
            <div key={i.id} className="grid grid-cols-12 gap-2 items-center text-sm">
              <span className="col-span-12 sm:col-span-5 text-gray-900">{i.descricao}<span className="block text-[11px] text-gray-500">faltam {Math.round((i.quantidade - i.quantidadeRecebida) * 1000) / 1000} {i.unidade}</span></span>
              <input inputMode="decimal" value={qtds[i.id]} onChange={(e) => setQtds((q) => ({ ...q, [i.id]: e.target.value }))} aria-label={`Quantidade recebida de ${i.descricao}`} className={`${inputCls} col-span-6 sm:col-span-3`} />
              <input inputMode="decimal" value={custos[i.id]} onChange={(e) => setCustos((q) => ({ ...q, [i.id]: e.target.value }))} aria-label={`Custo unitário de ${i.descricao}`} className={`${inputCls} col-span-6 sm:col-span-4`} />
            </div>
          ))}
        </div>
        <Campo rotulo="Nº da nota fiscal (opcional)"><input value={documento} maxLength={60} onChange={(e) => setDocumento(e.target.value)} className={inputCls} /></Campo>
        <div className="rounded-lg border border-border p-3 space-y-3">
          <label className="flex items-center gap-2 text-sm text-gray-800"><input type="checkbox" checked={gerar} onChange={(e) => setGerar(e.target.checked)} /> Lançar a conta a pagar deste recebimento ({brl(total)} + frete proporcional)</label>
          {gerar && <div className="grid grid-cols-2 gap-4"><Campo rotulo="1º vencimento"><input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} className={inputCls} /></Campo><Campo rotulo="Parcelas"><input type="number" min={1} max={60} value={parcelas} onChange={(e) => setParcelas(e.target.value)} className={inputCls} /></Campo></div>}
        </div>
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex justify-end gap-3"><button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Recebendo…' : 'Confirmar recebimento'}</button></div>
      </form>
    </Modal>
  )
}
