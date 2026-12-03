import { api } from '@/lib/api'
import { textoSobre } from '@/lib/cor'
import { notFound } from 'next/navigation'
import { StatusBadge } from '@/components/ui/status-badge'
import { OsActionsMenu } from '@/components/ui/os-actions-menu'
import {
  MapPin, User, Calendar, Clock, CheckSquare, Wrench,
  FileText, DollarSign, ClipboardCheck, AlertCircle, Wind, Camera,
} from 'lucide-react'
import { numeroOs } from '@/lib/os-numero'
import { motivoLabel, motivoResp, RESP_LABEL } from '@/lib/cancelamento'
import { AuxiliaresOs } from './auxiliares-os'
import { AvisosOs, type AvisoOs } from './avisos-os'

type ExtensaoInfo = { extensaoAvaliacao: string | null; extensaoMotivo: string | null; osOrigem: { id: string; numero: number } | null; extensoes: { id: string; numero: number; status: string }[] }
import { ConcluirOsBtn } from '@/components/ui/concluir-os-btn'
import { STATUS_COLOR as ORC_COR, STATUS_LABEL as ORC_LABEL } from '@/lib/orcamento'

type Props = { params: Promise<{ id: string }> }

type ChecklistItem = {
  id?: string
  ordem?: number
  tarefa?: string
  descricao?: string
  marcado?: boolean
  resultado?: 'C' | 'NC' | 'NA' | null
  obrigatorio: boolean
  tipo: 'checkbox' | 'numero' | 'texto'
  valor?: string | number | boolean | null
}

type OsItem = {
  id: string
  statusItem: 'pendente' | 'concluido'
  checklistSnapshot: ChecklistItem[]
  observacoesTecnicas: string | null
  equipamento: {
    id: string
    nome: string
    tipoEquipamento: string
    marca: string
    modelo: string | null
    numeroSerie: string | null
  }
}

type OrcResumo = { id: string; numero: number; titulo: string; status: string }
type Rastreio = {
  orcamentosGerados: (OrcResumo & { ordemServico: { id: string; numero: number | null; status: string; tipoServico: { sigla: string } | null } | null })[]
  orcamentoOrigem: (OrcResumo & { visita: { id: string; numero: number | null; status: string; tipoServico: { sigla: string } | null } | null }) | null
}

type Tecnico = { id: string; email: string; nome: string | null }

type OrdemServico = {
  id: string
  numero: number | null
  status: 'aberta' | 'agendada' | 'em_andamento' | 'concluida' | 'cancelada'
  origem: string
  dataAgendamento: string
  dataInicio: string | null
  dataConclusao: string | null
  valorMaoObra: number | null
  valorPecas: number | null
  observacoesGerais: string | null
  cancelamentoMotivo?: string | null
  cancelamentoDetalhe?: string | null
  canceladaEm?: string | null
  assinaturaBase64: string | null
  tipoGas: string | null
  quantidadeGasGramas: number | null
  ambiente: {
    id: string
    nome: string
    localizacaoInterna: string
    cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  }
  tecnico: Tecnico | null
  auxiliares?: { tecnicoId: string }[]
  recebidoPor?: string | null
  observacoesTecnico?: string | null
  observacoesTecnicoPor?: string | null
  observacoesTecnicoEm?: string | null
  tipoServico?: { sigla: string; nome: string; corHex: string; ehVisita?: boolean } | null
  rastreio?: Rastreio
  dias?: { id: string; data: string; horaInicio: string | null; horaFim: string | null }[]
  enderecoServico?: { rotulo: string | null; endereco: string }
  tiposServicoExtrasInfo?: { id: string; sigla: string; nome: string; corHex: string }[]
  itens: OsItem[]
  dataCriacao?: string
  historico?: {
    id: string; deStatus: string | null; paraStatus: string; ocorridoEm: string; registradoEm: string
    usuarioNome: string | null; observacao: string | null
  }[]
}

const STATUS_LABEL: Record<string, string> = {
  aberta: 'Aberta', agendada: 'Aberta', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada',
}

const fmtDataHora = (d: string) =>
  new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

const ORIGEM_LABEL: Record<string, string> = {
  manual_admin:          'Manual (Admin)',
  preventiva_automatica: 'Preventiva Automática',
  portal_cliente:        'Portal do Cliente',
  orcamento_aprovado:        'Orçamento aprovado',
}

function fmtDate(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })
}

function fmtBRL(v: number | null) {
  if (v == null) return '—'
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v)
}

function ItemChecklistRow({ item, n }: { item: ChecklistItem; n: number }) {
  const resultado = item.resultado ?? (item.marcado ? 'C' : null)
  const valorStr = item.valor == null ? '' : String(item.valor)
  const hasValue = valorStr !== '' && valorStr !== 'false' && valorStr !== 'true'
  const estilos = { C: ['Conforme', 'bg-green-100 text-green-700'], NC: ['Não conforme', 'bg-red-100 text-red-700'], NA: ['Não se aplica', 'bg-gray-100 text-gray-600'] } as const

  return (
    <div className="flex items-start gap-3 py-2 border-b border-border/60 last:border-0">
      <span className="text-xs text-gray-300 w-5 shrink-0 text-right pt-0.5">{n}.</span>
      <div className="flex-1 min-w-0">
        <span className="text-sm text-gray-700">
          {item.descricao ?? item.tarefa}
          {item.obrigatorio && <span className="text-destructive ml-1 text-xs">*</span>}
        </span>
      </div>
      <div className="shrink-0 text-right">
        {resultado ? (
          <span className={`inline-flex text-xs font-medium px-2 py-0.5 rounded-full ${estilos[resultado][1]}`}>{estilos[resultado][0]}</span>
        ) : hasValue ? (
          <span className="text-sm font-semibold text-gray-800">{valorStr}</span>
        ) : (
          <span className="text-xs text-gray-300 italic">não respondido</span>
        )}
      </div>
    </div>
  )
}

export default async function OsDetailPage({ params }: Props) {
  const { id } = await params

  let os: OrdemServico
  let tecnicos: Tecnico[] = []
  let fotos: { id: string; itemId: string | null; momento: string }[] = []
  let avisos: AvisoOs[] = []
  let ext = null as ExtensaoInfo | null

  try {
    const [osData, tecnicosRes] = await Promise.all([
      api.get<OrdemServico>(`/ordens-servico/${id}`),
      api.get<{ data: Tecnico[] }>('/usuarios/tecnicos?perPage=1000').catch(() => ({ data: [] as Tecnico[] })),
    ])
    os       = osData
    tecnicos = tecnicosRes.data
    fotos    = await api.get<typeof fotos>(`/ordens-servico/${id}/fotos`).catch(() => [])
    avisos   = await api.get<AvisoOs[]>(`/ordens-servico/${id}/avisos`).catch(() => [] as AvisoOs[])
    ext      = await api.get<ExtensaoInfo>(`/ordens-servico/${id}/extensoes`).catch(() => null)
  } catch {
    notFound()
  }

  const osNum    = numeroOs(os)
  const cliente  = os.ambiente?.cliente
  const clienteNome = cliente?.nomeFantasia ?? cliente?.razaoSocial ?? '—'

  const itensConcluidos = os.itens.filter((i) => i.statusItem === 'concluido').length
  const totalItens      = os.itens.length
  const totalMaoObra    = os.valorMaoObra ?? 0
  const totalPecas      = os.valorPecas   ?? 0
  const totalCusto      = totalMaoObra + totalPecas

  return (
    <div className="max-w-5xl">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm">
        <a href="/ordens-servico" className="text-gray-500 hover:text-primary transition-colors">
          Ordens de Serviço
        </a>
        <span className="text-gray-300">/</span>
        <span className="text-gray-700 font-medium">{osNum}</span>
      </div>

      {ext && (ext.osOrigem || ext.extensoes.length > 0) && (
        <div className="mb-4 rounded-xl border border-border bg-white px-4 py-3 text-sm text-gray-700 space-y-1">
          {ext.osOrigem && (
            <p>
              <strong>Extensão da</strong> <a className="text-primary underline" href={`/ordens-servico/${ext.osOrigem.id}`}>OS-{String(ext.osOrigem.numero).padStart(4, '0')}</a>
              {ext.extensaoAvaliacao && <> · {({ tempo_correto: 'programada com o tempo correto', tempo_insuficiente: 'tempo programado insuficiente', escopo_maior: 'escopo maior que o previsto' } as Record<string, string>)[ext.extensaoAvaliacao] ?? ext.extensaoAvaliacao}</>}
              {ext.extensaoMotivo && <span className="block text-gray-600">{ext.extensaoMotivo}</span>}
            </p>
          )}
          {ext.extensoes.length > 0 && (
            <p><strong>Extensões:</strong> {ext.extensoes.map((e, i) => <span key={e.id}>{i > 0 && ', '}<a className="text-primary underline" href={`/ordens-servico/${e.id}`}>OS-{String(e.numero).padStart(4, '0')}</a></span>)}</p>
          )}
        </div>
      )}

      {avisos.length > 0 && <div className="mb-4"><AvisosOs osId={os.id} avisos={avisos} tecnicoId={os.tecnico?.id ?? null} tecnicos={tecnicos} /></div>}

      {/* Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-border p-6 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <ClipboardCheck size={22} className="text-primary" />
            </div>
            <div>
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-xl font-bold text-gray-900">{osNum}</h1>
                <StatusBadge status={os.status} data={os.dataAgendamento} />
              </div>
              <p className="text-sm text-gray-500">{ORIGEM_LABEL[os.origem] ?? os.origem}</p>
              {os.enderecoServico && (
                <p className="text-sm text-gray-600 mt-0.5">📍 {os.enderecoServico.rotulo ? <strong>{os.enderecoServico.rotulo}: </strong> : null}{os.enderecoServico.endereco}</p>
              )}
              {(os.tipoServico || !!os.tiposServicoExtrasInfo?.length) && (
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {[os.tipoServico, ...(os.tiposServicoExtrasInfo ?? [])].filter((t): t is NonNullable<typeof t> => !!t).map((t) => (
                    <span key={t.sigla + t.nome} className="text-xs font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: t.corHex, color: textoSobre(t.corHex) }}>{t.nome}</span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {(os.status === 'em_andamento' || (os.status === 'aberta' && os.tecnico)) && (
              <ConcluirOsBtn osId={os.id} osNum={osNum} />
            )}
            {os.tipoServico?.ehVisita && os.status === 'concluida' && (
              <a
                href={`/orcamentos/novo?visita=${os.id}`}
                className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-action rounded-lg hover:bg-action/90 transition-colors"
              >
                <DollarSign size={14} />
                Gerar orçamento
              </a>
            )}
            <a
              href={`/ordens-servico/${os.id}/editar`}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-gray-600 border border-border rounded-lg hover:bg-surface transition-colors"
            >
              Editar
            </a>
            <a
              href={`/ordens-servico/${os.id}/pdf`}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold text-primary border border-primary/30 rounded-lg hover:bg-primary/5 transition-colors"
            >
              <FileText size={14} />
              PDF
            </a>
            <OsActionsMenu
              atalhos={false}
              osId={os.id}
              status={os.status}
              tecnicos={tecnicos}
              valorMaoObra={os.valorMaoObra}
              valorPecas={os.valorPecas}
            />
          </div>
        </div>

        {os.rastreio && (os.rastreio.orcamentoOrigem || os.rastreio.orcamentosGerados.length > 0) && (
          <div className="pt-4 pb-5 mb-1 border-t border-border" aria-label="Rastreio comercial">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Rastreio</p>
            <ul className="space-y-1.5 text-sm">
              {os.rastreio.orcamentoOrigem && (
                <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-gray-700">
                  {os.rastreio.orcamentoOrigem.visita && (
                    <>
                      <span>Visita</span>
                      <a href={`/ordens-servico/${os.rastreio.orcamentoOrigem.visita.id}`} className="font-semibold text-primary hover:underline">{numeroOs(os.rastreio.orcamentoOrigem.visita)}</a>
                      <span aria-hidden className="text-gray-300">→</span>
                    </>
                  )}
                  <span>Orçamento</span>
                  <a href={`/orcamentos/${os.rastreio.orcamentoOrigem.id}`} className="font-semibold text-primary hover:underline">#{String(os.rastreio.orcamentoOrigem.numero).padStart(4, '0')}</a>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${ORC_COR[os.rastreio.orcamentoOrigem.status]}`}>{ORC_LABEL[os.rastreio.orcamentoOrigem.status]}</span>
                  <span aria-hidden className="text-gray-300">→</span>
                  <span className="font-semibold text-gray-900">{osNum} (esta O.S.)</span>
                </li>
              )}
              {os.rastreio.orcamentosGerados.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-gray-700">
                  <span className="font-semibold text-gray-900">{osNum} (esta visita)</span>
                  <span aria-hidden className="text-gray-300">→</span>
                  <span>Orçamento</span>
                  <a href={`/orcamentos/${o.id}`} className="font-semibold text-primary hover:underline">#{String(o.numero).padStart(4, '0')}</a>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${ORC_COR[o.status]}`}>{ORC_LABEL[o.status]}</span>
                  {o.ordemServico && (
                    <>
                      <span aria-hidden className="text-gray-300">→</span>
                      <span>O.S.</span>
                      <a href={`/ordens-servico/${o.ordemServico.id}`} className="font-semibold text-primary hover:underline">{numeroOs(o.ordemServico)}</a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Info grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-border">
          <div>
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <MapPin size={10} /> Ambiente
            </p>
            <p className="text-sm font-semibold text-gray-800">{os.ambiente?.nome ?? '—'}</p>
            <p className="text-xs text-gray-400">{clienteNome}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <User size={10} /> Técnico
            </p>
            <p className="text-sm font-semibold text-gray-800">
              {os.tecnico ? (os.tecnico.nome ?? os.tecnico.email) : <span className="italic text-gray-400">Não atribuído</span>}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <Calendar size={10} /> Agendamento
            </p>
            <p className="text-sm font-semibold text-gray-800">{fmtDate(os.dataAgendamento)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <Clock size={10} /> Conclusão
            </p>
            <p className="text-sm font-semibold text-gray-800">{os.dataConclusao ? fmtDataHora(os.dataConclusao) : '—'}</p>
          </div>
        </div>

        <AuxiliaresOs
          osId={os.id}
          responsavelId={os.tecnico?.id ?? null}
          tecnicos={tecnicos}
          atuais={(os.auxiliares ?? []).map((a) => a.tecnicoId)}
          editavel={os.status !== 'concluida' && os.status !== 'cancelada'}
        />

        {(os.dias?.length ?? 0) >= 2 && (
          <div className="mt-4 pt-4 border-t border-border">
            <p className="text-xs text-gray-400 mb-2 flex items-center gap-1">
              <Calendar size={10} /> Dias de trabalho ({os.dias!.length} dias)
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {os.dias!.map((d, i) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="font-semibold text-gray-800">Dia {i + 1} · {new Date(d.data).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' })}</span>
                  <span className="text-gray-600">{d.horaInicio ? `Entrada ${d.horaInicio}` : 'Entrada —'} · {d.horaFim ? `Saída ${d.horaFim}` : 'Saída —'}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {os.status === 'cancelada' && (
          <div className={`mt-4 rounded-lg border px-4 py-3 text-sm ${motivoResp(os.cancelamentoMotivo) === 'empresa' ? 'bg-red-50 border-red-200 text-red-900' : 'bg-gray-50 border-border text-gray-800'}`}>
            <p className="font-semibold">
              Cancelada{os.canceladaEm ? ` em ${fmtDataHora(os.canceladaEm)}` : ''}
              {motivoResp(os.cancelamentoMotivo) && <span className="ml-2 text-xs font-medium opacity-80">· {RESP_LABEL[motivoResp(os.cancelamentoMotivo)!]}</span>}
            </p>
            <p className="mt-0.5">{motivoLabel(os.cancelamentoMotivo) ?? 'Motivo não registrado (cancelada antes desta função existir)'}</p>
            {os.cancelamentoDetalhe && <p className="mt-1 text-sm opacity-90">{os.cancelamentoDetalhe}</p>}
          </div>
        )}

        {os.observacoesGerais && (
          <div className="mt-4 pt-4 border-t border-border">
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <AlertCircle size={10} /> Atividade
            </p>
            <p className="text-sm text-gray-700">{os.observacoesGerais}</p>
          </div>
        )}
      </div>

      {/* Fotos da execução */}
      {fotos.length > 0 && (
        <div className="bg-white rounded-xl border border-border p-5 mb-4">
          <h2 className="font-semibold text-gray-900 mb-3 flex items-center gap-2"><Camera size={15} /> Fotos da execução <span className="text-xs font-normal text-gray-400">({fotos.length})</span></h2>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
            {fotos.map((f) => {
              const eq = os.itens.find((i) => i.id === f.itemId)?.equipamento?.nome
              return (
                <a key={f.id} href={`/api/os-foto/${f.id}`} target="_blank" rel="noopener noreferrer" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/os-foto/${f.id}`} alt="" loading="lazy" className="w-full aspect-square object-cover rounded-lg border border-border" />
                  <p className="text-[11px] text-gray-500 mt-1 truncate">{{ antes: 'Antes', depois: 'Depois', problema: 'Problema', outra: 'Foto' }[f.momento] ?? 'Foto'}{eq ? ` · ${eq}` : ''}</p>
                </a>
              )
            })}
          </div>
        </div>
      )}

      {/* Financeiro */}
      {(os.valorMaoObra != null || os.valorPecas != null) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
          <div className="bg-white rounded-xl border border-border p-4 shadow-sm">
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <DollarSign size={10} /> Mão de Obra
            </p>
            <p className="text-lg font-bold text-gray-900">{fmtBRL(os.valorMaoObra)}</p>
          </div>
          <div className="bg-white rounded-xl border border-border p-4 shadow-sm">
            <p className="text-xs text-gray-400 mb-1 flex items-center gap-1">
              <DollarSign size={10} /> Peças
            </p>
            <p className="text-lg font-bold text-gray-900">{fmtBRL(os.valorPecas)}</p>
          </div>
          <div className="bg-primary/5 rounded-xl border border-primary/20 p-4 shadow-sm">
            <p className="text-xs text-primary/70 mb-1">Total da O.S.</p>
            <p className="text-lg font-bold text-primary">{fmtBRL(totalCusto)}</p>
          </div>
        </div>
      )}

      {/* Histórico de status */}
      <div className="bg-white rounded-xl border border-border p-5 mb-4">
        <h2 className="text-base font-bold text-gray-800 mb-3">Histórico</h2>
        <ol className="space-y-3">
          {os.dataCriacao && (
            <li className="flex gap-3 text-sm">
              <span className="mt-1.5 w-2 h-2 rounded-full bg-gray-300 shrink-0" aria-hidden="true" />
              <div><p className="font-semibold text-gray-800">O.S. criada</p><p className="text-xs text-gray-500">{fmtDataHora(os.dataCriacao)}</p></div>
            </li>
          )}
          {(os.historico ?? []).map((h) => (
            <li key={h.id} className="flex gap-3 text-sm">
              <span className="mt-1.5 w-2 h-2 rounded-full bg-action shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold text-gray-800">
                  {h.deStatus ? `${STATUS_LABEL[h.deStatus] ?? h.deStatus} → ` : ''}{STATUS_LABEL[h.paraStatus] ?? h.paraStatus}
                </p>
                <p className="text-xs text-gray-500">
                  {fmtDataHora(h.ocorridoEm)}{h.usuarioNome ? ` · por ${h.usuarioNome}` : ''}
                  {Math.abs(new Date(h.registradoEm).getTime() - new Date(h.ocorridoEm).getTime()) > 10 * 60_000 && ` · registrado em ${fmtDataHora(h.registradoEm)}`}
                </p>
                {h.observacao && <p className="text-xs text-gray-600 mt-0.5">{h.observacao}</p>}
              </div>
            </li>
          ))}
        </ol>
        {(os.historico ?? []).length === 0 && (
          <p className="text-xs text-gray-400 mt-2">Mudanças de status feitas daqui em diante ficam registradas aqui, com data, hora e responsável.</p>
        )}
      </div>

      {/* Itens / Checklist por equipamento */}
      <div>
        <h2 className="text-base font-bold text-gray-800 flex items-center gap-2 mb-3">
          <CheckSquare size={16} className="text-primary" />
          Equipamentos e Checklists
          <span className="text-xs font-normal text-gray-400">
            ({itensConcluidos}/{totalItens} concluído{totalItens !== 1 ? 's' : ''})
          </span>
        </h2>

        {/* Dados de gás e assinatura — visíveis quando preenchidos */}
        {(os.tipoGas || os.assinaturaBase64) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
            {os.tipoGas && (
              <div className="bg-blue-50 rounded-xl border border-blue-100 p-4 shadow-sm">
                <p className="text-xs text-blue-500 mb-1 flex items-center gap-1">
                  <Wind size={11} /> Carga de Gás Refrigerante
                </p>
                <p className="text-sm font-bold text-blue-800">{os.tipoGas}</p>
                {os.quantidadeGasGramas != null && (
                  <p className="text-xs text-blue-600 mt-0.5">{Number(os.quantidadeGasGramas).toFixed(1)} g</p>
                )}
              </div>
            )}
            {os.assinaturaBase64 && (
              <div className="bg-white rounded-xl border border-border p-4 shadow-sm">
                <p className="text-xs text-gray-400 mb-2">Assinatura do Responsável</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={os.assinaturaBase64}
                  alt="Assinatura"
                  className="max-h-16 w-auto border border-border rounded"
                />
              </div>
            )}
          </div>
        )}

        {os.itens.length === 0 ? (
          <div className="bg-white rounded-2xl border border-border p-10 text-center shadow-sm">
            <Wrench size={32} className="mx-auto text-primary/20 mb-3" />
            <p className="text-sm text-gray-500">Nenhum item de checklist nesta O.S.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {os.itens.map((item) => {
              const eq = item.equipamento
              const checklist = Array.isArray(item.checklistSnapshot) ? item.checklistSnapshot : []
              const concluido = item.statusItem === 'concluido'

              return (
                <div key={item.id} className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden">
                  {/* Equipment header */}
                  <div className={`px-5 py-3 flex items-center justify-between border-b border-border ${concluido ? 'bg-green-50' : 'bg-surface'}`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${concluido ? 'bg-green-500' : 'bg-yellow-400'}`} />
                      <div>
                        <p className="text-sm font-semibold text-gray-900">{eq.nome}</p>
                        <p className="text-xs text-gray-400">
                          {eq.tipoEquipamento} · {[eq.marca, eq.modelo].filter(Boolean).join(' ')}
                          {eq.numeroSerie && ` · S/N: ${eq.numeroSerie}`}
                        </p>
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                      concluido
                        ? 'bg-green-100 text-green-700'
                        : 'bg-yellow-100 text-yellow-700'
                    }`}>
                      {concluido ? 'Concluído' : 'Pendente'}
                    </span>
                  </div>

                  {/* Checklist items */}
                  {checklist.length > 0 ? (
                    <div className="px-5 py-2">
                      {checklist.map((ci, i) => (
                        <ItemChecklistRow key={ci.id ?? i} item={ci} n={i + 1} />
                      ))}
                    </div>
                  ) : (
                    <p className="px-5 py-4 text-sm text-gray-400 italic">Sem checklist definido.</p>
                  )}

                  {/* Observações do técnico */}
                  {item.observacoesTecnicas && (
                    <div className="px-5 py-3 bg-amber-50 border-t border-border">
                      <p className="text-xs text-amber-600 font-semibold mb-0.5">Obs. do Técnico</p>
                      <p className="text-sm text-amber-800">{item.observacoesTecnicas}</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
