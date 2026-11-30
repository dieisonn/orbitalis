import Link from 'next/link'
import { api } from '@/lib/api'
import { logout } from '@/lib/auth'
import { AcoesAssinatura } from './acoes'

export const metadata = { title: 'Assinatura — Orbitalis' }

type Pag = { id: string; valor: number; vencimento: string; status: string; pagoEm: string | null; urlFatura: string | null }
type Detalhes = {
  status: 'isenta' | 'trial' | 'ativa' | 'cancelada'; acessoAte: string | null; diasRestantes: number | null; bloqueada: boolean
  plano: { nome: string; valor: number | null }; cobrancaConfigurada: boolean; temAssinatura: boolean; pagamentos: Pag[]
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (s: string | null) => (s ? new Date(s).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : '—')
const ROTULO: Record<string, string> = { pendente: 'Em aberto', pago: 'Pago', vencido: 'Vencido', estornado: 'Estornado', cancelado: 'Cancelado' }
const COR: Record<string, string> = { pendente: 'bg-blue-50 text-blue-700', pago: 'bg-green-50 text-green-700', vencido: 'bg-red-50 text-red-700', estornado: 'bg-gray-100 text-gray-600', cancelado: 'bg-gray-100 text-gray-600' }

export default async function AssinaturaPage() {
  let d: Detalhes | null = null
  let soSituacao: { bloqueada: boolean; status: string } | null = null
  try { d = await api.get<Detalhes>('/cobranca') } catch {
    soSituacao = await api.get<{ bloqueada: boolean; status: string }>('/cobranca/situacao').catch(() => null)
  }

  const bloqueada = d?.bloqueada ?? soSituacao?.bloqueada ?? false
  const titulo = bloqueada ? 'Sua assinatura precisa de atenção' : 'Assinatura'

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{titulo}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {bloqueada ? 'O acesso ao Orbitalis está pausado até a regularização. Seus dados continuam guardados.' : 'Plano, pagamentos e faturas da sua empresa.'}
          </p>
        </div>

        {!d ? (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-sm text-gray-700">
            {bloqueada ? 'A assinatura da empresa está vencida. Peça ao administrador da conta para regularizar.' : 'Somente administradores veem os detalhes da assinatura.'}
          </div>
        ) : (
          <>
            <section className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-wide text-gray-400">Plano</p>
                  <p className="text-lg font-semibold text-gray-900">{d.plano.nome}{d.plano.valor ? ` · ${brl(d.plano.valor)}/mês` : ''}</p>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-medium ${d.bloqueada ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
                  {d.status === 'isenta' ? 'Conta isenta' : d.status === 'trial' ? 'Teste grátis' : d.status === 'cancelada' ? 'Renovação cancelada' : 'Assinatura ativa'}
                </span>
              </div>
              {d.status !== 'isenta' && (
                <p className="text-sm text-gray-600">
                  {d.bloqueada ? `Acesso encerrado em ${data(d.acessoAte)}.` : `Acesso garantido até ${data(d.acessoAte)}${d.diasRestantes !== null ? ` (${d.diasRestantes} dia(s))` : ''}.`}
                </p>
              )}
              {d.status !== 'isenta' && <AcoesAssinatura temAssinatura={d.temAssinatura} status={d.status} configurada={d.cobrancaConfigurada} />}
            </section>

            {d.pagamentos.length > 0 && (
              <section className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 text-sm font-semibold text-gray-800">Faturas</div>
                <ul className="divide-y divide-gray-100 text-sm">
                  {d.pagamentos.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <span className="text-gray-700">Vencimento {data(p.vencimento)} · {brl(p.valor)}</span>
                      <span className="flex items-center gap-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${COR[p.status] ?? ''}`}>{ROTULO[p.status] ?? p.status}</span>
                        {p.urlFatura && p.status !== 'cancelado' && <a href={p.urlFatura} target="_blank" rel="noopener noreferrer" className="text-primary font-medium hover:underline">{p.status === 'pago' ? 'Comprovante' : 'Pagar'}</a>}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        <div className="flex items-center justify-between text-sm text-gray-500">
          {!bloqueada ? <Link href="/dashboard" className="hover:underline">← Voltar ao sistema</Link> : <span />}
          <form action={logout}><button className="hover:underline">Sair</button></form>
        </div>
      </div>
    </div>
  )
}
