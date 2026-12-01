import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '@/lib/api'
import { CapacidadeChart, type DiaCap } from '@/components/ui/capacidade-chart'
import { fmtHoras } from '@/lib/horas'
import { CalendarCheck, Clock, Gauge, Target } from 'lucide-react'
import { Insight, Kpi, Seletor } from '@/components/ui/dash'
import { JornadaConfig, type Jornada } from './jornada-config'

import { ThOrdenavel } from '@/components/ui/th-ordenavel'
import { lerOrdem, ordenarLista, type Ordem } from '@/lib/ordenacao'

type Cap = {
  periodo: { de: string; ate: string }
  totais: {
    capacidadeMin: number; programadoMin: number; realizadoMin: number; capacidadeEmCampoMin: number
    ocupacao: number | null; eficiencia: number | null; programadoPassadoMin: number; programadoSemTecnicoMin: number
  }
  dias: (DiaCap & { capacidadeEmCampoMin: number })[]
  tecnicos: { id: string; nome: string; capacidadeMin: number; programadoMin: number; realizadoMin: number; diasEmCampo: number; ocupacao: number | null; eficiencia: number | null }[]
}

const utc = (iso: string) => new Date(`${iso}T12:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
const mais = (s: string, n: number) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d) }
const hojeBR = () => iso(new Date(Date.now() - 3 * 3600_000))
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const br = (s: string) => s.split('-').reverse().slice(0, 2).join('/')

function Mini({ pct, tom }: { pct: number | null; tom: string }) {
  if (pct === null) return <span className="block text-right text-gray-400">—</span>
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: tom }} /></div>
      <span className="tabular-nums w-10 text-right">{pct}%</span>
    </div>
  )
}

type Props = { searchParams: Promise<{ p?: string; d?: string; ordem?: string; dir?: string }> }

const PADRAO_ORDEM: Ordem = { ordem: '', dir: 'asc' }
type TecCap = Cap['tecnicos'][number]
const CAMPOS_TEC = {
  tecnico: (x: TecCap) => x.nome,
  disponivel: (x: TecCap) => x.capacidadeMin,
  programado: (x: TecCap) => x.programadoMin,
  realizado: (x: TecCap) => x.realizadoMin,
  ocupacao: (x: TecCap) => x.ocupacao,
  eficiencia: (x: TecCap) => x.eficiencia,
}

export default async function CapacidadePage({ searchParams }: Props) {
  const sp = await searchParams
  const { p, d } = sp
  const ordem = lerOrdem(sp, Object.keys(CAMPOS_TEC), PADRAO_ORDEM)
  const modo = p === 'semana' ? 'semana' : 'mes'
  const ref = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : hojeBR()

  let de: string, ate: string, ant: string, prox: string, titulo: string
  if (modo === 'semana') {
    const dt = utc(ref); const dow = (dt.getUTCDay() + 6) % 7 // segunda = 0
    de = mais(ref, -dow); ate = mais(de, 6); ant = mais(de, -7); prox = mais(de, 7)
    titulo = `Semana de ${br(de)} a ${br(ate)}`
  } else {
    const [y, m] = ref.split('-').map(Number)
    de = `${y}-${String(m).padStart(2, '0')}-01`
    ate = iso(new Date(Date.UTC(y, m, 0, 12)))
    ant = iso(new Date(Date.UTC(y, m - 2, 1, 12))); prox = iso(new Date(Date.UTC(y, m, 1, 12)))
    titulo = `${MESES[m - 1][0].toUpperCase()}${MESES[m - 1].slice(1)} de ${y}`
  }
  const href = (pp: string, dd: string) => `/capacidade?p=${pp}&d=${dd}`

  const [cap, jornada] = await Promise.all([
    api.get<Cap>(`/capacidade?de=${de}&ate=${ate}`).catch(() => null),
    api.get<Jornada>('/capacidade/jornada').catch(() => null),
  ])
  const t = cap?.totais

  return (
    <div className="max-w-[1200px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Capacidade de horas</h1>
          <p className="text-sm text-gray-500 mt-0.5">Quanto da equipe está disponível, quanto foi programado em O.S. e quanto foi realmente executado.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Seletor rotulo="Visão" atual={modo} itens={[{ chave: 'semana', rotulo: 'Semana', href: href('semana', ref) }, { chave: 'mes', rotulo: 'Mês', href: href('mes', ref) }]} />
          <div className="inline-flex items-center gap-1">
            <Link href={href(modo, ant)} aria-label="Período anterior" className="p-2 border border-border rounded-lg hover:bg-surface text-gray-600"><ChevronLeft size={16} /></Link>
            <span className="px-2 text-sm font-medium text-gray-800 min-w-44 text-center">{titulo}</span>
            <Link href={href(modo, prox)} aria-label="Próximo período" className="p-2 border border-border rounded-lg hover:bg-surface text-gray-600"><ChevronRight size={16} /></Link>
          </div>
        </div>
      </div>

      {!cap || !t ? (
        <div className="bg-white border border-border rounded-xl p-6 text-sm text-gray-500">Não foi possível carregar os dados agora.</div>
      ) : (
        <>
          {(() => {
            const dispo = t.capacidadeMin
            const pctProg = t.ocupacao
            const pctReal = dispo > 0 ? Math.round((t.realizadoMin / dispo) * 100) : null
            const ef = t.eficiencia
            const insight = dispo === 0
              ? null
              : (pctProg ?? 0) > 100
                ? { tom: 'vermelho' as const, titulo: 'Equipe sobrecarregada', texto: `Há mais horas programadas (${fmtHoras(t.programadoMin)}) do que disponíveis (${fmtHoras(dispo)}). Redistribua O.S. ou reforce a equipe.` }
                : (pctProg ?? 0) < 50
                  ? { tom: 'ambar' as const, titulo: 'Agenda com folga', texto: `Só ${pctProg}% das horas disponíveis estão programadas. Há espaço para encaixar mais serviços neste período.` }
                  : { tom: 'verde' as const, titulo: 'Agenda bem aproveitada', texto: `${pctProg}% das horas disponíveis estão programadas${ef !== null ? ` e ${ef}% do que já passou foi cumprido no tempo previsto` : ''}.` }
            return (
              <>
                {insight && <Insight tom={insight.tom} titulo={insight.titulo}>{insight.texto}</Insight>}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Kpi icone={Clock} tom="neutro" rotulo="Horas disponíveis" valor={fmtHoras(dispo)} detalhe="Quanto a equipe poderia trabalhar" dica="Por dia: jornada (9 h) do responsável principal + as horas de cada responsável extra em outra O.S. Dia útil sem O.S. conta 9 h. Auxiliares não somam." />
                  <Kpi icone={CalendarCheck} tom="azul" rotulo="Horas programadas" valor={fmtHoras(t.programadoMin)} progresso={{ pct: pctProg, legenda: 'programado sobre disponível' }} detalhe={pctProg === null ? '—' : `${pctProg}% do disponível`} dica="Duração dos eventos de agenda das O.S. (contada uma vez por O.S.)." />
                  <Kpi icone={Gauge} tom="verde" rotulo="Horas realizadas" valor={fmtHoras(t.realizadoMin)} progresso={{ pct: pctReal, legenda: 'realizado sobre disponível' }} detalhe={pctReal === null ? '—' : `${pctReal}% do disponível`} dica="Tempo entre entrada e saída registrado no fechamento das O.S. concluídas." />
                  <Kpi icone={Target} tom={ef === null ? 'neutro' : ef >= 85 ? 'verde' : ef >= 60 ? 'ambar' : 'vermelho'} rotulo="Eficiência operacional" valor={ef === null ? '—' : `${ef}%`} progresso={{ pct: ef }} detalhe="Do programado nos dias que já passaram, quanto foi cumprido no tempo previsto" dica="Por O.S. e dia: menor valor entre realizado e programado, dividido pelo programado. O.S. não concluída conta como não cumprida." />
                </div>
              </>
            )
          })()}

          <div className="bg-white border border-border rounded-2xl p-5">
            <h2 className="text-[15px] font-semibold text-gray-900">Dia a dia</h2>
            <p className="text-xs text-gray-500 mt-1 mb-4">Compare, em cada dia, a barra cinza (quanto dava para trabalhar), a azul (quanto foi programado) e a verde (quanto foi feito). Azul acima do cinza = dia sobrecarregado.</p>
            <CapacidadeChart dias={cap.dias} />
            {t.programadoSemTecnicoMin > 0 && (
              <p className="text-xs text-amber-700 mt-2">{fmtHoras(t.programadoSemTecnicoMin)} programadas em O.S. ainda sem técnico (entram no programado, mas não em nenhum técnico).</p>
            )}
          </div>

          <div className="bg-white border border-border rounded-2xl overflow-x-auto">
            <div className="px-5 pt-5"><h2 className="text-[15px] font-semibold text-gray-900">Por técnico</h2><p className="text-xs text-gray-500 mt-1">Ocupação = programado ÷ disponível. Eficiência = quanto do programado (dias passados) foi cumprido no tempo previsto.</p></div>
            <table className="w-full text-sm mt-2">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b border-border">
                  <ThOrdenavel campo="tecnico" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Técnico</ThOrdenavel>
                  <ThOrdenavel campo="disponivel" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Disponível</ThOrdenavel>
                  <ThOrdenavel campo="programado" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Programado</ThOrdenavel>
                  <ThOrdenavel campo="realizado" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Realizado</ThOrdenavel>
                  <ThOrdenavel campo="ocupacao" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Ocupação</ThOrdenavel>
                  <ThOrdenavel campo="eficiencia" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Eficiência operacional</ThOrdenavel>
                </tr>
              </thead>
              <tbody>
                {cap.tecnicos.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-center text-gray-500">Sem horas no período.</td></tr>}
                {ordenarLista(cap.tecnicos, ordem, CAMPOS_TEC).map((x) => (
                  <tr key={x.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-2.5 text-gray-800">{x.nome}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{fmtHoras(x.capacidadeMin)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{fmtHoras(x.programadoMin)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{fmtHoras(x.realizadoMin)}</td>
                    <td className="px-4 py-2.5"><Mini pct={x.ocupacao} tom={x.ocupacao !== null && x.ocupacao > 100 ? '#d64545' : '#3b5bdb'} /></td>
                    <td className="px-4 py-2.5"><Mini pct={x.eficiencia} tom={x.eficiencia === null ? '#64748b' : x.eficiencia >= 85 ? '#2f9e6b' : x.eficiencia >= 60 ? '#d98a1c' : '#d64545'} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-4 py-3 text-[11px] text-gray-500 border-t border-border">
              Conta só O.S. (eventos sem O.S. não entram). Programado e realizado contam uma vez por O.S., no responsável; auxiliares não multiplicam horas. Realizado = entrada e saída registradas no fechamento, só O.S. concluídas.
            </p>
          </div>
        </>
      )}

      {jornada && (
        <details className="bg-white border border-border rounded-xl p-4">
          <summary className="font-semibold text-gray-900 cursor-pointer">Configurar jornada, folgas e ajustes</summary>
          <div className="mt-4"><JornadaConfig jornada={jornada} /></div>
        </details>
      )}
    </div>
  )
}
