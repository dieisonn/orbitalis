import { api } from '@/lib/api'
import { getUserId } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { StatusBadge } from '@/components/ui/status-badge'
import { AvisosResponsavel } from './avisos-responsavel'
import { NaoConcluida } from './nao-concluida'
import { OsExecucao, type OsParaExecucao, type FotoOs } from './os-execucao'
import { ArrowLeft, Users, MapPin, Building2, Calendar, Package, Navigation, Phone } from 'lucide-react'
import { numeroOs } from '@/lib/os-numero'
import { mapaUrl, wazeUrl } from '@/lib/agenda'

type Props = { params: Promise<{ id: string }> }

type OrdemServico = OsParaExecucao & {
  origem: string
  numero?: number | null
  tipoServico?: { sigla: string; nome: string } | null
  horaInicio?: string | null
  dataAgendamento: string
  dataInicio: string | null
  dataConclusao: string | null
  observacoesGerais: string | null
  assinaturaBase64: string | null
  enderecoServico?: { rotulo: string | null; endereco: string }
  recebidoPor?: string | null
  observacoesTecnico?: string | null
  observacoesTecnicoPor?: string | null
  observacoesTecnicoEm?: string | null
  tecnico?: { id: string; nome: string | null } | null
  auxiliares?: { tecnicoId: string; tecnico: { id: string; nome: string | null; email: string } }[]
  ambiente: {
    nome: string
    localizacaoInterna: string
    cliente: { razaoSocial: string; nomeFantasia: string | null; endereco: string; telefone: string | null }
  }
}

const ORIGEM_LABEL: Record<string, string> = {
  manual_admin: 'Manual (Admin)',
  preventiva_automatica: 'Preventiva Automática',
  portal_cliente: 'Portal Cliente',
  orcamento_aprovado: 'Orçamento aprovado',
}

function fmt(d: string | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('pt-BR')
}

export default async function OsDetailPage({ params }: Props) {
  const userId = await getUserId()
  if (!userId) redirect('/login')

  const { id } = await params

  let os: OrdemServico | null = null
  try {
    os = await api.get<OrdemServico>(`/ordens-servico/${id}`)
  } catch {
    // not found or forbidden
  }

  const fotos = os
    ? await api.get<FotoOs[]>(`/ordens-servico/${id}/fotos`).catch(() => [] as FotoOs[])
    : []

  const souResponsavel = !!os && os.tecnico?.id === userId
  const avisos = souResponsavel
    ? await api.get<{ id: string; tipo: 'recusa' | 'alerta' | 'continuacao'; categoria: string | null; mensagem: string; criadoEm: string; resolvidoEm: string | null }[]>(`/ordens-servico/${id}/avisos`).catch(() => [])
    : []

  if (!os) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-400 text-sm">O.S. não encontrada ou sem permissão de acesso.</p>
        <a href="/minhas-os" className="text-primary text-sm underline mt-2 block">
          ← Voltar para Minhas ordens de serviço
        </a>
      </div>
    )
  }

  const shortId = numeroOs(os)
  const cliente = os.ambiente.cliente.nomeFantasia ?? os.ambiente.cliente.razaoSocial
  // Visita com equipamentos em vários ambientes: o título vira o cliente e o local, a contagem de ambientes
  const nAmbientes = new Set(os.itens.map((i) => i.equipamento.ambiente?.nome).filter(Boolean)).size
  const varios = nAmbientes > 1
  const souAuxiliar = os.auxiliares?.some((a) => a.tecnicoId === userId) ?? false

  return (
    <div className="space-y-4">
      {/* Voltar */}
      <a
        href="/minhas-os"
        className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-primary transition-colors"
      >
        <ArrowLeft size={14} />
        Minhas ordens de serviço
      </a>

      {/* Cabeçalho da O.S. */}
      <div className="bg-white rounded-2xl p-4 border border-border shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-mono text-gray-400">{shortId}</p>
            <h1 className="text-lg font-bold text-primary mt-0.5 truncate">
              {cliente}
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              {[os.tipoServico?.nome, varios ? `${nAmbientes} ambientes` : os.ambiente.nome].filter(Boolean).join(' · ')}
            </p>
          </div>
          <StatusBadge
            status={
              os.status as
                | 'aberta'
                | 'agendada'
                | 'em_andamento'
                | 'concluida'
                | 'cancelada'
            }
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div className="flex items-start gap-2">
            <Building2 size={12} className="text-primary/40 mt-0.5 shrink-0" />
            <div>
              <p className="text-gray-400 uppercase tracking-wide text-[10px]">Cliente</p>
              <p className="font-medium text-gray-700">{cliente}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <MapPin size={12} className="text-primary/40 mt-0.5 shrink-0" />
            <div>
              <p className="text-gray-400 uppercase tracking-wide text-[10px]">{varios ? 'Ambientes' : 'Localização'}</p>
              <p className="font-medium text-gray-700">{varios ? `${nAmbientes} ambientes` : os.ambiente.localizacaoInterna}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Calendar size={12} className="text-primary/40 mt-0.5 shrink-0" />
            <div>
              <p className="text-gray-400 uppercase tracking-wide text-[10px]">Agendamento</p>
              <p className="font-medium text-gray-700">{fmt(os.dataAgendamento)}{os.horaInicio ? ` · ${os.horaInicio}` : ''}</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Package size={12} className="text-primary/40 mt-0.5 shrink-0" />
            <div>
              <p className="text-gray-400 uppercase tracking-wide text-[10px]">Equipamentos</p>
              <p className="font-medium text-gray-700">{os.itens.length}</p>
            </div>
          </div>
        </div>

        <div className="mt-3 bg-surface rounded-lg p-3 text-xs">
          <p className="text-gray-400 uppercase tracking-wide text-[10px] mb-1">Endereço do atendimento{os.enderecoServico?.rotulo ? ` — ${os.enderecoServico.rotulo}` : ''}</p>
          <p className="font-medium text-gray-700">{os.enderecoServico?.endereco ?? os.ambiente.cliente.endereco}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <a href={mapaUrl(os.enderecoServico?.endereco ?? os.ambiente.cliente.endereco)} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-action text-white font-semibold rounded-lg">
              <Navigation size={12} /> Abrir no mapa
            </a>
            <a href={wazeUrl(os.enderecoServico?.endereco ?? os.ambiente.cliente.endereco)} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border text-gray-700 font-semibold rounded-lg">
              Waze
            </a>
            {os.ambiente.cliente.telefone && (
              <a href={`tel:${os.ambiente.cliente.telefone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-border text-gray-700 font-semibold rounded-lg">
                <Phone size={12} /> Ligar
              </a>
            )}
          </div>
        </div>

        {os.observacoesGerais && (
          <div className="mt-3 bg-gray-50 rounded-lg p-3 text-xs text-gray-600">
            <p className="font-bold uppercase tracking-wide text-gray-400 mb-1 text-[10px]">
              Obs. Gerais
            </p>
            {os.observacoesGerais}
          </div>
        )}

        {os.status === 'concluida' && os.assinaturaBase64 && (
          <div className="mt-3 border-t border-border pt-3">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1.5">
              Assinatura do cliente
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={os.assinaturaBase64}
              alt="Assinatura"
              className="h-16 border rounded-lg bg-white"
            />
          </div>
        )}
      </div>

      {/* Equipe da O.S. */}
      {(souAuxiliar || (os.auxiliares?.length ?? 0) > 0) && (
        <div className="bg-white rounded-2xl border border-border p-4 text-xs flex items-start gap-2.5">
          <Users size={14} className="text-primary/50 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            {souAuxiliar && <p className="font-semibold text-primary">Você é auxiliar nesta O.S.</p>}
            <p className="text-gray-600"><span className="text-gray-400">Responsável:</span> {os.tecnico?.nome ?? '—'}</p>
            {(os.auxiliares?.length ?? 0) > 0 && (
              <p className="text-gray-600"><span className="text-gray-400">Auxiliares:</span> {os.auxiliares!.map((a) => a.tecnico.nome ?? a.tecnico.email).join(', ')}</p>
            )}
          </div>
        </div>
      )}

      {souResponsavel && os.status !== 'concluida' && os.status !== 'cancelada' && <AvisosResponsavel osId={os.id} avisos={avisos.filter((a) => a.tipo !== 'continuacao') as never} />}

      {/* Parte interativa */}
      <OsExecucao
        key={os.itens.map((i) => i.id).join(',')}
        os={{ id: os.id, status: os.status, itens: os.itens, dataInicio: os.dataInicio, dataConclusao: os.dataConclusao, recebidoPor: os.recebidoPor, observacoesTecnico: os.observacoesTecnico, observacoesTecnicoPor: os.observacoesTecnicoPor, observacoesTecnicoEm: os.observacoesTecnicoEm, fotos }}
      />

      {souResponsavel && os.status !== 'cancelada' && <NaoConcluida osId={os.id} aberto={avisos.find((a) => a.tipo === 'continuacao' && !a.resolvidoEm) ?? null} />}
    </div>
  )
}
