'use client'
import { useState, useTransition } from 'react'
import { ArrowLeftRight, Landmark, Layers, Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { brl, dataBr, GRUPOS_DRE, hojeIso, TIPO_CONTA_LABEL, type Categoria, type CentroCusto, type Conta, type Transferencia } from '@/lib/financeiro'
import { excluirTransferencia, salvarCategoria, salvarCentro, salvarConta, transferirEntreContas } from '../actions'

export function ContasClient({ contas, categorias, centros, transferencias }: { contas: Conta[]; categorias: Categoria[]; centros: CentroCusto[]; transferencias: Transferencia[] }) {
  const [conta, setConta] = useState<Conta | 'nova' | null>(null)
  const [cat, setCat] = useState<{ editar?: Categoria; tipo: 'receita' | 'despesa' } | null>(null)
  const [centro, setCentro] = useState<CentroCusto | 'novo' | null>(null)
  const [transf, setTransf] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()

  function alternar(fn: () => Promise<{ ok: boolean; erro?: string }>) {
    setErro(null)
    iniciar(async () => { const r = await fn(); if (!r.ok) setErro(r.erro ?? 'Não foi possível concluir') })
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <section aria-labelledby="t-contas" className="bg-white rounded-xl border border-border p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 id="t-contas" className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Landmark size={15} aria-hidden /> Contas (caixa e bancos)</h2>
          <div className="flex items-center gap-3">
            {contas.filter((c) => c.ativa).length > 1 && <button type="button" onClick={() => setTransf(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"><ArrowLeftRight size={13} /> Transferir</button>}
            <button type="button" onClick={() => setConta('nova')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"><Plus size={13} /> Nova conta</button>
          </div>
        </div>
        <ul className="divide-y divide-border">
          {contas.map((c) => (
            <li key={c.id} className={`flex items-center gap-3 py-3 ${c.ativa ? '' : 'opacity-60'}`}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">{c.nome}{!c.ativa && <span className="ml-2 text-[11px] text-gray-500">(inativa)</span>}</p>
                <p className="text-xs text-gray-500">{TIPO_CONTA_LABEL[c.tipo] ?? c.tipo} · saldo inicial {brl(c.saldoInicial)}</p>
              </div>
              <span className={`text-sm font-semibold ${c.saldoAtual < 0 ? 'text-red-700' : 'text-gray-900'}`}>{brl(c.saldoAtual)}</span>
              <button type="button" onClick={() => setConta(c)} aria-label={`Editar conta ${c.nome}`} className="p-1.5 text-gray-500 hover:text-primary rounded-md hover:bg-surface"><Pencil size={14} /></button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-gray-500 mt-3">O saldo atual é o saldo inicial mais o que foi recebido, menos o que foi pago, mais as transferências recebidas e menos as enviadas.</p>
        {transferencias.length > 0 && (
          <div className="mt-4 pt-3 border-t border-border">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Últimas transferências</h3>
            <ul className="divide-y divide-border">
              {transferencias.slice(0, 6).map((t) => (
                <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1 min-w-0 text-gray-800">{t.origem.nome} → {t.destino.nome}<span className="block text-xs text-gray-500">{dataBr(t.data)}{t.descricao ? ` · ${t.descricao}` : ''}</span></span>
                  <span className="font-semibold">{brl(t.valor)}</span>
                  <button type="button" disabled={pendente} aria-label="Desfazer transferência" title="Desfazer" onClick={() => confirm('Desfazer esta transferência? Os saldos voltam ao que eram.') && alternar(() => excluirTransferencia(t.id))} className="p-1.5 text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section aria-labelledby="t-cat" className="bg-white rounded-xl border border-border p-5">
        <h2 id="t-cat" className="text-sm font-semibold text-gray-900 flex items-center gap-2 mb-3"><Tags size={15} aria-hidden /> Categorias</h2>
        {(['receita', 'despesa'] as const).map((tipo) => (
          <div key={tipo} className="mb-4 last:mb-0">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{tipo === 'receita' ? 'Receitas' : 'Despesas'}</h3>
              <button type="button" onClick={() => setCat({ tipo })} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"><Plus size={12} /> Nova</button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {ordenarArvore(categorias.filter((c) => c.tipo === tipo)).map((c) => (
                <li key={c.id} className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full border text-xs ${c.parentId ? 'ml-4' : ''} ${c.ativa ? 'border-border text-gray-800' : 'border-dashed border-gray-300 text-gray-400 line-through'}`}>
                  {c.parentId && <span className="text-gray-400" aria-hidden>↳</span>}{c.nome}
                  {c.grupoDre && !c.parentId && <span className="text-[10px] text-gray-400" title="Onde aparece no DRE">· {GRUPOS_DRE[c.grupoDre]?.replace(/^\([+–]\)\s*/, '') ?? c.grupoDre}</span>}
                  <button type="button" onClick={() => setCat({ editar: c, tipo })} aria-label={`Renomear ${c.nome}`} className="p-1 text-gray-400 hover:text-primary"><Pencil size={11} /></button>
                  <button type="button" disabled={pendente} onClick={() => alternar(() => salvarCategoria(c.id, { ativa: !c.ativa }))} className="px-1.5 text-[11px] text-gray-500 hover:text-gray-900">{c.ativa ? 'ocultar' : 'reativar'}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {erro && <p role="alert" className="text-sm text-red-700 mt-3">{erro}</p>}
      </section>

      <section aria-labelledby="t-cc" className="bg-white rounded-xl border border-border p-5 lg:col-span-2">
        <div className="flex items-center justify-between mb-2">
          <h2 id="t-cc" className="text-sm font-semibold text-gray-900 flex items-center gap-2"><Layers size={15} aria-hidden /> Centros de custo</h2>
          <button type="button" onClick={() => setCentro('novo')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"><Plus size={13} /> Novo</button>
        </div>
        <p className="text-xs text-gray-500 mb-3">Opcional. Marque em cada conta a pagar/receber de onde o dinheiro vem ou vai (ex.: “Obra Cliente X”, “Frota”, “Administrativo”) e filtre o DRE por ele.</p>
        {centros.length === 0 ? <p className="text-sm text-gray-500">Nenhum centro de custo criado.</p> : (
          <ul className="flex flex-wrap gap-1.5">
            {centros.map((c) => (
              <li key={c.id} className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full border text-xs ${c.ativo ? 'border-border text-gray-800' : 'border-dashed border-gray-300 text-gray-400 line-through'}`}>
                {c.nome}
                <button type="button" onClick={() => setCentro(c)} aria-label={`Renomear ${c.nome}`} className="p-1 text-gray-400 hover:text-primary"><Pencil size={11} /></button>
                <button type="button" disabled={pendente} onClick={() => alternar(() => salvarCentro(c.id, { ativo: !c.ativo }))} className="px-1.5 text-[11px] text-gray-500 hover:text-gray-900">{c.ativo ? 'ocultar' : 'reativar'}</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {centro && <FormCentro editar={centro === 'novo' ? undefined : centro} onFechar={() => setCentro(null)} />}
      {transf && <FormTransferencia contas={contas.filter((c) => c.ativa)} onFechar={() => setTransf(false)} />}
      {conta && <FormConta conta={conta === 'nova' ? null : conta} onFechar={() => setConta(null)} />}
      {cat && <FormCategoria editar={cat.editar} tipo={cat.tipo} todas={categorias} onFechar={() => setCat(null)} />}
    </div>
  )
}

function FormConta({ conta, onFechar }: { conta: Conta | null; onFechar: () => void }) {
  const [nome, setNome] = useState(conta?.nome ?? '')
  const [tipo, setTipo] = useState(conta?.tipo ?? 'banco')
  const [saldo, setSaldo] = useState(String(conta?.saldoInicial ?? 0))
  const [ativa, setAtiva] = useState(conta?.ativa ?? true)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const v = parseFloat(saldo.replace(',', '.')) || 0
    iniciar(async () => {
      const r = await salvarConta(conta?.id ?? null, { nome, tipo, saldoInicial: v, ...(conta ? { ativa } : {}) })
      if (!r.ok) { setErro(r.erro); return }
      onFechar()
    })
  }
  return (
    <Modal titulo={conta ? 'Editar conta' : 'Nova conta'} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Nome *"><input required minLength={2} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} placeholder="Ex.: Banco do Brasil, Caixa da loja" /></Campo>
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Tipo"><select value={tipo} onChange={(e) => setTipo(e.target.value)} className={inputCls}>{Object.entries(TIPO_CONTA_LABEL).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo>
          <Campo rotulo="Saldo inicial" dica="Quanto havia na conta quando você começou a usar o Orbitalis."><input inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} className={inputCls} /></Campo>
        </div>
        {conta && <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Conta ativa</label>}
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex justify-end gap-3"><button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </Modal>
  )
}

function FormCategoria({ editar, tipo, todas, onFechar }: { editar?: Categoria; tipo: 'receita' | 'despesa'; todas: Categoria[]; onFechar: () => void }) {
  const [nome, setNome] = useState(editar?.nome ?? '')
  const [parentId, setParentId] = useState(editar?.parentId ?? '')
  const [grupoDre, setGrupoDre] = useState(editar?.grupoDre ?? '')
  const maes = todas.filter((c) => c.tipo === tipo && !c.parentId && c.id !== editar?.id && !todas.some((f) => f.parentId === editar?.id))
  const grupos = Object.entries(GRUPOS_DRE).filter(([k]) => (tipo === 'receita' ? ['receita_bruta', 'outras_receitas'] : ['deducoes', 'custo', 'despesa_operacional', 'despesa_financeira', 'outras_despesas']).includes(k))
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    iniciar(async () => {
      const r = await salvarCategoria(editar?.id ?? null, { nome, ...(editar ? {} : { tipo }), parentId: parentId || null, grupoDre: parentId ? null : grupoDre || null })
      if (!r.ok) { setErro(r.erro); return }
      onFechar()
    })
  }
  return (
    <Modal titulo={editar ? 'Renomear categoria' : `Nova categoria de ${tipo === 'receita' ? 'receita' : 'despesa'}`} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Nome *"><input required minLength={2} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} /></Campo>
        <Campo rotulo="Subcategoria de" dica="Opcional. Agrupa categorias parecidas (ex.: “Combustível” dentro de “Frota”)."><select value={parentId} onChange={(e) => setParentId(e.target.value)} className={inputCls}><option value="">Nenhuma (categoria de topo)</option>{maes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
        {!parentId && <Campo rotulo="Aparece no DRE como" dica="Define em que linha do demonstrativo de resultado esta categoria entra."><select value={grupoDre} onChange={(e) => setGrupoDre(e.target.value)} className={inputCls}><option value="">{tipo === 'receita' ? 'Receita bruta (padrão)' : 'Despesa operacional (padrão)'}</option>{grupos.map(([k, r]) => <option key={k} value={k}>{r.replace(/^\([+–]\)\s*/, '')}</option>)}</select></Campo>}
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex justify-end gap-3"><button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </Modal>
  )
}

/** Mães seguidas das suas filhas. */
function ordenarArvore(lista: Categoria[]) {
  const topo = lista.filter((c) => !c.parentId || !lista.some((m) => m.id === c.parentId))
  return topo.flatMap((m) => [m, ...lista.filter((f) => f.parentId === m.id)])
}

function FormCentro({ editar, onFechar }: { editar?: CentroCusto; onFechar: () => void }) {
  const [nome, setNome] = useState(editar?.nome ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    iniciar(async () => { const r = await salvarCentro(editar?.id ?? null, { nome }); if (!r.ok) { setErro(r.erro); return } onFechar() })
  }
  return (
    <Modal titulo={editar ? 'Renomear centro de custo' : 'Novo centro de custo'} onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <Campo rotulo="Nome *"><input required minLength={2} maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} className={inputCls} /></Campo>
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex justify-end gap-3"><button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Salvando…' : 'Salvar'}</button></div>
      </form>
    </Modal>
  )
}

function FormTransferencia({ contas, onFechar }: { contas: Conta[]; onFechar: () => void }) {
  const [origem, setOrigem] = useState(contas[0]?.id ?? '')
  const [destino, setDestino] = useState(contas[1]?.id ?? '')
  const [valor, setValor] = useState('')
  const [data, setData] = useState(hojeIso())
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const v = parseFloat(valor.replace(',', '.'))
    if (!(v > 0)) { setErro('Informe um valor maior que zero'); return }
    if (origem === destino) { setErro('Escolha duas contas diferentes'); return }
    iniciar(async () => {
      const r = await transferirEntreContas({ contaOrigemId: origem, contaDestinoId: destino, valor: v, data, descricao: descricao || undefined })
      if (!r.ok) { setErro(r.erro); return }
      onFechar()
    })
  }
  return (
    <Modal titulo="Transferir entre contas" onFechar={onFechar}>
      <form onSubmit={salvar} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Sai de"><select value={origem} onChange={(e) => setOrigem(e.target.value)} className={inputCls}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome} ({brl(c.saldoAtual)})</option>)}</select></Campo>
          <Campo rotulo="Entra em"><select value={destino} onChange={(e) => setDestino(e.target.value)} className={inputCls}>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Campo rotulo="Valor *"><input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} className={inputCls} placeholder="0,00" /></Campo>
          <Campo rotulo="Data"><input type="date" max={hojeIso()} value={data} onChange={(e) => setData(e.target.value)} className={inputCls} /></Campo>
        </div>
        <Campo rotulo="Descrição"><input value={descricao} maxLength={255} onChange={(e) => setDescricao(e.target.value)} className={inputCls} placeholder="Ex.: Depósito do caixa no banco" /></Campo>
        <p className="text-xs text-gray-500">Não conta como receita nem despesa: só move o dinheiro de uma conta para outra.</p>
        {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
        <div className="flex justify-end gap-3"><button type="button" onClick={onFechar} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Transferindo…' : 'Transferir'}</button></div>
      </form>
    </Modal>
  )
}
