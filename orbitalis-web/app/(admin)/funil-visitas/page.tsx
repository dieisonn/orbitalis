import Link from 'next/link'
import { api } from '@/lib/api'
import { BadgeDollarSign, CheckCircle2, ClipboardList, Filter, Hourglass, XCircle } from 'lucide-react'
import { BarraH, Insight, Kpi, Secao } from '@/components/ui/dash'
import { VincularAntigos, type Sugestao } from './vincular-antigos'

import { ThOrdenavel } from '@/components/ui/th-ordenavel'
import { lerOrdem, ordenarLista, type Ordem } from '@/lib/ordenacao'

type Orc = {
  id: string; numero: number; status: string; titulo: string; valor: number
  ordemServico: { id: string; numero: number | null; sigla: string } | null
}
type Visita = {
  id: string; numero: number | null; sigla: string; dataConclusao: string | null
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  tecnico: string | null
  resultado: 'fechada' | 'em_aberto' | 'perdida' | 'sem_orcamento'
  valor: number
  orcamentos: Orc[]
}
type Funil = {
  periodo: { de: string; ate: string }
  tiposVisita?: number
  totais: {
    visitas: number; comOrcamento: number; fechadas: number; emAberto: number
    perdidas: number; semOrcamento: number; taxaConversao: number | null
    valorFechado: number; valorEmAberto: number
  }
  visitas: Visita[]
}

const RES: Record<Visita['resultado'], { label: string; cls: string }> = {
  fechada: { label: 'Serviço fechado', cls: 'bg-green-50 text-green-700' },
  em_aberto: { label: 'Orçamento em aberto', cls: 'bg-blue-50 text-blue-700' },
  perdida: { label: 'Não fechou', cls: 'bg-red-50 text-red-600' },
  sem_orcamento: { label: 'Sem orçamento', cls: 'bg-gray-100 text-gray-600' },
}
const FILTROS = [
  ['', 'Todas'], ['fechada', 'Fechadas'], ['em_aberto', 'Em aberto'], ['perdida', 'Não fecharam'], ['sem_orcamento', 'Sem orçamento'],
] as const

const brl = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (sigla: string, n: number | null) => `${sigla}-${String(n ?? 0).padStart(4, '0')}`
const iso = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10)

type Props = { searchParams: Promise<{ de?: string; ate?: string; r?: string; ordem?: string; dir?: string }> }

const PADRAO_ORDEM: Ordem = { ordem: '', dir: 'asc' }
const CAMPOS_VISITA = {
  visita: (v: Visita) => (v.dataConclusao ? new Date(v.dataConclusao) : null),
  cliente: (v: Visita) => v.cliente.nomeFantasia || v.cliente.razaoSocial,
  tecnico: (v: Visita) => v.tecnico,
  resultado: (v: Visita) => RES[v.resultado].label,
  orcamento: (v: Visita) => v.orcamentos[0]?.numero ?? null,
  valor: (v: Visita) => v.valor,
}

export default async function FunilVisitasPage({ searchParams }: Props) {
  const sp = await searchParams
  const { de: deP, ate: ateP, r } = sp
  const ordem = lerOrdem(sp, Object.keys(CAMPOS_VISITA), PADRAO_ORDEM)
  const hoje = new Date()
  const ate = ateP || iso(hoje)
  const de = deP || iso(new Date(hoje.getTime() - 90 * 86400_000))

  const f = await api.get<Funil>(`/orcamentos/funil?de=${de}&ate=${ate}`).catch(() => null)
  const vinculos = await api.get<{ sugestoes: Sugestao[] }>('/orcamentos/funil/vinculos').catch(() => ({ sugestoes: [] as Sugestao[] }))
  const lista = ordenarLista((f?.visitas ?? []).filter((v) => !r || v.resultado === r), ordem, CAMPOS_VISITA)
  const t = f?.totais
  const qs = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ de, ate, ...extra })
    return `/funil-visitas?${p.toString()}`
  }

  return (
    <div className="max-w-[1200px] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Funil de visitas</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            Das visitas concluídas, quantas viraram orçamento e serviço fechado.
          </p>
        </div>
        <form className="flex flex-wrap items-end gap-2" action="/funil-visitas">
          <label className="text-xs text-gray-500">De
            <input type="date" name="de" defaultValue={de} className="block mt-1 px-3 py-2 text-sm bg-surface border border-border rounded-lg" />
          </label>
          <label className="text-xs text-gray-500">Até
            <input type="date" name="ate" defaultValue={ate} className="block mt-1 px-3 py-2 text-sm bg-surface border border-border rounded-lg" />
          </label>
          <button className="px-4 py-2 text-sm font-medium bg-primary text-white rounded-lg">Filtrar</button>
        </form>
      </div>

      <VincularAntigos key={vinculos.sugestoes.length} sugestoes={vinculos.sugestoes} />

      {!t ? (
        <div className="bg-white border border-border rounded-xl p-6 text-sm text-gray-500">Não foi possível carregar o funil agora.</div>
      ) : (
        <>
          {(() => {
            const pct = (x: number, base: number) => (base > 0 ? Math.round((x / base) * 100) : 0)
            const conv = t.comOrcamento > 0 ? pct(t.fechadas, t.comOrcamento) : null
            const gargalo = t.visitas > 0 && pct(t.comOrcamento, t.visitas) < 60
              ? { tom: 'ambar' as const, titulo: 'Onde o funil vaza', texto: `${t.semOrcamento} de ${t.visitas} visitas (${pct(t.semOrcamento, t.visitas)}%) não geraram orçamento. Esse é o maior ponto de perda: vale revisar essas visitas.` }
              : t.comOrcamento > 0 && (conv ?? 0) < 40
                ? { tom: 'ambar' as const, titulo: 'Onde o funil vaza', texto: `${t.comOrcamento} visitas viraram orçamento, mas só ${conv}% fecharam. O gargalo está no fechamento: acompanhe os orçamentos em aberto e os que não fecharam.` }
                : { tom: 'verde' as const, titulo: 'Funil saudável', texto: t.visitas > 0 ? `De ${t.visitas} visitas, ${t.fechadas} viraram serviço (${pct(t.fechadas, t.visitas)}%).` : 'Sem visitas no período.' }
            return (
              <>
                {t.visitas > 0 && <Insight tom={gargalo.tom} titulo={gargalo.titulo}>{gargalo.texto}</Insight>}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Kpi icone={ClipboardList} rotulo="Visitas concluídas" valor={String(t.visitas)} detalhe="Ponto de partida do funil" dica="Ordens de serviço do tipo visita que foram concluídas no período." />
                  <Kpi icone={Hourglass} tom="azul" rotulo="Geraram orçamento" valor={String(t.comOrcamento)} progresso={{ pct: pct(t.comOrcamento, t.visitas), legenda: 'visitas com orçamento' }} detalhe={`${pct(t.comOrcamento, t.visitas)}% das visitas`} />
                  <Kpi icone={CheckCircle2} tom="verde" rotulo="Serviços fechados" valor={String(t.fechadas)} progresso={{ pct: conv }} detalhe={conv === null ? '—' : `${conv}% dos orçamentos fecharam`} dica="Taxa de conversão: fechados ÷ visitas que geraram orçamento." />
                  <Kpi icone={BadgeDollarSign} tom="verde" rotulo="Valor fechado" valor={brl(t.valorFechado)} detalhe={t.valorEmAberto > 0 ? `${brl(t.valorEmAberto)} ainda em aberto` : 'nada em aberto'} />
                </div>
                {t.visitas > 0 && (
                  <Secao titulo="O caminho da visita até o serviço" comoLer="Cada barra mostra quantas visitas chegaram àquela etapa, em relação ao total de visitas do período.">
                    <BarraH rotulo="1. Visitas concluídas" valor={String(t.visitas)} texto="100%" pct={100} tom="neutro" />
                    <BarraH rotulo="2. Geraram orçamento" valor={String(t.comOrcamento)} texto={`${pct(t.comOrcamento, t.visitas)}%`} pct={pct(t.comOrcamento, t.visitas)} tom="azul" />
                    <BarraH rotulo="3. Serviço fechado" valor={String(t.fechadas)} texto={`${pct(t.fechadas, t.visitas)}%`} pct={pct(t.fechadas, t.visitas)} tom="verde" />
                    <div className="mt-4 flex flex-wrap gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 text-blue-700 px-2.5 py-1"><Hourglass size={12} aria-hidden />{t.emAberto} em aberto</span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 text-red-700 px-2.5 py-1"><XCircle size={12} aria-hidden />{t.perdidas} não fecharam</span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 text-gray-600 px-2.5 py-1">{t.semOrcamento} sem orçamento</span>
                    </div>
                  </Secao>
                )}
              </>
            )
          })()}

          <div className="flex flex-wrap gap-2">
            {FILTROS.map(([k, label]) => (
              <Link
                key={k} href={qs(k ? { r: k } : {})}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full border transition ${(r ?? '') === k ? 'bg-primary text-white border-primary' : 'bg-white text-gray-600 border-border hover:bg-gray-50'}`}
              >
                {label}
              </Link>
            ))}
          </div>

          <div className="bg-white border border-border rounded-xl overflow-x-auto">
            {lista.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-500">
                <Filter size={20} className="mx-auto mb-2 text-gray-400" />
                {t.visitas === 0
                  ? (f?.tiposVisita === 0
                      ? <>Nenhum tipo de serviço está marcado como <b>visita</b>. Abra <Link href="/servicos" className="text-primary underline">Serviços</Link>, edite o tipo (ex.: Visita técnica) e marque “É uma visita (avaliação antes do serviço)”. Depois, ao criar o orçamento, escolha a visita de origem.</>
                      : 'Nenhuma visita concluída no período. Conclua a O.S. de visita e, ao criar o orçamento, escolha a visita de origem.')
                  : 'Nenhuma visita neste filtro.'}
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500 border-b border-border">
                    <ThOrdenavel campo="visita" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Visita</ThOrdenavel>
                    <ThOrdenavel campo="cliente" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Cliente</ThOrdenavel>
                    <ThOrdenavel campo="tecnico" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Técnico</ThOrdenavel>
                    <ThOrdenavel campo="resultado" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Resultado</ThOrdenavel>
                    <ThOrdenavel campo="orcamento" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium">Orçamento / O.S.</ThOrdenavel>
                    <ThOrdenavel campo="valor" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-2.5 font-medium text-right">Valor</ThOrdenavel>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((v) => (
                    <tr key={v.id} className="border-b border-border last:border-0 align-top">
                      <td className="px-4 py-3">
                        <Link href={`/ordens-servico/${v.id}`} className="font-medium text-primary hover:underline">{num(v.sigla, v.numero)}</Link>
                        <p className="text-[11px] text-gray-500">{v.dataConclusao ? new Date(v.dataConclusao).toLocaleDateString('pt-BR') : '—'}</p>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{v.cliente.nomeFantasia || v.cliente.razaoSocial}</td>
                      <td className="px-4 py-3 text-gray-600">{v.tecnico ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium ${RES[v.resultado].cls}`}>{RES[v.resultado].label}</span>
                      </td>
                      <td className="px-4 py-3 space-y-1">
                        {v.orcamentos.length === 0 && <span className="text-gray-400">—</span>}
                        {v.orcamentos.map((o) => (
                          <div key={o.id} className="text-xs text-gray-600">
                            <Link href={`/orcamentos/${o.id}`} className="text-primary hover:underline">Orç. #{o.numero}</Link>
                            <span className="text-gray-400"> · {o.status}</span>
                            {o.ordemServico && (
                              <> · <Link href={`/ordens-servico/${o.ordemServico.id}`} className="text-primary hover:underline">{num(o.ordemServico.sigla, o.ordemServico.numero)}</Link></>
                            )}
                          </div>
                        ))}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-gray-800">{v.valor > 0 ? brl(v.valor) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  )
}
