'use client'
import { useState, useTransition } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Modal, Campo, inputCls } from '@/components/ui/modal'
import { formatarDocumento } from '@/lib/suprimentos'
import type { Transportadora } from '@/lib/compras'
import { alternarTransportadora, excluirTransportadora, salvarTransportadora, type DadosTransportadora } from './actions'

const VAZIO: DadosTransportadora = { nome: '', cpfCnpj: '', inscricaoEstadual: '', telefone: '', email: '', placa: '', ufPlaca: '', observacoes: '' }

export function TransportadorasClient({ itens }: { itens: Transportadora[] }) {
  const [modal, setModal] = useState<{ id: string | null } | null>(null)
  const [form, setForm] = useState<DadosTransportadora>(VAZIO)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const set = (k: keyof DadosTransportadora, v: string) => setForm((f) => ({ ...f, [k]: v }))

  function abrir(t?: Transportadora) {
    setErro(null)
    setForm(t ? { nome: t.nome, cpfCnpj: formatarDocumento(t.cpfCnpj), inscricaoEstadual: t.inscricaoEstadual ?? '', telefone: t.telefone ?? '', email: t.email ?? '', placa: t.placa ?? '', ufPlaca: t.ufPlaca ?? '', observacoes: t.observacoes ?? '' } : VAZIO)
    setModal({ id: t?.id ?? null })
  }
  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null)
    iniciar(async () => { const r = await salvarTransportadora(modal!.id, form); if (!r.ok) { setErro(r.erro); return } setModal(null) })
  }
  function acao(fn: () => Promise<{ ok: boolean; erro?: string }>) { iniciar(async () => { const r = await fn(); if (!r.ok) alert(r.erro) }) }

  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button type="button" onClick={() => abrir()} className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90"><Plus size={15} /> Nova transportadora</button></div>
      <div className="bg-white border border-border rounded-xl overflow-x-auto">
        {itens.length === 0 ? <p className="px-5 py-12 text-center text-sm text-gray-500">Nenhuma transportadora cadastrada.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border bg-surface text-xs font-semibold text-gray-500 uppercase tracking-wide"><th className="text-left px-4 py-3">Nome</th><th className="text-left px-4 py-3 hidden md:table-cell">CNPJ/CPF</th><th className="text-left px-4 py-3 hidden md:table-cell">Contato</th><th className="text-left px-4 py-3 hidden lg:table-cell">Placa</th><th className="px-4 py-3"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody className="divide-y divide-border">
              {itens.map((t) => (
                <tr key={t.id} className={t.ativo ? '' : 'opacity-60'}>
                  <td className="px-4 py-3 font-medium text-gray-900">{t.nome}{!t.ativo && <span className="ml-2 text-[11px] text-gray-500">(inativa)</span>}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{formatarDocumento(t.cpfCnpj) || '—'}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-gray-600">{[t.telefone, t.email].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="px-4 py-3 hidden lg:table-cell text-gray-600">{t.placa ? `${t.placa}${t.ufPlaca ? `/${t.ufPlaca}` : ''}` : '—'}</td>
                  <td className="px-4 py-3"><div className="flex justify-end gap-1">
                    <button type="button" onClick={() => abrir(t)} aria-label={`Editar ${t.nome}`} className="p-1.5 text-gray-500 hover:text-primary rounded-md hover:bg-surface"><Pencil size={15} /></button>
                    <button type="button" disabled={pendente} onClick={() => acao(() => alternarTransportadora(t.id, !t.ativo))} className="px-2 text-xs text-gray-600 hover:text-gray-900">{t.ativo ? 'Desativar' : 'Reativar'}</button>
                    <button type="button" disabled={pendente} onClick={() => confirm(`Excluir ${t.nome}?`) && acao(() => excluirTransportadora(t.id))} aria-label={`Excluir ${t.nome}`} className="p-1.5 text-gray-500 hover:text-red-600 rounded-md hover:bg-red-50"><Trash2 size={15} /></button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {modal && (
        <Modal titulo={modal.id ? 'Editar transportadora' : 'Nova transportadora'} onFechar={() => setModal(null)}>
          <form onSubmit={salvar} className="space-y-4">
            <Campo rotulo="Nome *"><input required minLength={2} maxLength={255} value={form.nome} onChange={(e) => set('nome', e.target.value)} className={inputCls} /></Campo>
            <div className="grid grid-cols-2 gap-4">
              <Campo rotulo="CNPJ / CPF"><input value={form.cpfCnpj} onChange={(e) => set('cpfCnpj', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="Inscrição estadual"><input value={form.inscricaoEstadual} onChange={(e) => set('inscricaoEstadual', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="Telefone"><input value={form.telefone} onChange={(e) => set('telefone', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="E-mail"><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="Placa do veículo"><input value={form.placa} maxLength={10} onChange={(e) => set('placa', e.target.value)} className={inputCls} /></Campo>
              <Campo rotulo="UF da placa"><input value={form.ufPlaca} maxLength={2} onChange={(e) => set('ufPlaca', e.target.value.toUpperCase())} className={inputCls} /></Campo>
            </div>
            <Campo rotulo="Observações"><textarea rows={2} value={form.observacoes} onChange={(e) => set('observacoes', e.target.value)} className={`${inputCls} resize-none`} /></Campo>
            {erro && <p role="alert" className="text-sm text-red-700">{erro}</p>}
            <div className="flex justify-end gap-3"><button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
              <button disabled={pendente} className="px-5 py-2 bg-action text-white text-sm font-medium rounded-lg disabled:opacity-50">{pendente ? 'Salvando…' : 'Salvar'}</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
