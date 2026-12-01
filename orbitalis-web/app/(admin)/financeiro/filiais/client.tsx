'use client'
import { useState, useTransition } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import type { Filial } from '@/lib/financeiro'
import { alternarFilial, excluirFilial, salvarFilial, type DadosFilial } from './actions'

const VAZIO: DadosFilial = { nome: '', cnpj: '', cidade: '', uf: '' }

export function FiliaisClient({ filiais }: { filiais: Filial[] }) {
  const [modal, setModal] = useState<{ id: string | null } | null>(null)
  const [f, setF] = useState(VAZIO)
  const [erro, setErro] = useState<string | null>(null)
  const [pend, iniciar] = useTransition()
  const abrir = (x?: Filial) => { setErro(null); setF(x ? { nome: x.nome, cnpj: x.cnpj ?? '', cidade: x.cidade ?? '', uf: x.uf ?? '' } : VAZIO); setModal({ id: x?.id ?? null }) }
  const acao = (fn: () => Promise<{ ok: boolean; erro?: string }>) => iniciar(async () => { const r = await fn(); if (!r.ok) alert(r.erro) })
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    iniciar(async () => { const r = await salvarFilial(modal!.id, f); if (!r.ok) { setErro(r.erro); return } setModal(null) })
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-gray-500 max-w-2xl">Unidades da empresa. Servem para <strong>filtrar</strong> contas a pagar, a receber e o resultado (DRE) por filial; não separam os dados entre elas.</p>
        <button type="button" onClick={() => abrir()} className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90"><Plus size={15} /> Nova filial</button>
      </div>
      <div className="bg-white border border-border rounded-xl overflow-x-auto">
        {filiais.length === 0 ? <p className="px-5 py-12 text-center text-sm text-gray-500">Nenhuma filial cadastrada.</p> : (
          <ul className="divide-y divide-border">
            {filiais.map((x) => (
              <li key={x.id} className={`px-5 py-3 flex items-center justify-between gap-3 text-sm ${x.ativo ? '' : 'opacity-60'}`}>
                <span className="text-gray-900 font-medium">{x.nome}{!x.ativo && <span className="ml-2 text-[11px] text-gray-500">(inativa)</span>}<span className="block text-xs font-normal text-gray-500">{[x.cidade && `${x.cidade}${x.uf ? `/${x.uf}` : ''}`, x.cnpj].filter(Boolean).join(' · ')}</span></span>
                <span className="flex gap-1">
                  <button type="button" onClick={() => abrir(x)} aria-label={`Editar ${x.nome}`} className="p-1.5 text-gray-500 hover:text-primary rounded-md hover:bg-surface"><Pencil size={15} /></button>
                  <button type="button" disabled={pend} onClick={() => acao(() => alternarFilial(x.id, !x.ativo))} className="px-2 text-xs text-gray-600 hover:text-gray-900">{x.ativo ? 'Desativar' : 'Reativar'}</button>
                  <button type="button" disabled={pend} onClick={() => confirm(`Excluir ${x.nome}?`) && acao(() => excluirFilial(x.id))} aria-label={`Excluir ${x.nome}`} className="p-1.5 text-gray-500 hover:text-red-600 rounded-md hover:bg-red-50"><Trash2 size={15} /></button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {modal && (
        <Modal titulo={modal.id ? 'Editar filial' : 'Nova filial'} onFechar={() => setModal(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <Campo rotulo="Nome *"><input required minLength={2} maxLength={120} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} className={inputCls} /></Campo>
            <div className="grid grid-cols-2 gap-4">
              <Campo rotulo="CNPJ (só números)"><input value={f.cnpj} maxLength={14} onChange={(e) => setF({ ...f, cnpj: e.target.value.replace(/\D/g, '') })} className={inputCls} /></Campo>
              <Campo rotulo="Cidade"><input value={f.cidade} maxLength={80} onChange={(e) => setF({ ...f, cidade: e.target.value })} className={inputCls} /></Campo>
              <Campo rotulo="UF"><input value={f.uf} maxLength={2} onChange={(e) => setF({ ...f, uf: e.target.value.toUpperCase() })} className={inputCls} /></Campo>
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
