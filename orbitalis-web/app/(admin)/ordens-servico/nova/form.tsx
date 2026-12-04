'use client'
import { SeletorEnderecoOs, type EnderecoCliente } from '@/components/ui/seletor-endereco-os'

import { useTransition, useState } from 'react'
import { criarOs } from './actions'
import { SeletorEquipamentos } from '@/components/ui/seletor-equipamentos'
import { AjudantesSelect } from '@/components/ui/ajudantes-select'
import { ChecklistSelect, NENHUM_CHECKLIST } from '@/components/ui/checklist-select'
import { TIPO_OS_LABEL, type ModeloResumo, type TipoOs } from '@/lib/checklist'
import { textoSobre } from '@/lib/cor'
import { HorarioOs, type DiaOs } from '@/components/ui/horario-os'
import { ClienteSelect } from '@/components/ui/cliente-select'
import { SeletorTiposServico } from '@/components/ui/seletor-tipos-servico'
import { ClienteRapidoModal } from '@/components/ui/cliente-rapido-modal'
import { AmbienteRapidoModal } from '@/components/ui/ambiente-rapido-modal'

type Equipamento = { id: string; nome: string; tipoEquipamento: string }
type Ambiente = {
  id: string
  nome: string
  localizacaoInterna: string
  clienteId: string
  enderecoId?: string | null
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null } | null
  equipamentos: Equipamento[]
}
type Tecnico = { id: string; email: string; nome: string | null }
type TipoServico = { id: string; sigla: string; nome: string; corHex: string; ativo: boolean }

export function NovaOsForm({
  clientes: clientesIniciais,
  ambientes: ambientesIniciais,
  tecnicos,
  tiposServico,
  modelos,
  orcamento,
}: {
  clientes: { id: string; razaoSocial: string; nomeFantasia: string | null; endereco?: string; enderecosExtras?: EnderecoCliente[] }[]
  ambientes: Ambiente[]
  tecnicos: Tecnico[]
  tiposServico: TipoServico[]
  modelos: ModeloResumo[]
  orcamento?: { id: string; numero: number; titulo: string; clienteId: string; ambienteId: string; tipoOs: string; tipoServicoId: string; modeloChecklistId: string } | null
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError]           = useState<string | null>(null)
  const [clienteId, setClienteId]   = useState(orcamento?.clienteId ?? '')
  const [ambienteId, setAmbienteId] = useState(orcamento?.ambienteId ?? '')
  // Equipamentos: null = padrão (todos os do ambiente escolhido); lista = escolha manual (pode incluir outros ambientes do cliente)
  const [selEq, setSelEq] = useState<string[]>([])
  // tipos de serviço marcados: o primeiro é o principal
  const [enderecoId, setEnderecoId] = useState('')
  const [tiposIds, setTiposIds] = useState<string[]>(orcamento?.tipoServicoId ? [orcamento.tipoServicoId] : [])
  const tipoServicoId = tiposIds[0] ?? ''
  const [tipo, setTipo]                   = useState<TipoOs | null>((orcamento?.tipoOs as TipoOs) ?? null)
  const [modeloChecklistId, setModeloChecklistId] = useState(orcamento?.modeloChecklistId ?? '')
  const [tecnicoId, setTecnicoId] = useState('')
  const [ajudantes, setAjudantes] = useState<string[]>([])
  const [ambientes, setAmbientes] = useState<Ambiente[]>(ambientesIniciais)   // cresce com o cadastro rápido
  const [clientesExtras, setClientesExtras] = useState<{ id: string; razaoSocial: string; nomeFantasia: string | null }[]>([])
  const [cadastrando, setCadastrando] = useState<string | null>(null)
  const [cadastrandoAmb, setCadastrandoAmb] = useState(false)

  const hoje = new Date().toISOString().split('T')[0]

  // Lista vem do cadastro de clientes (e não dos ambientes): cliente novo, sem ambiente, também aparece.
  const clientes = Array.from(
    new Map([...clientesIniciais, ...clientesExtras].map((c) => [c.id, c])).values(),
  ).sort((a, b) =>
    (a.nomeFantasia ?? a.razaoSocial).localeCompare(b.nomeFantasia ?? b.razaoSocial),
  )

  const ambientesFiltrados = clienteId
    ? ambientes.filter((a) => a.clienteId === clienteId && (a.enderecoId ?? '') === enderecoId)   // ambiente do endereço escolhido (vazio = principal)
    : []

  const equipsCliente = ambientesFiltrados.flatMap((a) => a.equipamentos.map((e) => ({ ...e, grupo: a.nome })))
  // O ambiente da O.S. vem dos equipamentos marcados (o do primeiro); sem equipamento, vale o ambiente recém-cadastrado ou o padrão do cliente
  const ambienteEfetivo = ambientesFiltrados.find((a) => a.equipamentos.some((e) => selEq.includes(e.id)))?.id ?? ambienteId
  const tipoSelecionado     = tiposServico.find((t) => t.id === tipoServicoId)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!clienteId) return
    const fd = new FormData(e.currentTarget)
    const dataAgendamento   = fd.get('dataAgendamento')   as string
    const horaInicio        = fd.get('horaInicio')        as string
    const horaFim           = fd.get('horaFim')           as string
    const observacoesGerais = fd.get('observacoesGerais') as string
    const diasJson          = fd.get('diasJson') as string
    const dias: DiaOs[] | undefined = diasJson ? JSON.parse(diasJson) : undefined

    setError(null)
    startTransition(async () => {
      try {
        await criarOs({
          clienteId,
          ambienteId: ambienteEfetivo,
          tecnicoId,
          auxiliaresIds: tecnicoId ? ajudantes.filter((a) => a !== tecnicoId) : [],
          dataAgendamento,
          observacoesGerais,
          tipo: tipo ?? 'nao_se_aplica',
          modeloChecklistId: modeloChecklistId === NENHUM_CHECKLIST ? '' : modeloChecklistId,
          semChecklist: modeloChecklistId === NENHUM_CHECKLIST,
          tipoServicoId,
          tiposServicoExtras: tiposIds.slice(1),
          enderecoId,
          equipamentosIds: selEq.length ? selEq : undefined,
          horaInicio,
          horaFim,
          dias,
          orcamentoId: orcamento?.id,
          prioridade: (fd.get('prioridade') as string) || 'normal',
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao criar O.S.'
        if (!msg.includes('NEXT_REDIRECT')) setError(msg)
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">

      {/* Tipo de manutenção */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Tipo de manutenção <span className="ml-1 text-xs font-normal text-gray-500">(opcional — deixe em branco se não for manutenção)</span>
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(TIPO_OS_LABEL) as TipoOs[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTipo(tipo === t ? null : t)}
              className={`px-3 py-2 rounded-lg border text-sm font-semibold transition-all ${
                tipo === t
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-border text-gray-600 hover:bg-surface'
              }`}
            >
              {TIPO_OS_LABEL[t]}
            </button>
          ))}
        </div>
      </div>

      {/* Tipo de Serviço */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">
          Tipo de Serviço <span className="ml-1 text-xs font-normal text-gray-500">(opcional)</span>
        </label>
        <SeletorTiposServico tipos={tiposServico} value={tiposIds} onChange={setTiposIds} />
        {tiposServico.length === 0 && (
          <p className="text-xs text-gray-400 mt-1">
            Nenhum tipo cadastrado.{' '}
            <a href="/servicos" className="text-primary underline">Cadastrar em Serviços</a>
          </p>
        )}
      </div>

      {/* Cliente */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-sm font-medium text-gray-700">
            Cliente <span className="text-destructive">*</span>
          </label>
          <button type="button" onClick={() => setCadastrando('')}
            className="text-sm font-semibold text-action hover:underline">
            + Novo cliente
          </button>
        </div>
        <ClienteSelect clientes={clientes} value={clienteId} required ariaLabel="Cliente"
          onCriar={(busca) => setCadastrando(busca)}
          onChange={(id) => { setClienteId(id); setAmbienteId(''); setSelEq([]); setEnderecoId('') }} />
        {cadastrando !== null && (
          <ClienteRapidoModal nomeInicial={cadastrando} comAmbiente onFechar={() => setCadastrando(null)}
            onCriado={({ cliente, ambiente }) => {
              if (ambiente) {
                setAmbientes((l) => [...l, { ...ambiente, cliente: { id: cliente.id, razaoSocial: cliente.razaoSocial, nomeFantasia: null }, equipamentos: [] }])
                setAmbienteId(ambiente.id)
              }
              setClientesExtras((l) => [...l, { id: cliente.id, razaoSocial: cliente.razaoSocial, nomeFantasia: null }])
              setClienteId(cliente.id); setSelEq([]); setCadastrando(null)
            }} />
        )}
      </div>

      {(() => { const c = clientes.find((x) => x.id === clienteId) as { endereco?: string; enderecosExtras?: EnderecoCliente[] } | undefined; return <SeletorEnderecoOs extras={c?.enderecosExtras ?? []} principal={c?.endereco} value={enderecoId} onChange={setEnderecoId} /> })()}

      {/* Ambientes: cadastro rápido (a escolha do local é feita marcando os equipamentos) */}
      <div>
        {clienteId && (
          <p className="text-xs text-gray-600 mt-1">
            {ambientesFiltrados.length === 0 ? 'Este cliente ainda não tem ambiente — a O.S. pode ser aberta assim mesmo. ' : ''}
            <button type="button" onClick={() => setCadastrandoAmb(true)} className="text-primary underline font-semibold">
              + Cadastrar novo ambiente
            </button>
          </p>
        )}
        {cadastrandoAmb && clienteId && (
          <AmbienteRapidoModal
            clienteId={clienteId}
            enderecoId={enderecoId}
            clienteNome={clientes.find((c) => c.id === clienteId)?.nomeFantasia ?? clientes.find((c) => c.id === clienteId)?.razaoSocial ?? ''}
            onFechar={() => setCadastrandoAmb(false)}
            onCriado={(a) => {
              const c = clientes.find((x) => x.id === clienteId) ?? null
              setAmbientes((l) => [...l, { ...a, cliente: c, equipamentos: [] }])
              setAmbienteId(a.id); setCadastrandoAmb(false)
            }} />
        )}
      </div>

      {/* Equipamento */}
      {equipsCliente.length > 0 && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Equipamentos desta O.S.
            <span className="ml-1 text-xs font-normal text-gray-500">(marque um, vários ou todos)</span>
          </label>
          <SeletorEquipamentos equipamentos={equipsCliente} selecionados={selEq} onChange={setSelEq} />
          <p className="text-xs text-gray-500 mt-1">Aparecem os equipamentos de todos os ambientes do cliente, agrupados por ambiente.</p>
        </div>
      )}

      {/* Checklist do caso */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Checklist</label>
        <ChecklistSelect
          modelos={modelos}
          tipo={tipo}
          tipoServicoId={tipoServicoId || null}
          value={modeloChecklistId}
          onChange={setModeloChecklistId}
          permitirNenhum
        />
        {modeloChecklistId !== NENHUM_CHECKLIST && clienteId && selEq.length === 0 && (
          <p className="text-xs text-gray-600 mt-1">
            Sem equipamento marcado, o checklist fica guardado na O.S. e o técnico identifica o equipamento na hora de preencher.
          </p>
        )}
      </div>

      {/* Técnico */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Técnico Responsável</label>
        <select
          name="tecnicoId"
          value={tecnicoId}
          onChange={(e) => setTecnicoId(e.target.value)}
          className="w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 bg-white"
        >
          <option value="">A definir na triagem (O.S. fica “aberta”)…</option>
          {tecnicos.map((t) => (
            <option key={t.id} value={t.id}>{t.nome ?? t.email}</option>
          ))}
        </select>
      </div>

      {/* Ajudantes */}
      <AjudantesSelect tecnicos={tecnicos} responsavelId={tecnicoId} value={ajudantes} onChange={setAjudantes} />

      {/* Data e horários */}
      <HorarioOs dataInicial={hoje} />

      {/* Prioridade */}
      <div>
        <label htmlFor="prioridade" className="block text-sm font-medium text-gray-700 mb-1">Prioridade</label>
        <select id="prioridade" name="prioridade" defaultValue="normal" className="w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 bg-white">
          <option value="urgente">Urgente</option><option value="alta">Alta</option><option value="normal">Normal</option><option value="baixa">Baixa</option>
        </select>
      </div>

      {/* Observações */}
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Observações</label>
        <textarea
          name="observacoesGerais"
          rows={3}
          defaultValue={orcamento ? `Gerada do orçamento #${String(orcamento.numero).padStart(4, '0')} — ${orcamento.titulo}` : undefined}
          placeholder="Descreva o serviço ou observações relevantes…"
          className="w-full px-4 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
        />
      </div>

      {error && (
        <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-lg">{error}</p>
      )}

      <div className="flex gap-3 pt-1">
        <a
          href="/ordens-servico"
          className="flex-1 py-2.5 text-center border border-border text-gray-600 font-semibold rounded-lg text-sm hover:bg-surface transition-colors"
        >
          Cancelar
        </a>
        <button
          type="submit"
          disabled={isPending || !clienteId}
          style={tipoSelecionado ? { backgroundColor: tipoSelecionado.corHex, color: textoSobre(tipoSelecionado.corHex) } : {}}
          className={`flex-1 py-2.5 text-white font-semibold rounded-lg text-sm disabled:opacity-60 transition-colors ${
            !tipoSelecionado ? 'bg-action hover:bg-action/90' : 'hover:opacity-90'
          }`}
        >
          {isPending
            ? 'Criando…'
            : tipoSelecionado
              ? `Criar ${tipoSelecionado.sigla} — O.S.`
              : 'Criar Ordem de Serviço'}
        </button>
      </div>
    </form>
  )
}
