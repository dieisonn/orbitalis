import Link from 'next/link'
import { api } from '@/lib/api'
import { PRIORIDADES_OS } from '@/lib/prioridade-os'
import { PrioridadeSelect } from './prioridade-select'

type Os = {
  id: string; numero: number | null; status: string; prioridade?: string; dataAgendamento: string
  ambiente: { nome: string; cliente: { razaoSocial: string; nomeFantasia: string | null } | null }
  tecnico: { nome: string | null; email: string } | null
  tipoServico: { sigla: string; nome: string; corHex: string } | null
}

const PESO: Record<string, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3 }
const dia = (d: string) => d.slice(0, 10)
const br = (d: string) => dia(d).split('-').reverse().join('/')

export default async function PrazosPage({ searchParams }: { searchParams: Promise<{ prioridade?: string }> }) {
  const { prioridade } = await searchParams
  const qs = new URLSearchParams({ perPage: '200', orderBy: 'data_asc' })
  if (prioridade) qs.set('prioridade', prioridade)
  const todas = await Promise.all(['aberta', 'agendada', 'em_andamento'].map((s) => api.get<{ data: Os[] }>(`/ordens-servico?${qs}&status=${s}`).then((r) => r.data).catch(() => [] as Os[]))).then((l) => l.flat())
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10)
  const em7 = new Date(Date.now() - 3 * 3600_000 + 7 * 86400_000).toISOString().slice(0, 10)
  const ord = (a: Os, b: Os) => (PESO[a.prioridade ?? 'normal'] - PESO[b.prioridade ?? 'normal']) || dia(a.dataAgendamento).localeCompare(dia(b.dataAgendamento))
  const grupos = [
    { t: 'Atrasadas', cor: 'text-red-700', itens: todas.filter((o) => dia(o.dataAgendamento) < hoje).sort(ord) },
    { t: 'Hoje', cor: 'text-primary', itens: todas.filter((o) => dia(o.dataAgendamento) === hoje).sort(ord) },
    { t: 'Próximos 7 dias', cor: 'text-gray-900', itens: todas.filter((o) => dia(o.dataAgendamento) > hoje && dia(o.dataAgendamento) <= em7).sort(ord) },
    { t: 'Mais adiante', cor: 'text-gray-600', itens: todas.filter((o) => dia(o.dataAgendamento) > em7).sort(ord) },
  ]
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">O.S. por prazo e prioridade</h1>
          <p className="text-sm text-gray-500 mt-1">O que está em aberto, do mais atrasado ao mais distante. Dentro de cada faixa, as mais urgentes vêm primeiro.</p>
        </div>
        <Link href="/ordens-servico" className="text-sm text-primary hover:underline">← Lista completa</Link>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Link href="/ordens-servico/prazos" className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${!prioridade ? 'bg-primary text-white border-primary' : 'border-border text-gray-700 hover:bg-surface'}`}>Todas</Link>
        {PRIORIDADES_OS.map((p) => <Link key={p.valor} href={`/ordens-servico/prazos?prioridade=${p.valor}`} className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${prioridade === p.valor ? 'bg-primary text-white border-primary' : 'border-border text-gray-700 hover:bg-surface'}`}>{p.rotulo}</Link>)}
      </div>
      {grupos.map((g) => (
        <section key={g.t} className="bg-white border border-border rounded-xl overflow-hidden">
          <h2 className={`px-5 py-3 border-b border-border text-sm font-semibold ${g.cor}`}>{g.t} <span className="font-normal text-gray-500">· {g.itens.length}</span></h2>
          {g.itens.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Nada por aqui.</p> : (
            <ul className="divide-y divide-border">
              {g.itens.map((o) => (
                <li key={o.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <Link href={`/ordens-servico/${o.id}`} className="font-semibold text-gray-900 hover:text-action w-24">{o.tipoServico?.sigla ?? 'OS'}-{String(o.numero ?? 0).padStart(4, '0')}</Link>
                  <span className="flex-1 min-w-48 text-gray-700">{o.ambiente.cliente ? (o.ambiente.cliente.nomeFantasia ?? o.ambiente.cliente.razaoSocial) : '—'} <span className="text-gray-400">· {o.ambiente.nome}</span></span>
                  <span className="text-gray-500 w-24">{br(o.dataAgendamento)}</span>
                  <span className="text-gray-500 w-32 truncate">{o.tecnico ? (o.tecnico.nome ?? o.tecnico.email) : 'Sem técnico'}</span>
                  <PrioridadeSelect osId={o.id} valor={o.prioridade ?? 'normal'} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
