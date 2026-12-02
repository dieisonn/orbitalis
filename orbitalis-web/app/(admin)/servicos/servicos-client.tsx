'use client'

import { useState, useTransition } from 'react'
import { textoSobre } from '@/lib/cor'
import { Plus, Pencil, Trash2, Lock, Loader2 } from 'lucide-react'
import type { ChecklistResumo, TipoServico } from './page'
import { ThOrdenavel, useOrdemUrl } from '@/components/ui/th-ordenavel'
import { ordenarLista, type Ordem } from '@/lib/ordenacao'

type FormData = {
  sigla: string
  nome: string
  corHex: string
  horas: string
  minutos: string
  valorPadrao: string
  entraNoRelatorio: boolean
  ehVisita: boolean
  checklistId: string
}

const EMPTY: FormData = { sigla: '', nome: '', corHex: '#0B8043', horas: '1', minutos: '0', valorPadrao: '', entraNoRelatorio: true, ehVisita: false, checklistId: '' }

// Paleta pronta (a mesma da agenda): clicar escolhe a cor sem digitar código
const CORES = ['#039BE5', '#0B8043', '#33B679', '#F6BF26', '#F4511E', '#D50000', '#E67C73', '#8E24AA', '#3F51B5', '#616161']

/** Checklist ligado ao tipo (o que a O.S. usa no modo Automático). */
function checklistPadraoDe(lista: ChecklistResumo[], tipoId: string) {
  return lista.find((m) => m.tipoServicoId === tipoId) ?? null
}

function duracaoLegivel(min: number): string {
  const h = Math.floor(min / 60), m = min % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

async function apiCall(method: string, path: string, body?: object) {
  const res = await fetch(`/api/tipos-servico-proxy?path=${encodeURIComponent(path)}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.message ?? `Erro ${res.status}`)
  }
  return res.json().catch(() => null)
}

const PADRAO_ORDEM: Ordem = { ordem: '', dir: 'asc' }
const CAMPOS_TIPO = {
  sigla: (t: TipoServico) => t.sigla,
  nome: (t: TipoServico) => t.nome,
  duracao: (t: TipoServico) => t.duracaoMinutos,
  valor: (t: TipoServico) => t.valorPadrao,
  relatorio: (t: TipoServico) => t.entraNoRelatorio,
}
const CAMPOS_ORDEM = Object.keys(CAMPOS_TIPO)

export function ServicosClient({ tipos: inicial, checklists: checklistsInicial }: { tipos: TipoServico[]; checklists: ChecklistResumo[] }) {
  const [tipos, setTipos] = useState<TipoServico[]>(inicial)
  const [checklists, setChecklists] = useState<ChecklistResumo[]>(checklistsInicial)
  const [isPending, startTransition] = useTransition()
  const [modal, setModal] = useState<'novo' | 'editar' | null>(null)
  const [editando, setEditando] = useState<TipoServico | null>(null)
  const [form, setForm] = useState<FormData>(EMPTY)
  const [error, setError] = useState<string | null>(null)

  function abrirNovo() {
    setForm(EMPTY)
    setEditando(null)
    setError(null)
    setModal('novo')
  }

  function abrirEditar(ts: TipoServico) {
    setForm({
      sigla:           ts.sigla,
      nome:            ts.nome,
      corHex:          ts.corHex,
      horas:           String(Math.floor(ts.duracaoMinutos / 60)),
      minutos:         String(ts.duracaoMinutos % 60),
      valorPadrao:     ts.valorPadrao != null ? String(ts.valorPadrao) : '',
      entraNoRelatorio: ts.entraNoRelatorio !== false,
      ehVisita: ts.ehVisita === true,
      checklistId: checklistPadraoDe(checklists, ts.id)?.id ?? '',
    })
    setEditando(ts)
    setError(null)
    setModal('editar')
  }

  function fechar() { setModal(null); setEditando(null); setError(null) }

  async function recarregar() {
    const res = await fetch('/api/tipos-servico-proxy?path=%2Ftipos-servico').then(r => r.json())
    if (Array.isArray(res)) setTipos(res)
    const cl = await fetch('/api/tipos-servico-proxy?path=%2Ftipos-servico%2Fchecklists-resumo').then(r => r.json())
    if (Array.isArray(cl)) setChecklists(cl)
  }

  function salvar() {
    setError(null)
    startTransition(async () => {
      try {
        const body = {
          sigla:           form.sigla.trim().toUpperCase(),
          nome:            form.nome.trim(),
          corHex:          form.corHex,
          duracaoMinutos:  (parseInt(form.horas || '0', 10) * 60) + parseInt(form.minutos || '0', 10),
          valorPadrao:     form.valorPadrao ? parseFloat(form.valorPadrao) : null,
          entraNoRelatorio: form.entraNoRelatorio,
          ehVisita: form.ehVisita,
        }
        let tipoId = editando?.id ?? null
        if (modal === 'novo') {
          const criado = await apiCall('POST', '/tipos-servico', body)
          tipoId = criado?.id ?? null
        } else if (editando) {
          await apiCall('PATCH', `/tipos-servico/${editando.id}`, {
            nome:            body.nome,
            corHex:          body.corHex,
            duracaoMinutos:  body.duracaoMinutos,
            valorPadrao:     body.valorPadrao,
            entraNoRelatorio: body.entraNoRelatorio,
            ehVisita: body.ehVisita,
          })
        }
        // Checklist padrão: só grava se mudou (evita desligar outros checklists à toa)
        const atual = tipoId ? checklistPadraoDe(checklists, tipoId)?.id ?? '' : ''
        if (tipoId && form.checklistId !== atual) await apiCall('POST', `/tipos-servico/${tipoId}/checklist-padrao`, { modeloId: form.checklistId || null })
        await recarregar()
        fechar()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao salvar')
      }
    })
  }

  function excluir(ts: TipoServico) {
    if (!confirm(`Excluir "${ts.nome}"? Essa ação não pode ser desfeita.`)) return
    startTransition(async () => {
      try {
        await apiCall('DELETE', `/tipos-servico/${ts.id}`)
        await recarregar()
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Erro ao excluir')
      }
    })
  }

  const ordem = useOrdemUrl(CAMPOS_ORDEM, PADRAO_ORDEM)
  const ativos   = ordenarLista(tipos.filter((t) => t.ativo), ordem, CAMPOS_TIPO)
  const inativos = ordenarLista(tipos.filter((t) => !t.ativo), ordem, CAMPOS_TIPO)

  return (
    <>
      <div className="bg-white rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <span className="text-sm font-semibold text-gray-700">{tipos.length} tipos cadastrados</span>
          <button
            onClick={abrirNovo}
            className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-semibold rounded-lg hover:bg-action/90 transition-colors"
          >
            <Plus size={14} />
            Novo Tipo
          </button>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface">
              <ThOrdenavel campo="sigla" atual={ordem} padrao={PADRAO_ORDEM} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Sigla</ThOrdenavel>
              <ThOrdenavel campo="nome" atual={ordem} padrao={PADRAO_ORDEM} className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Nome</ThOrdenavel>
              <th className="hidden md:table-cell text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Cor</th>
              <ThOrdenavel campo="duracao" atual={ordem} padrao={PADRAO_ORDEM} className="hidden md:table-cell text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Duração</ThOrdenavel>
              <ThOrdenavel campo="valor" atual={ordem} padrao={PADRAO_ORDEM} className="hidden sm:table-cell text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Valor Padrão</ThOrdenavel>
              <ThOrdenavel campo="relatorio" atual={ordem} padrao={PADRAO_ORDEM} className="hidden lg:table-cell text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">No relatório</ThOrdenavel>
              <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {ativos.map((ts) => (
              <TipoRow key={ts.id} ts={ts} checklist={checklistPadraoDe(checklists, ts.id)?.nome ?? null} onEditar={abrirEditar} onExcluir={excluir} isPending={isPending} />
            ))}
            {inativos.length > 0 && (
              <>
                <tr>
                  <td colSpan={6} className="px-4 py-2 text-xs text-gray-400 bg-surface font-medium">
                    Inativos
                  </td>
                </tr>
                {inativos.map((ts) => (
                  <TipoRow key={ts.id} ts={ts} checklist={checklistPadraoDe(checklists, ts.id)?.nome ?? null} onEditar={abrirEditar} onExcluir={excluir} isPending={isPending} />
                ))}
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {modal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h2 className="text-base font-semibold text-gray-900 mb-5">
              {modal === 'novo' ? 'Novo Tipo de Serviço' : `Editar — ${editando?.nome}`}
            </h2>

            <div className="space-y-4">
              {modal === 'novo' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Sigla *</label>
                  <input
                    value={form.sigla}
                    onChange={(e) => setForm({ ...form, sigla: e.target.value.toUpperCase().slice(0, 5) })}
                    placeholder="VT"
                    maxLength={5}
                    className="w-full px-4 py-2.5 border border-border rounded-lg text-sm uppercase font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nome *</label>
                <input
                  value={form.nome}
                  onChange={(e) => setForm({ ...form, nome: e.target.value })}
                  placeholder="Visita Técnica"
                  className="w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Cor</label>
                  <div className="flex items-center gap-2">
                    <label className="relative h-10 w-10 shrink-0 rounded-lg border border-border cursor-pointer overflow-hidden" style={{ backgroundColor: form.corHex }} title="Escolher outra cor">
                      <span className="sr-only">Escolher cor</span>
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(form.corHex) ? form.corHex : '#0B8043'}
                        onChange={(e) => setForm({ ...form, corHex: e.target.value.toUpperCase() })}
                        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                      />
                    </label>
                    <input
                      value={form.corHex}
                      onChange={(e) => setForm({ ...form, corHex: e.target.value })}
                      maxLength={7}
                      aria-label="Código da cor (HEX)"
                      className="min-w-0 flex-1 px-3 py-2.5 border border-border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Cores sugeridas">
                    {CORES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setForm({ ...form, corHex: c })}
                        aria-label={`Usar a cor ${c}`}
                        aria-pressed={form.corHex.toUpperCase() === c}
                        className={`h-6 w-6 rounded-full border-2 ${form.corHex.toUpperCase() === c ? 'border-gray-900' : 'border-white shadow-[0_0_0_1px_rgba(0,0,0,0.15)]'}`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Valor Padrão (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.valorPadrao}
                    onChange={(e) => setForm({ ...form, valorPadrao: e.target.value })}
                    placeholder="0,00"
                    className="w-full px-3 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Duração na agenda</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number" min="0" max="24" value={form.horas}
                    onChange={(e) => setForm({ ...form, horas: e.target.value })}
                    className="w-20 px-3 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <span className="text-sm text-gray-500">h</span>
                  <input
                    type="number" min="0" max="59" step="5" value={form.minutos}
                    onChange={(e) => setForm({ ...form, minutos: e.target.value })}
                    className="w-20 px-3 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <span className="text-sm text-gray-500">min</span>
                </div>
                <p className="mt-1.5 text-xs text-gray-500">
                  Tempo que este serviço ocupa na agenda (ex.: Visita Técnica 1h, Limpeza 2h). Vale para as próximas O.S.
                  e eventos; se a O.S. já tiver horário de término, ele prevalece.
                </p>
              </div>

              <div>
                <label htmlFor="checklist-padrao" className="block text-sm font-medium text-gray-700 mb-1">Checklist padrão</label>
                <select
                  id="checklist-padrao"
                  value={form.checklistId}
                  onChange={(e) => setForm({ ...form, checklistId: e.target.value })}
                  className="w-full px-3 py-2.5 border border-border rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary/40"
                >
                  <option value="">Nenhum</option>
                  {checklists.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                </select>
                <p className="mt-1.5 text-xs text-gray-500">
                  É o checklist que a O.S. deste tipo usa no modo "Automático". Outros checklists ligados a este tipo deixam de ser sugeridos sozinhos, mas continuam disponíveis para escolha manual.
                </p>
              </div>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox" checked={form.ehVisita}
                  onChange={(e) => setForm({ ...form, ehVisita: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-[var(--color-action)]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-700">É uma visita (avaliação antes do serviço)</span>
                  <span className="block text-xs text-gray-500">
                    Marque para visitas técnicas/avaliações. Elas entram no funil de visitas: quantas viraram orçamento e serviço fechado.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox" checked={form.entraNoRelatorio}
                  onChange={(e) => setForm({ ...form, entraNoRelatorio: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-[var(--color-action)]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-700">Entra no relatório de atendimentos</span>
                  <span className="block text-xs text-gray-500">
                    Desmarque para serviços que não são atendimentos (feriados, lembretes, reuniões): eles continuam na agenda,
                    mas não entram nos números do relatório.
                  </span>
                </span>
              </label>
            </div>

            {error && (
              <p className="mt-3 text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{error}</p>
            )}

            <div className="flex gap-3 mt-6">
              <button
                onClick={fechar}
                className="flex-1 py-2.5 border border-border text-gray-600 font-semibold rounded-lg text-sm hover:bg-surface transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={salvar}
                disabled={isPending || !form.nome.trim() || (modal === 'novo' && !form.sigla.trim()) || ((parseInt(form.horas || '0', 10) * 60) + parseInt(form.minutos || '0', 10)) < 5}
                className="flex-1 py-2.5 bg-action text-white font-semibold rounded-lg text-sm hover:bg-action/90 disabled:opacity-60 transition-colors"
              >
                {isPending ? <Loader2 size={14} className="animate-spin inline" /> : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function TipoRow({
  checklist,
  ts, onEditar, onExcluir, isPending,
}: {
  ts: TipoServico
  checklist: string | null
  onEditar: (ts: TipoServico) => void
  onExcluir: (ts: TipoServico) => void
  isPending: boolean
}) {
  return (
    <tr className={`hover:bg-surface transition-colors ${!ts.ativo ? 'opacity-50' : ''}`}>
      <td className="px-4 py-3">
        <span
          className="inline-flex items-center justify-center w-10 h-7 rounded text-white text-xs font-bold"
          style={{ backgroundColor: ts.corHex, color: textoSobre(ts.corHex) }}
        >
          {ts.sigla}
        </span>
      </td>
      <td className="px-4 py-3 font-medium text-gray-900">
        {ts.nome}
        <div className="text-xs font-normal text-gray-500 mt-0.5">{checklist ? `Checklist: ${checklist}` : <span className="text-gray-400">Sem checklist padrão</span>}</div>
      </td>
      <td className="hidden md:table-cell px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: ts.corHex }} />
          <span className="text-xs font-mono text-gray-500">{ts.corHex}</span>
        </div>
      </td>
      <td className="hidden md:table-cell px-4 py-3 text-sm text-gray-700 font-medium">
        {duracaoLegivel(ts.duracaoMinutos)}
      </td>
      <td className="hidden sm:table-cell px-4 py-3 text-gray-500 text-sm">
        {ts.valorPadrao != null
          ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(ts.valorPadrao))
          : <span className="text-gray-300">—</span>}
      </td>
      <td className="hidden lg:table-cell px-4 py-3 text-sm">
        {ts.entraNoRelatorio === false
          ? <span className="text-gray-600">Não</span>
          : <span className="font-medium text-green-800">Sim</span>}
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => onEditar(ts)}
            disabled={isPending}
            aria-label={`Editar ${ts.nome}`}
            className="p-1.5 text-gray-400 hover:text-primary transition-colors rounded"
          >
            <Pencil size={14} />
          </button>
          {ts.sistema ? (
            <span title="Tipo padrão — não pode ser excluído" className="p-1.5 text-gray-200">
              <Lock size={14} />
            </span>
          ) : (
            <button
              onClick={() => onExcluir(ts)}
              disabled={isPending}
              aria-label={`Excluir ${ts.nome}`}
              className="p-1.5 text-gray-400 hover:text-destructive transition-colors rounded"
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}
