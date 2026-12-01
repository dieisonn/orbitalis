'use client'
import { useState, useTransition } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { brl, dataBr, FORMAS_PAGAMENTO, hojeIso, type Categoria, type CentroCusto, type Conta } from '@/lib/financeiro'
import { alternarFixa, excluirFixa, salvarFixa, type DadosFixa } from './actions'

export type Fixa = {
  id: string; tipo: 'receber' | 'pagar'; descricao: string; valor: number; frequencia: 'semanal' | 'mensal' | 'anual'; inicio: string; fim: string | null
  categoriaId: string | null; contaId: string | null; centroCustoId: string | null; clienteId: string | null; fornecedorId: string | null; formaPagamento: string | null; ativo: boolean
}
type Opt = { id: string; nome: string }
const FREQ = { semanal: 'Toda semana', mensal: 'Todo mês', anual: 'Todo ano' } as const
const VAZIO = { tipo: 'pagar' as 'receber' | 'pagar', descricao: '', valor: '', frequencia: 'mensal' as keyof typeof FREQ, inicio: hojeIso(), fim: '', categoriaId: '', contaId: '', centroCustoId: '', parceiroId: '', formaPagamento: '' }

export function FixasClient({ fixas, contas, categorias, centros, clientes, fornecedores }: { fixas: Fixa[]; contas: Conta[]; categorias: Categoria[]; centros: CentroCusto[]; clientes: Opt[]; fornecedores: Opt[] }) {
  const [modal, setModal] = useState<{ id: string | null } | null>(null)
  const [f, setF] = useState(VAZIO)
  const [erro, setErro] = useState<string | null>(null)
  const [pend, iniciar] = useTransition()
  const set = <K extends keyof typeof VAZIO>(k: K, v: (typeof VAZIO)[K]) => setF((x) => ({ ...x, [k]: v }))

  function abrir(r?: Fixa) {
    setErro(null)
    setF(r ? { tipo: r.tipo, descricao: r.descricao, valor: String(r.valor), frequencia: r.frequencia, inicio: r.inicio, fim: r.fim ?? '', categoriaId: r.categoriaId ?? '', contaId: r.contaId ?? '', centroCustoId: r.centroCustoId ?? '', parceiroId: (r.tipo === 'pagar' ? r.fornecedorId : r.clienteId) ?? '', formaPagamento: r.formaPagamento ?? '' } : VAZIO)
    setModal({ id: r?.id ?? null })
  }
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    const valor = parseFloat(f.valor.replace(',', '.'))
    if (!(valor > 0)) { setErro('Informe um valor maior que zero'); return }
    const d: DadosFixa = {
      tipo: f.tipo, descricao: f.descricao, valor, frequencia: f.frequencia, inicio: f.inicio, fim: f.fim || null,
      categoriaId: f.categoriaId || null, contaId: f.contaId || null, centroCustoId: f.centroCustoId || null, formaPagamento: f.formaPagamento || null,
      clienteId: f.tipo === 'receber' ? f.parceiroId || null : null, fornecedorId: f.tipo === 'pagar' ? f.parceiroId || null : null,
    }
    iniciar(async () => { const r = await salvarFixa(modal!.id, d); if (!r.ok) { setErro(r.erro); return } setModal(null) })
  }
  const acao = (fn: () => Promise<{ ok: boolean; erro?: string }>) => iniciar(async () => { const r = await fn(); if (!r.ok) alert(r.erro) })
  const cats = categorias.filter((c) => c.tipo === (f.tipo === 'pagar' ? 'despesa' : 'receita'))
  const parceiros = f.tipo === 'pagar' ? fornecedores : clientes

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-2xl">Aluguel, assinaturas, mensalidades: cadastre uma vez e o lançamento aparece sozinho em <strong>A pagar</strong> ou <strong>A receber</strong>, com até 35 dias de antecedência. Alterar a regra vale para os próximos lançamentos; os já gerados continuam como estão.</p>
        <button type="button" onClick={() => abrir()} className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90"><Plus size={15} /> Nova conta fixa</button>
      </div>
      <div className="bg-white border border-border rounded-xl overflow-x-auto">
        {fixas.length === 0 ? <p className="px-5 py-12 text-center text-sm text-gray-500">Nenhuma conta fixa cadastrada.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-surface text-xs font-semibold text-gray-500 uppercase tracking-wide"><th className="text-left px-4 py-3">Descrição</th><th className="text-left px-4 py-3">Tipo</th><th className="text-left px-4 py-3 hidden md:table-cell">Repete</th><th className="text-left px-4 py-3 hidden md:table-cell">Desde</th><th className="text-right px-4 py-3">Valor</th><th className="px-4 py-3"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody className="divide-y divide-border">
              {fixas.map((r) => (
                <tr key={r.id} className={r.ativo ? '' : 'opacity-60'}>
                  <td className="px-4 py-3 font-medium text-gray-900">{r.descricao}{!r.ativo && <span className="ml-2 text-[11px] text-gray-500">(pausada)</span>}</td>
                  <td className="px-4 py-3"><span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${r.tipo === 'pagar' ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700'}`}>{r.tipo === 'pagar' ? 'A pagar' : 'A receber'}</span></td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{FREQ[r.frequencia]}{r.fim ? ` · até ${dataBr(r.fim)}` : ''}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{dataBr(r.inicio)}</td>
                  <td className="px-4 py-3 text-right font-semibold text-gray-900">{brl(r.valor)}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1">
                    <button type="button" onClick={() => abrir(r)} aria-label={`Editar ${r.descricao}`} className="p-1.5 text-gray-500 hover:text-primary rounded-md hover:bg-surface"><Pencil size={15} /></button>
                    <button type="button" disabled={pend} onClick={() => acao(() => alternarFixa(r.id, !r.ativo))} className="px-2 text-xs text-gray-600 hover:text-gray-900">{r.ativo ? 'Pausar' : 'Retomar'}</button>
                    <button type="button" disabled={pend} onClick={() => confirm(`Excluir "${r.descricao}"? Os lançamentos já gerados continuam.`) && acao(() => excluirFixa(r.id))} aria-label={`Excluir ${r.descricao}`} className="p-1.5 text-gray-500 hover:text-red-600 rounded-md hover:bg-red-50"><Trash2 size={15} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {modal && (
        <Modal titulo={modal.id ? 'Editar conta fixa' : 'Nova conta fixa'} onFechar={() => setModal(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Campo rotulo="Tipo"><select value={f.tipo} onChange={(e) => { set('tipo', e.target.value as 'receber' | 'pagar'); set('categoriaId', ''); set('parceiroId', '') }} className={inputCls}><option value="pagar">A pagar</option><option value="receber">A receber</option></select></Campo>
              <Campo rotulo="Repete"><select value={f.frequencia} onChange={(e) => set('frequencia', e.target.value as keyof typeof FREQ)} className={inputCls}>{Object.entries(FREQ).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo>
            </div>
            <Campo rotulo="Descrição *"><input required maxLength={255} value={f.descricao} onChange={(e) => set('descricao', e.target.value)} className={inputCls} /></Campo>
            <div className="grid grid-cols-3 gap-4">
              <Campo rotulo="Valor *"><input required inputMode="decimal" value={f.valor} onChange={(e) => set('valor', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="Primeiro vencimento *"><input required type="date" value={f.inicio} onChange={(e) => set('inicio', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="Até (opcional)"><input type="date" value={f.fim} onChange={(e) => set('fim', e.target.value)} className={inputCls} /></Campo>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Campo rotulo={f.tipo === 'pagar' ? 'Fornecedor' : 'Cliente'}><select value={f.parceiroId} onChange={(e) => set('parceiroId', e.target.value)} className={inputCls}><option value="">—</option>{parceiros.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
              <Campo rotulo="Categoria"><select value={f.categoriaId} onChange={(e) => set('categoriaId', e.target.value)} className={inputCls}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
              <Campo rotulo="Conta"><select value={f.contaId} onChange={(e) => set('contaId', e.target.value)} className={inputCls}><option value="">—</option>{contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
              <Campo rotulo="Centro de custo"><select value={f.centroCustoId} onChange={(e) => set('centroCustoId', e.target.value)} className={inputCls}><option value="">—</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></Campo>
              <Campo rotulo="Forma de pagamento"><select value={f.formaPagamento} onChange={(e) => set('formaPagamento', e.target.value)} className={inputCls}><option value="">—</option>{Object.entries(FORMAS_PAGAMENTO).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo>
            </div>
            {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
              <button disabled={pend} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pend ? 'Salvando…' : 'Salvar'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
