'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { gerarCompra, type CorpoCompra } from '../actions'

export type ProdutoLeve = { id: string; nome: string; unidade: string; codigoInterno: string | null; precoCusto: number; precoVenda: number; controlaEstoque: boolean }
type Sugestao = { produto: { id: string; nome: string; unidade: string; precoCusto: number; precoVenda: number; controlaEstoque: boolean }; fator: number; origem: 'vinculo' | 'ean' | 'descricao' | 'codigo' | 'nome' | 'parecido'; score?: number | null }
type Alternativa = { produto: { id: string; nome: string; unidade: string; precoCusto: number; precoVenda: number; controlaEstoque: boolean }; score: number }
type Item = { indice: number; codigo: string; ean: string | null; nome: string; ncm: string | null; unidade: string; quantidade: number; valorUnitario: number; custoTotal: number; custoUnitario: number; sugestao: Sugestao | null; alternativas?: Alternativa[] }
export type Detalhe = {
  nota: { id: string; chave: string; numero: string | null; serie: string | null; dataEmissao: string | null; valorTotal: number; situacao: string; emitenteNome: string | null; emitenteCnpj: string | null }
  emitente: { nome: string; fantasia: string | null; cnpj: string | null; cpf: string | null; ie: string | null; cidade: string | null; uf: string | null } | null
  fornecedor: { id: string; razaoSocial: string; nomeFantasia: string | null } | null
  itens: Item[]
  duplicatas: { numero: string | null; vencimento: string | null; valor: number }[]
  totais: { produtos: number; desconto: number; frete: number; seguro: number; outras: number; nota: number }
  infCpl: string | null
  markupPadrao: number
  aviso: string | null
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const r2 = (n: number) => Math.round(n * 100) / 100
const ORIGEM: Record<Sugestao['origem'], string> = { vinculo: 'já comprado deste fornecedor', ean: 'mesmo código de barras', descricao: 'mesma descrição de compra anterior', codigo: 'mesmo código', nome: 'mesmo nome', parecido: 'nome parecido — confira' }
const campo = 'w-full px-2.5 py-1.5 text-sm bg-white border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30'

type Linha = {
  acao: 'vincular' | 'criar' | 'ignorar'
  produtoId: string
  nomeNovo: string; codigoNovo: string
  fator: string
  custo: string // vazio = calculado pela nota
  venda: string // vazio = não mexe (vincular) / 0 (criar)
}

function ProdutoPicker({ produtos, valor, onChange }: { produtos: ProdutoLeve[]; valor: string; onChange: (id: string) => void }) {
  const atual = produtos.find((p) => p.id === valor)
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState(false)
  const achados = useMemo(() => {
    const t = busca.trim().toLowerCase()
    return (t ? produtos.filter((p) => p.nome.toLowerCase().includes(t) || (p.codigoInterno ?? '').toLowerCase().includes(t)) : produtos).slice(0, 8)
  }, [busca, produtos])
  return (
    <div className="relative">
      <input
        aria-label="Produto do estoque" placeholder="Buscar produto do estoque…" className={campo}
        value={aberto ? busca : (atual?.nome ?? '')} onFocus={() => { setBusca(''); setAberto(true) }} onBlur={() => setTimeout(() => setAberto(false), 150)}
        onChange={(e) => setBusca(e.target.value)}
      />
      {aberto && (
        <ul role="listbox" className="absolute z-20 mt-1 w-full max-h-56 overflow-auto bg-white border border-border rounded-lg shadow-lg text-sm">
          {achados.length === 0 && <li className="px-3 py-2 text-gray-500">Nenhum produto encontrado</li>}
          {achados.map((p) => (
            <li key={p.id} role="option" aria-selected={p.id === valor} onMouseDown={(e) => { e.preventDefault(); onChange(p.id); setAberto(false) }} className="px-3 py-2 cursor-pointer hover:bg-surface">
              {p.nome} <span className="text-xs text-gray-400">· {p.unidade}{p.codigoInterno ? ` · ${p.codigoInterno}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function GerarCompraForm({ id, d, produtos }: { id: string; d: Detalhe; produtos: ProdutoLeve[] }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState('')
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos])

  const [linhas, setLinhas] = useState<Linha[]>(() => d.itens.map((it) => it.sugestao
    ? { acao: 'vincular', produtoId: it.sugestao.produto.id, nomeNovo: it.nome, codigoNovo: '', fator: String(it.sugestao.fator), custo: '', venda: '' }
    : { acao: 'criar', produtoId: '', nomeNovo: it.nome, codigoNovo: '', fator: '1', custo: '', venda: '' }))
  const setLinha = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, k) => (k === i ? { ...l, ...p } : l)))

  const [forma, setForma] = useState<'nenhum' | 'avista' | 'prazo'>(d.duplicatas.length ? 'prazo' : 'avista')
  const hoje = new Date().toISOString().slice(0, 10)
  const [parcelas, setParcelas] = useState<{ vencimento: string; valor: string }[]>(() => d.duplicatas.length
    ? d.duplicatas.map((x) => ({ vencimento: (x.vencimento ?? hoje).slice(0, 10), valor: String(x.valor) }))
    : [{ vencimento: hoje, valor: String(d.nota.valorTotal) }])

  const calc = (it: Item, l: Linha) => {
    const fator = Number(l.fator.replace(',', '.')) || 1
    const qtd = it.quantidade * fator
    const custo = l.custo !== '' ? Number(l.custo.replace(',', '.')) : (qtd > 0 ? r2(it.custoTotal / qtd) : 0)
    return { fator, qtd, custo }
  }
  const somaParcelas = r2(parcelas.reduce((s, p) => s + (Number(p.valor.replace(',', '.')) || 0), 0))
  const divergencia = forma === 'prazo' && Math.abs(somaParcelas - d.nota.valorTotal) > 0.01

  function enviar() {
    setErro('')
    const itens: CorpoCompra['itens'] = []
    for (const [i, it] of d.itens.entries()) {
      const l = linhas[i]
      if (l.acao === 'ignorar') { itens.push({ indice: it.indice, acao: 'ignorar' }); continue }
      const { fator, custo } = calc(it, l)
      if (!(fator > 0)) return setErro(`Item ${it.indice}: informe a conversão de unidade`)
      const venda = l.venda !== '' ? Number(l.venda.replace(',', '.')) : undefined
      if (l.acao === 'vincular') {
        if (!l.produtoId) return setErro(`Item ${it.indice} (${it.nome}): escolha o produto do estoque ou mude a ação`)
        itens.push({ indice: it.indice, acao: 'vincular', produtoId: l.produtoId, fator, custoUnitario: l.custo !== '' ? custo : undefined, precoVenda: venda })
      } else {
        if (!l.nomeNovo.trim()) return setErro(`Item ${it.indice}: informe o nome do produto novo`)
        const markup = d.markupPadrao > 0 ? r2(custo * (1 + d.markupPadrao / 100)) : 0
        itens.push({ indice: it.indice, acao: 'criar', novo: { nome: l.nomeNovo.trim(), codigoInterno: l.codigoNovo.trim() || undefined }, fator, custoUnitario: l.custo !== '' ? custo : undefined, precoVenda: venda ?? markup })
      }
    }
    const pagamento: CorpoCompra['pagamento'] = forma === 'prazo'
      ? { forma, parcelas: parcelas.map((p) => ({ vencimento: p.vencimento, valor: Number(p.valor.replace(',', '.')) })) }
      : { forma }
    if (forma === 'prazo' && pagamento.parcelas!.some((p) => !p.vencimento || !(p.valor > 0))) return setErro('Confira o vencimento e o valor de cada parcela')
    iniciar(async () => {
      const r = await gerarCompra(id, { itens, pagamento })
      if (!r.ok) return setErro(r.erro)
      router.push('/notas-compra?situacao=compra_gerada')
      router.refresh()
    })
  }

  const emit = d.emitente
  return (
    <div className="space-y-6">
      {d.aviso && <div role="alert" className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-3">{d.aviso}</div>}

      <section className="bg-white border border-border rounded-xl p-4 grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
        <h2 className="sm:col-span-2 font-semibold text-gray-900">Dados da nota</h2>
        <p><span className="text-gray-500">Número / série:</span> {d.nota.numero ?? '—'} / {d.nota.serie ?? '—'}</p>
        <p><span className="text-gray-500">Emissão:</span> {d.nota.dataEmissao ? new Date(d.nota.dataEmissao).toLocaleDateString('pt-BR') : '—'}</p>
        <p className="sm:col-span-2 break-all"><span className="text-gray-500">Chave:</span> <span className="font-mono text-xs">{d.nota.chave}</span></p>
        <p><span className="text-gray-500">Valor da nota:</span> <strong>{brl(d.nota.valorTotal)}</strong></p>
        <p><span className="text-gray-500">Frete/seguro/outras:</span> {brl(d.totais.frete + d.totais.seguro + d.totais.outras)} <span className="text-xs text-gray-400">(entram no custo)</span></p>
      </section>

      <section className="bg-white border border-border rounded-xl p-4 text-sm space-y-1">
        <h2 className="font-semibold text-gray-900">Fornecedor</h2>
        <p>{emit?.nome}{emit?.fantasia ? ` (${emit.fantasia})` : ''} · {emit?.cnpj ?? emit?.cpf} {emit?.cidade ? `· ${emit.cidade}/${emit.uf}` : ''}</p>
        {d.fornecedor
          ? <p className="text-green-700">Já cadastrado como “{d.fornecedor.nomeFantasia ?? d.fornecedor.razaoSocial}”.</p>
          : <p className="text-gray-600">Ainda não cadastrado: será cadastrado automaticamente com os dados da nota.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-gray-900">Itens ({d.itens.length})</h2>
        {d.itens.map((it, i) => {
          const l = linhas[i]
          const { fator, qtd, custo } = calc(it, l)
          const prod = porId.get(l.produtoId)
          const vendaSugerida = d.markupPadrao > 0 ? r2(custo * (1 + d.markupPadrao / 100)) : 0
          return (
            <div key={it.indice} className={`bg-white border rounded-xl p-4 space-y-3 ${l.acao === 'ignorar' ? 'border-border opacity-70' : 'border-border'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-gray-900">{it.indice}. {it.nome}</p>
                  <p className="text-xs text-gray-500">Cód. fornecedor {it.codigo || '—'}{it.ean ? ` · EAN ${it.ean}` : ''} · {it.quantidade.toLocaleString('pt-BR')} {it.unidade} × {brl(it.valorUnitario)} = <strong>{brl(it.custoTotal)}</strong></p>
                </div>
                <select aria-label={`Ação do item ${it.indice}`} value={l.acao} onChange={(e) => setLinha(i, { acao: e.target.value as Linha['acao'] })} className="px-2.5 py-1.5 text-sm bg-white border border-border rounded-lg">
                  <option value="vincular">Usar produto existente</option>
                  <option value="criar">Cadastrar produto novo</option>
                  <option value="ignorar">Não dar entrada</option>
                </select>
              </div>

        {l.acao !== 'ignorar' && !!it.alternativas?.length && (
          <p className="text-xs text-text-muted flex flex-wrap items-center gap-1">
            {it.sugestao ? 'Outras opções:' : 'Possíveis produtos:'}
            {it.alternativas.filter((a) => a.produto.id !== l.produtoId).map((a) => (
              <button key={a.produto.id} type="button" className="px-2 py-0.5 rounded-full border border-border hover:bg-slate-50 text-primary" onClick={() => setLinha(i, { acao: 'vincular', produtoId: a.produto.id, fator: '1' })}>{a.produto.nome}</button>
            ))}
          </p>
        )}
              {l.acao === 'vincular' && (
                <div className="space-y-2">
                  <ProdutoPicker produtos={produtos} valor={l.produtoId} onChange={(pid) => setLinha(i, { produtoId: pid })} />
                  {it.sugestao && l.produtoId === it.sugestao.produto.id && <p className="text-xs text-green-700">Sugestão automática: {ORIGEM[it.sugestao.origem]}.</p>}
                  {it.sugestao && l.produtoId !== it.sugestao.produto.id && <button type="button" className="text-xs text-primary hover:underline" onClick={() => setLinha(i, { produtoId: it.sugestao!.produto.id, fator: String(it.sugestao!.fator) })}>Voltar à sugestão: {it.sugestao.produto.nome}</button>}
                </div>
              )}
              {l.acao === 'criar' && (
                <div className="grid sm:grid-cols-3 gap-2">
                  <label className="sm:col-span-2 text-xs text-gray-500">Nome do produto
                    <input className={`${campo} mt-0.5`} value={l.nomeNovo} onChange={(e) => setLinha(i, { nomeNovo: e.target.value })} />
                  </label>
                  <label className="text-xs text-gray-500">Código interno (opcional)
                    <input className={`${campo} mt-0.5`} value={l.codigoNovo} onChange={(e) => setLinha(i, { codigoNovo: e.target.value })} />
                  </label>
                </div>
              )}

              {l.acao !== 'ignorar' && (
                <div className="grid sm:grid-cols-4 gap-2 text-xs text-gray-500">
                  <label>1 {it.unidade} da nota = quantas unid. de estoque{prod ? ` (${prod.unidade})` : ''}?
                    <input aria-label={`Conversão do item ${it.indice}`} inputMode="decimal" className={`${campo} mt-0.5`} value={l.fator} onChange={(e) => setLinha(i, { fator: e.target.value })} />
                  </label>
                  <label>Entra no estoque
                    <input readOnly className={`${campo} mt-0.5 bg-surface`} value={`${qtd.toLocaleString('pt-BR', { maximumFractionDigits: 3 })}${prod ? ` ${prod.unidade}` : ''}`} />
                  </label>
                  <label>Custo unitário (R$)
                    <input aria-label={`Custo do item ${it.indice}`} inputMode="decimal" className={`${campo} mt-0.5`} placeholder={String(custo).replace('.', ',')} value={l.custo} onChange={(e) => setLinha(i, { custo: e.target.value })} />
                  </label>
                  <label>Preço de venda (R$)
                    <input aria-label={`Preço de venda do item ${it.indice}`} inputMode="decimal" className={`${campo} mt-0.5`} placeholder={l.acao === 'vincular' ? (prod ? `atual ${String(prod.precoVenda).replace('.', ',')}` : 'manter') : (vendaSugerida ? `sugerido ${String(vendaSugerida).replace('.', ',')}` : '0')} value={l.venda} onChange={(e) => setLinha(i, { venda: e.target.value })} />
                  </label>
                </div>
              )}
              {l.acao !== 'ignorar' && fator <= 0 && <p className="text-xs text-red-600">Informe a conversão de unidade.</p>}
            </div>
          )
        })}
      </section>

      <section className="bg-white border border-border rounded-xl p-4 space-y-3">
        <h2 className="font-semibold text-gray-900">Pagamento</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          {([['prazo', 'A prazo (gera contas a pagar)'], ['avista', 'À vista (já pago)'], ['nenhum', 'Não lançar no financeiro']] as const).map(([v, r]) => (
            <label key={v} className="inline-flex items-center gap-2"><input type="radio" name="forma" checked={forma === v} onChange={() => setForma(v)} /> {r}</label>
          ))}
        </div>
        {forma === 'prazo' && (
          <div className="space-y-2">
            {parcelas.map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-500 w-16">Parcela {i + 1}</span>
                <input type="date" aria-label={`Vencimento da parcela ${i + 1}`} className={`${campo} w-auto`} value={p.vencimento} onChange={(e) => setParcelas((ps) => ps.map((x, k) => (k === i ? { ...x, vencimento: e.target.value } : x)))} />
                <input inputMode="decimal" aria-label={`Valor da parcela ${i + 1}`} className={`${campo} w-32`} value={p.valor} onChange={(e) => setParcelas((ps) => ps.map((x, k) => (k === i ? { ...x, valor: e.target.value } : x)))} />
                {parcelas.length > 1 && <button type="button" className="text-xs text-red-600" onClick={() => setParcelas((ps) => ps.filter((_, k) => k !== i))}>Remover</button>}
              </div>
            ))}
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => setParcelas((ps) => [...ps, { vencimento: hoje, valor: '0' }])}>+ Adicionar parcela</button>
            <p className={`text-xs ${divergencia ? 'text-amber-700' : 'text-gray-500'}`}>Soma das parcelas: {brl(somaParcelas)} · valor da nota: {brl(d.nota.valorTotal)}{divergencia ? ' — confira, os valores não batem.' : ''}</p>
          </div>
        )}
        {forma === 'avista' && <p className="text-xs text-gray-500">Gera uma conta a pagar de {brl(d.nota.valorTotal)} já baixada na conta padrão, com data de hoje.</p>}
      </section>

      {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      <div className="flex items-center justify-end gap-3">
        <button type="button" onClick={() => router.push('/notas-compra')} className="px-4 py-2 text-sm border border-border rounded-lg bg-white hover:bg-surface">Cancelar</button>
        <button type="button" disabled={pendente} onClick={enviar} className="px-5 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 disabled:opacity-60">{pendente ? 'Gerando…' : 'Gerar compra'}</button>
      </div>
    </div>
  )
}
