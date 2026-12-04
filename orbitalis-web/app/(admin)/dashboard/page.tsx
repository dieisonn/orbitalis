import { Suspense } from 'react'
import { api } from '@/lib/api'
import { getRole, getEmpresaId } from '@/lib/auth'
import {
  CalendarClock, User, Wrench,
  AlertTriangle, CheckCircle2, Clock, DollarSign, Hammer, Timer,
  UserX, Cpu,
} from 'lucide-react'
import { Insight, Kpi } from '@/components/ui/dash'
import { OsChart } from '@/components/ui/os-chart'
import { CardCancelamentos } from '@/components/ui/card-cancelamentos'
import { YearSelector } from '@/components/ui/year-selector'
import { OnboardingCard } from '@/components/ui/onboarding-card'

type TaxaConclusao = { concluidas: number; total: number; percentual: number }
type Tecnico = {
  tecnicoId: string; nome: string; email: string
  total: number; concluiuUltimoMes: number; atrasadas: number; aIniciar: number
  eficiencia?: number | null; previstoMin?: number; realizadoMin?: number; osAvaliadas?: number
}
const horasMin = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m}min` }
type PlanoVencendo = { id: string; tipo: 'contrato' | 'plano'; dataFim: string | null; ativo: boolean; cliente: string }
type PlanosVencendo = { vermelho: PlanoVencendo[]; amarelo: PlanoVencendo[]; verde: PlanoVencendo[] }
type TopEquip = { id: string; nome: string; tipoEquipamento: string; cliente: string; totalCorretivas: number }
type OsSemTecnico = { id: string; numero: number | null; tipo: string; dataAgendamento: string; cliente: string; ambiente: string }

type Painel = {
  porStatus: Record<string, number>
  atrasadas: number
  taxaConclusao: TaxaConclusao
  porTecnico: Tecnico[]
  porTipoEquipamento: Record<string, number>
  planosVencendo: PlanosVencendo
  custoTotalMes: number
  taxaCorretivas: number
  tempoMedioAtendimento: number | null
  totalConcluidasRecente: number
  topEquipamentos: TopEquip[]
  osSemTecnico: OsSemTecnico[]
}
type Historico = {
  mes: string; aberta: number; agendada: number
  em_andamento: number; concluida: number; cancelada: number
}


const STATUS = [
  { key: 'aberta',       label: 'Abertas',      cor: '#3b82f6' },
  { key: 'em_andamento', label: 'Em andamento', cor: '#d98a1c' },
  { key: 'concluida',    label: 'Concluídas',   cor: '#2f9e6b' },
  { key: 'cancelada',    label: 'Canceladas',   cor: '#d64545' },
]

function fmtData(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR')
}

function fmtBRL(v: number) {
  if (v === 0) return '—'
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
}

type Props = { searchParams: Promise<{ ano?: string }> }

export default async function DashboardPage({ searchParams }: Props) {
  const { ano: anoParam } = await searchParams
  const anoAtual = new Date().getFullYear()
  const ano = anoParam ? Math.max(2020, Math.min(anoAtual + 1, Number(anoParam))) : anoAtual

  const defaultPainel: Painel = {
    porStatus: {}, atrasadas: 0,
    taxaConclusao: { concluidas: 0, total: 0, percentual: 0 },
    porTecnico: [], porTipoEquipamento: {},
    planosVencendo: { vermelho: [], amarelo: [], verde: [] },
    custoTotalMes: 0, taxaCorretivas: 0,
    tempoMedioAtendimento: null, totalConcluidasRecente: 0,
    topEquipamentos: [], osSemTecnico: [],
  }

  const [painel, historico, onboarding, role, empresaId, pendencias] = await Promise.all([
    api.get<Painel>('/ordens-servico/painel').catch(() => defaultPainel),
    api.get<Historico[]>(`/ordens-servico/historico?ano=${ano}`).catch(() => [] as Historico[]),
    api.get<{ etapas: Record<string, boolean> }>('/onboarding').catch(() => null),
    getRole(),
    getEmpresaId(),
    api.get<{ total: number }>('/pendencias/count').then((r) => r.total).catch(() => 0),
  ])

  const { porStatus, atrasadas, taxaConclusao, porTecnico, porTipoEquipamento, planosVencendo,
          custoTotalMes, taxaCorretivas, tempoMedioAtendimento, topEquipamentos, osSemTecnico } = painel

  const total = Object.values(porStatus).reduce<number>((s, n) => s + (n ?? 0), 0)
  const maxTecnico = porTecnico[0]?.total ?? 1

  const tiposOrdenados = Object.entries(porTipoEquipamento)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8)

  const todosPlanosVencendo = [
    ...planosVencendo.vermelho.map(p => ({ ...p, zone: 'red' as const })),
    ...planosVencendo.amarelo.map(p => ({ ...p, zone: 'yellow' as const })),
    ...planosVencendo.verde.map(p => ({ ...p, zone: 'green' as const })),
  ]

  return (
    <div className="max-w-[1400px] space-y-5">

      {/* Header */}
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Painel</h1>
        <p className="text-sm text-gray-500 mt-0.5">O que precisa da sua atenção hoje e como a operação está indo neste mês</p>
      </div>

      {pendencias > 0 && (
        <a href="/pendencias" className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm hover:bg-amber-100/70 transition-colors">
          <span className="text-amber-900"><strong>{pendencias}</strong> {pendencias === 1 ? 'pendência de envio' : 'pendências de envio'}: serviço sem orçamento, orçamento parado ou cobrança não enviada.</span>
          <span className="font-semibold text-primary shrink-0">Ver pendências →</span>
        </a>
      )}

      {/* Onboarding — só para admin, desaparece quando concluído ou dispensado */}
      {role === 'admin' && onboarding && (
        <OnboardingCard etapas={onboarding.etapas} empresaId={empresaId} />
      )}

      {/* Resumo do dia em linguagem simples */}
      {(() => {
        const pend = atrasadas + osSemTecnico.length
        return pend > 0 ? (
          <Insight tom={atrasadas > 0 ? 'vermelho' : 'ambar'} titulo="Precisa de atenção hoje">
            <div className="flex flex-wrap gap-2 mt-2">
              {atrasadas > 0 && (
                <a href="/ordens-servico?atrasadas=1" className="inline-flex items-center gap-2 rounded-lg bg-white/80 hover:bg-white px-3 py-1.5 text-sm font-medium text-red-700">
                  <AlertTriangle size={14} aria-hidden /> <b className="tabular-nums">{atrasadas}</b> O.S. {atrasadas === 1 ? 'atrasada' : 'atrasadas'} <span aria-hidden>→</span>
                </a>
              )}
              {osSemTecnico.length > 0 && (
                <a href="#sem-tecnico" className="inline-flex items-center gap-2 rounded-lg bg-white/80 hover:bg-white px-3 py-1.5 text-sm font-medium text-amber-800">
                  <UserX size={14} aria-hidden /> <b className="tabular-nums">{osSemTecnico.length}</b> sem técnico <span aria-hidden>→</span>
                </a>
              )}
            </div>
          </Insight>
        ) : (
          <Insight tom="verde" titulo="Tudo em dia">Nenhuma O.S. atrasada e todas têm técnico atribuído.</Insight>
        )
      })()}

      {/* Situação das O.S. */}
      <section className="bg-white border border-border rounded-2xl p-5" aria-label="Situação das ordens de serviço">
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-gray-900">Ordens de serviço</h2>
            <p className="text-xs text-gray-500 mt-1">Quantas O.S. existem em cada situação. Clique para ver a lista.</p>
          </div>
          <a href="/ordens-servico" className="text-xs font-medium text-action hover:underline shrink-0">Total: <b className="tabular-nums">{total}</b> →</a>
        </div>
        {total > 0 && (
          <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100 mb-4" role="img" aria-label="Proporção das O.S. por situação">
            {STATUS.map(({ key, label, cor }) => ((porStatus[key] ?? 0) > 0 ? <div key={key} title={`${label}: ${porStatus[key]}`} style={{ width: `${((porStatus[key] ?? 0) / total) * 100}%`, background: cor }} /> : null))}
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {STATUS.map(({ key, label, cor }) => (
            <a key={key} href={`/ordens-servico?status=${key}`} className="rounded-xl bg-gray-50 hover:bg-gray-100 transition px-4 py-3">
              <p className="text-[13px] text-gray-600 flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: cor }} />{label}</p>
              <p className="text-2xl font-bold tabular-nums text-gray-900 mt-1">{porStatus[key] ?? 0}</p>
            </a>
          ))}
        </div>
      </section>

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icone={CheckCircle2} tom={taxaConclusao.percentual >= 80 ? 'verde' : taxaConclusao.percentual >= 50 ? 'ambar' : 'vermelho'} rotulo="Conclusão no mês" valor={`${taxaConclusao.percentual}%`}
          progresso={{ pct: taxaConclusao.percentual }} detalhe={`${taxaConclusao.concluidas} de ${taxaConclusao.total} O.S. concluídas`} dica="Das O.S. previstas para este mês, quantas já foram concluídas. Acima de 80% é um bom ritmo." />
        <Kpi icone={Hammer} tom={taxaCorretivas >= 60 ? 'vermelho' : taxaCorretivas >= 40 ? 'ambar' : 'verde'} rotulo="Corretivas no mês" valor={`${taxaCorretivas}%`}
          progresso={{ pct: taxaCorretivas }} detalhe="do total de O.S. do mês" dica="Quanto menor, melhor: muitas corretivas significam que as preventivas não estão evitando quebras." />
        <Kpi icone={Timer} tom="azul" rotulo="Tempo médio de atendimento" valor={tempoMedioAtendimento != null ? `${tempoMedioAtendimento} d` : '—'} detalhe="do agendamento à conclusão" />
        <Kpi icone={DollarSign} tom="neutro" rotulo="Custo do mês" valor={fmtBRL(custoTotalMes)} detalhe={`${painel.totalConcluidasRecente} concluídas nos últimos 30 dias`} dica="Mão de obra + peças das O.S. do mês." />
      </div>

      {/* Gráfico + técnicos */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">

        <div className="xl:col-span-2 bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center justify-between mb-4">
            <div><h2 className="text-[15px] font-semibold text-gray-900">O.S. por mês</h2><p className="text-xs text-gray-500 mt-1">Quantas O.S. foram abertas e concluídas em cada mês do ano.</p></div>
            <Suspense>
              <YearSelector ano={ano} />
            </Suspense>
          </div>
          <OsChart data={historico} ano={ano} />
        </div>

        <div className="bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center gap-2 mb-4">
            <User size={14} className="text-gray-400" />
            <div><h2 className="text-[15px] font-semibold text-gray-900">Carga por técnico</h2><p className="text-xs text-gray-500 mt-0.5">O.S. ativas de cada um e como cumpriu o tempo previsto.</p></div>
          </div>
          {porTecnico.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">Nenhum técnico com O.S. ativa.</p>
          ) : (
            <div className="space-y-4">
              {porTecnico.map((t, idx) => (
                <div key={t.tecnicoId}>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[11px] text-gray-500 tabular-nums w-4 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm text-gray-700 truncate">{t.nome}</span>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-gray-900 ml-2 shrink-0">{t.total}</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 mt-1.5">
                    <div
                      className="bg-[#3b5bdb] h-2 rounded-full transition-all"
                      style={{ width: `${maxTecnico > 0 ? Math.round((t.total / maxTecnico) * 100) : 0}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
                    {t.concluiuUltimoMes > 0 && <span className="text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full">{t.concluiuUltimoMes} concluídas no mês</span>}
                    {t.atrasadas > 0 && <span className="text-red-800 bg-red-50 px-2 py-0.5 rounded-full">{t.atrasadas} atrasadas</span>}
                  </div>
                  {t.eficiencia != null && (
                    <div className="mt-2" title={`Tempo previsto na agenda ÷ tempo realizado (entrada → saída) nas O.S. concluídas este mês. Previsto ${horasMin(t.previstoMin ?? 0)} · realizado ${horasMin(t.realizadoMin ?? 0)} em ${t.osAvaliadas ?? 0} O.S.`}>
                      <div className="flex items-baseline justify-between text-[11px] text-gray-500">
                        <span>Eficiência (previsto ÷ realizado)</span>
                        <span className={`font-semibold tabular-nums ${t.eficiencia >= 100 ? 'text-emerald-700' : t.eficiencia >= 80 ? 'text-amber-700' : 'text-red-700'}`}>{t.eficiencia}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-1"><div className="h-full rounded-full" style={{ width: `${Math.min(100, t.eficiencia)}%`, background: t.eficiencia >= 100 ? '#2f9e6b' : t.eficiencia >= 80 ? '#d98a1c' : '#d64545' }} /></div>
                      <p className="text-[10px] text-gray-400 mt-0.5">{horasMin(t.previstoMin ?? 0)} previstas · {horasMin(t.realizadoMin ?? 0)} realizadas · {t.osAvaliadas ?? 0} O.S.</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="xl:col-span-3">
          <Suspense fallback={null}>
            <CardCancelamentos />
          </Suspense>
        </div>
      </div>

      {/* Planos vencendo + tipos de equipamento */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">

        {/* Planos */}
        <div className="bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center gap-2 mb-4">
            <CalendarClock size={14} className="text-gray-400" />
            <h2 className="text-[15px] font-semibold text-gray-900">Contratos e planos vencendo</h2>
            <span className="ml-auto text-xs text-gray-400 tabular-nums">
              {todosPlanosVencendo.length} total
            </span>
          </div>
          {todosPlanosVencendo.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Nenhum contrato ou plano vencendo nos próximos 90 dias.</p>
          ) : (
            <div className="divide-y divide-border/60">
              {todosPlanosVencendo.slice(0, 10).map((p) => (
                <div key={p.id} className="flex items-center gap-3 py-2">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    p.zone === 'red' ? 'bg-red-400' :
                    p.zone === 'yellow' ? 'bg-amber-400' : 'bg-emerald-400'
                  }`} />
                  <a href={p.tipo === 'contrato' ? `/contratos/${p.id}` : `/planos-manutencao/${p.id}`}
                    className="text-sm text-gray-700 hover:text-primary flex-1 truncate">
                    {p.cliente}
                    <span className="ml-1.5 text-[10px] text-gray-400 font-normal">{p.tipo === 'contrato' ? 'contrato' : 'plano'}</span>
                    {!p.ativo && <span className="ml-1.5 text-[10px] text-gray-400 font-normal">inativo</span>}
                  </a>
                  <span className="text-[11px] text-gray-400 tabular-nums shrink-0">{fmtData(p.dataFim)}</span>
                </div>
              ))}
              {todosPlanosVencendo.length > 10 && (
                <p className="text-xs text-gray-400 pt-2">+{todosPlanosVencendo.length - 10} mais</p>
              )}
            </div>
          )}
        </div>

        {/* Tipos de equipamento */}
        <div className="bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center gap-2 mb-4">
            <Wrench size={14} className="text-gray-400" />
            <h2 className="text-[15px] font-semibold text-gray-900">O.S. por tipo de equipamento</h2>
          </div>
          {tiposOrdenados.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Nenhuma O.S. com equipamento registrada.</p>
          ) : (
            <div className="space-y-3">
              {tiposOrdenados.map(([tipo, count]) => {
                const maxCount = tiposOrdenados[0][1]
                const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0
                return (
                  <div key={tipo}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm text-gray-600">{tipo}</span>
                      <span className="text-sm font-bold tabular-nums text-gray-900">{count}<span className="ml-1.5 text-xs font-normal text-gray-500">{Math.round((count / Math.max(1, tiposOrdenados.reduce((a, [, c]) => a + c, 0))) * 100)}%</span></span>
                    </div>
                    <div className="w-full bg-gray-100 rounded-full h-2">
                      <div className="bg-[#3b5bdb] h-2 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Top equipamentos problemáticos + OS sem técnico */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">

        {/* Top 5 equipamentos com mais corretivas (90 dias) */}
        <div className="bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center gap-2 mb-4">
            <Cpu size={14} className="text-gray-400" />
            <div><h2 className="text-[15px] font-semibold text-gray-900">Equipamentos que mais quebram</h2><p className="text-xs text-gray-500 mt-0.5">Mais corretivas nos últimos 90 dias. Vale revisar ou trocar.</p></div>
            <span className="ml-auto text-xs text-gray-400">últimos 90 dias</span>
          </div>
          {topEquipamentos.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Nenhuma corretiva registrada.</p>
          ) : (
            <div className="space-y-3">
              {topEquipamentos.map((eq, i) => (
                <div key={eq.id} className="flex items-center gap-3">
                  <span className="text-[11px] text-gray-500 tabular-nums w-4 shrink-0">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <a href={`/equipamentos/${eq.id}/historico`} className="flex-1 min-w-0 hover:text-primary transition-colors">
                    <p className="text-sm font-medium text-gray-800 truncate">{eq.nome}</p>
                    <p className="text-xs text-gray-400 truncate">{eq.tipoEquipamento}{eq.cliente ? ` · ${eq.cliente}` : ''}</p>
                  </a>
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                    eq.totalCorretivas >= 5 ? 'bg-red-100 text-red-700' :
                    eq.totalCorretivas >= 3 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-gray-100 text-gray-600'
                  }`}>
                    {eq.totalCorretivas}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* O.S. sem técnico atribuído */}
        <div id="sem-tecnico" className="scroll-mt-20 bg-white rounded-2xl border border-border p-5">
          <div className="flex items-center gap-2 mb-4">
            <UserX size={14} className="text-gray-400" />
            <h2 className="text-[15px] font-semibold text-gray-900">O.S. sem técnico</h2>
            <span className={`ml-auto text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${
              osSemTecnico.length > 0 ? 'bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-400'
            }`}>
              {osSemTecnico.length}
            </span>
          </div>
          {osSemTecnico.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">Todas as O.S. têm técnico atribuído.</p>
          ) : (
            <div className="divide-y divide-border/60">
              <a href="/ordens-servico?tecnicoId=sem" className="block pb-2 text-xs font-semibold text-primary hover:underline">
                Atribuir técnico em bloco (selecione várias na lista) →
              </a>
              {osSemTecnico.map((os) => {
                const num = os.numero != null ? `OS-${String(os.numero).padStart(4, '0')}` : `OS-${os.id.slice(0, 6).toUpperCase()}`
                const atrasada = new Date(os.dataAgendamento) < new Date()
                return (
                  <div key={os.id} className="flex items-center gap-3 py-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <a href={`/ordens-servico/${os.id}`} className="text-sm font-medium text-gray-800 hover:text-primary">
                          {num}
                        </a>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${os.tipo === 'corretiva' ? 'bg-red-50 text-red-600' : os.tipo === 'nao_se_aplica' ? 'bg-gray-100 text-gray-600' : 'bg-blue-50 text-blue-600'}`}>
                          {os.tipo === 'nao_se_aplica' ? 'não se aplica' : os.tipo}
                        </span>
                        {atrasada && <span className="text-[10px] text-red-500 font-semibold">atrasada</span>}
                      </div>
                      <p className="text-xs text-gray-400 truncate">{os.cliente} · {os.ambiente}</p>
                    </div>
                    <span className="text-[11px] text-gray-400 tabular-nums shrink-0">
                      {fmtData(os.dataAgendamento)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

    </div>
  )
}
