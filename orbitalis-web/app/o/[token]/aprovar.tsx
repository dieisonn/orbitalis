'use client'
import { useState } from 'react'
import { CheckCircle, XCircle, Loader2, Download, Phone, Mail, Globe, MapPin, CalendarClock, ShieldCheck } from 'lucide-react'

type OrcItem = { id: string; observacao?: string | null; descricao: string; quantidade: number; unidade: string; precoUnitario: number }
type Empresa = {
  nome: string; fantasia?: string | null; cnpj?: string | null; telefone?: string | null; email?: string | null
  site?: string | null; endereco?: string | null; cidade?: string | null; uf?: string | null
  logoUrl?: string | null; corPrimaria?: string | null
}
type Orc = {
  id: string; numero: number; status: string; titulo: string; validadeDias: number; observacoes: string | null; criadoEm: string
  cliente: { razaoSocial: string; nomeFantasia: string | null }
  itens: OrcItem[]
  totais: { subtotal: number; descontoValor: number; frete: number; total: number }
  descontoTipo?: string; desconto?: number | string; formaPagamento?: string | null
  parcelas?: { id?: string; numero: number; vencimento: string | null; valor: number | string }[]
  empresa?: Empresa | null
}

function fmtBRL(v: number | string) { return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }
const corValida = (c?: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#16226b')

export function AprovarOrcamento({ orc, token }: { orc: Orc; token: string }) {
  const [status, setStatus] = useState(orc.status)
  const [loading, setLoading] = useState<'aprovar' | 'rejeitar' | null>(null)
  const [erro, setErro] = useState('')
  const [confirmarRecusa, setConfirmarRecusa] = useState(false)

  const emp = orc.empresa
  const cor = corValida(emp?.corPrimaria)
  const nomeEmp = emp?.fantasia || emp?.nome || 'Proposta comercial'
  const numero = `ORC-${String(orc.numero).padStart(4, '0')}`
  const cliente = orc.cliente.nomeFantasia ?? orc.cliente.razaoSocial
  const t = orc.totais
  const validade = new Date(new Date(orc.criadoEm).getTime() + orc.validadeDias * 86400000)
  const expirada = validade.getTime() < Date.now()
  const local = [emp?.cidade, emp?.uf].filter(Boolean).join(' / ')
  const arquivoHref = `/api/orcamentos/publico/${token}/arquivo`

  async function acao(tipo: 'aprovar' | 'rejeitar') {
    setLoading(tipo); setErro('')
    try {
      const res = await fetch(`/api/orcamentos/publico/${token}/${tipo}`, { method: 'POST' })
      if (res.ok) setStatus(tipo === 'aprovar' ? 'aprovado' : 'rejeitado')
      else setErro('Não foi possível registrar sua resposta agora. Tente novamente em instantes.')
    } catch {
      setErro('Sem conexão. Verifique sua internet e tente novamente.')
    } finally {
      setLoading(null)
    }
  }

  const Logo = ({ grande }: { grande?: boolean }) =>
    emp?.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={emp.logoUrl} alt={nomeEmp} className={`${grande ? 'h-16' : 'h-12'} w-auto max-w-[220px] object-contain bg-white rounded-lg p-1.5`} />
    ) : (
      <div className="h-12 px-4 rounded-lg bg-white/15 text-white font-bold flex items-center text-lg">{nomeEmp}</div>
    )

  const Rodape = () => (
    <footer className="text-center text-xs text-gray-400 py-8 space-y-1">
      <p className="font-medium text-gray-500">{nomeEmp}{emp?.cnpj ? ` · CNPJ ${emp.cnpj}` : ''}</p>
      <p className="flex items-center justify-center gap-1"><ShieldCheck size={12} /> Proposta digital segura · {numero}</p>
    </footer>
  )

  const Topo = () => (
    <header style={{ background: `linear-gradient(135deg, ${cor}, ${cor}dd)` }} className="text-white">
      <div className="max-w-3xl mx-auto px-5 pt-8 pb-14 flex flex-wrap items-center justify-between gap-4">
        <Logo grande />
        <div className="text-right text-xs space-y-1 opacity-90">
          {emp?.telefone && <p className="flex items-center justify-end gap-1.5"><Phone size={12} /> {emp.telefone}</p>}
          {emp?.email && <p className="flex items-center justify-end gap-1.5"><Mail size={12} /> {emp.email}</p>}
          {emp?.site && <p className="flex items-center justify-end gap-1.5"><Globe size={12} /> {emp.site}</p>}
          {local && <p className="flex items-center justify-end gap-1.5"><MapPin size={12} /> {local}</p>}
        </div>
      </div>
    </header>
  )

  function Resultado({ ok }: { ok: boolean }) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Topo />
        <main className="max-w-xl mx-auto px-5 -mt-8">
          <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-8 text-center">
            {ok ? <CheckCircle size={56} className="text-green-500 mx-auto mb-4" /> : <XCircle size={56} className="text-gray-400 mx-auto mb-4" />}
            <h1 className="text-2xl font-bold text-gray-900 mb-2">{ok ? 'Proposta aprovada!' : 'Resposta registrada'}</h1>
            <p className="text-gray-600 text-sm leading-relaxed">
              {ok
                ? <>Muito obrigado pela confiança, <b>{cliente}</b>! A equipe da <b>{nomeEmp}</b> já foi avisada e entrará em contato em breve para combinar os próximos passos.</>
                : <>Registramos que a proposta <b>{numero}</b> não seguirá adiante. Se quiser rever valores ou condições, fale com a <b>{nomeEmp}</b> — será um prazer ajudar.</>}
            </p>
            <a href={arquivoHref} className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50">
              <Download size={16} /> Baixar cópia da proposta (PDF)
            </a>
          </div>
          <Rodape />
        </main>
      </div>
    )
  }

  if (status === 'aprovado') return <Resultado ok />
  if (status === 'rejeitado') return <Resultado ok={false} />

  if (status !== 'enviado') {
    return (
      <div className="min-h-screen bg-slate-50">
        <Topo />
        <main className="max-w-xl mx-auto px-5 -mt-8">
          <div className="bg-white rounded-2xl shadow-lg border border-gray-100 p-8 text-center">
            <p className="text-gray-700 font-medium">Esta proposta não está disponível para resposta.</p>
            <p className="text-gray-500 text-sm mt-1">Fale com a {nomeEmp} para receber uma proposta atualizada.</p>
            <a href={arquivoHref} className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50">
              <Download size={16} /> Baixar PDF
            </a>
          </div>
          <Rodape />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Topo />
      <main className="max-w-3xl mx-auto px-4 sm:px-5 -mt-8 space-y-5">
        {/* Identificação */}
        <section className="bg-white rounded-2xl shadow-lg border border-gray-100 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider uppercase" style={{ color: cor }}>Proposta comercial · {numero}</p>
              <h1 className="text-2xl font-bold text-gray-900 mt-1">{orc.titulo}</h1>
              <p className="text-sm text-gray-500 mt-1">Preparada para <b className="text-gray-700">{cliente}</b></p>
            </div>
            <a href={arquivoHref} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50 shrink-0">
              <Download size={16} /> Baixar PDF
            </a>
          </div>
          <div className={`mt-4 inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full ${expirada ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
            <CalendarClock size={13} />
            {expirada ? `Validade encerrada em ${validade.toLocaleDateString('pt-BR')} — confirme valores com a ${nomeEmp}` : `Válida até ${validade.toLocaleDateString('pt-BR')}`}
          </div>
        </section>

        {/* Itens */}
        <section className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-100 text-sm font-semibold text-gray-800">Itens da proposta</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-gray-500 uppercase">
                <tr>
                  <th className="px-5 py-2.5 text-left font-semibold">Descrição</th>
                  <th className="px-3 py-2.5 text-right font-semibold hidden sm:table-cell">Qtd</th>
                  <th className="px-3 py-2.5 text-right font-semibold hidden sm:table-cell">Unitário</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orc.itens.map((item) => (
                  <tr key={item.id}>
                    <td className="px-5 py-3 text-gray-800">
                      {item.descricao}
                      {item.observacao && <span className="block text-xs italic text-gray-500">Obs.: {item.observacao}</span>}
                      <span className="sm:hidden block text-xs text-gray-400">{Number(item.quantidade)} {item.unidade} × {fmtBRL(item.precoUnitario)}</span>
                    </td>
                    <td className="px-3 py-3 text-right text-gray-500 hidden sm:table-cell whitespace-nowrap">{Number(item.quantidade)} {item.unidade}</td>
                    <td className="px-3 py-3 text-right text-gray-500 hidden sm:table-cell whitespace-nowrap">{fmtBRL(item.precoUnitario)}</td>
                    <td className="px-5 py-3 text-right font-medium text-gray-900 whitespace-nowrap">{fmtBRL(Math.round(Number(item.quantidade) * Number(item.precoUnitario) * 100) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-5 py-4 bg-slate-50 border-t border-gray-100 space-y-1 text-sm">
            {(t.descontoValor > 0 || t.frete > 0) && (
              <div className="flex justify-between text-gray-500"><span>Subtotal</span><span>{fmtBRL(t.subtotal)}</span></div>
            )}
            {t.descontoValor > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Desconto{orc.descontoTipo === 'percentual' ? ` (${Number(orc.desconto)}%)` : ''}</span>
                <span className="text-red-600">− {fmtBRL(t.descontoValor)}</span>
              </div>
            )}
            {t.frete > 0 && (
              <div className="flex justify-between text-gray-500"><span>Frete / despesas</span><span>{fmtBRL(t.frete)}</span></div>
            )}
            <div className="flex justify-between items-baseline pt-2">
              <span className="font-semibold text-gray-700">Total da proposta</span>
              <span className="text-2xl font-bold" style={{ color: cor }}>{fmtBRL(t.total)}</span>
            </div>
          </div>
        </section>

        {(orc.formaPagamento || (orc.parcelas?.length ?? 0) > 0) && (
          <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Condições de pagamento</p>
            {orc.formaPagamento && <p className="text-sm text-gray-800 mb-1">{orc.formaPagamento}</p>}
            <ul className="text-sm text-gray-700 divide-y divide-gray-100">
              {orc.parcelas?.map((pc) => (
                <li key={pc.numero} className="flex justify-between py-1.5">
                  <span>{(orc.parcelas?.length ?? 0) > 1 ? `${pc.numero}ª parcela · ` : ''}{pc.vencimento ? new Date(pc.vencimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : 'data a definir'}</span>
                  <span className="font-medium">{fmtBRL(pc.valor)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {orc.observacoes && (
          <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Observações</p>
            <p className="text-sm text-gray-700 whitespace-pre-line">{orc.observacoes}</p>
          </section>
        )}

        {/* Ações */}
        <section className="bg-white rounded-2xl shadow-lg border border-gray-100 p-6">
          <h2 className="font-semibold text-gray-900">Pronto para fechar?</h2>
          <p className="text-sm text-gray-500 mt-1 mb-4">Ao aprovar, a {nomeEmp} é avisada na hora e entra em contato para agendar.</p>
          {erro && <p role="alert" className="mb-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
          {!confirmarRecusa ? (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => acao('aprovar')} disabled={loading !== null}
                style={{ background: cor }}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3.5 text-white font-semibold rounded-xl hover:opacity-90 disabled:opacity-50 transition text-base"
              >
                {loading === 'aprovar' ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle size={18} />}
                Aprovar proposta
              </button>
              <button
                onClick={() => setConfirmarRecusa(true)} disabled={loading !== null}
                className="sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 border border-gray-300 text-gray-600 font-medium rounded-xl hover:bg-gray-50 disabled:opacity-50 transition text-sm"
              >
                <XCircle size={16} /> Recusar
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-800 mb-3">Tem certeza que deseja recusar esta proposta?</p>
              <div className="flex gap-2">
                <button onClick={() => acao('rejeitar')} disabled={loading !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white text-sm font-semibold rounded-lg hover:bg-red-700 disabled:opacity-50">
                  {loading === 'rejeitar' && <Loader2 size={14} className="animate-spin" />} Sim, recusar
                </button>
                <button onClick={() => setConfirmarRecusa(false)} className="px-4 py-2 text-sm text-gray-600 rounded-lg hover:bg-white">Voltar</button>
              </div>
            </div>
          )}
        </section>
        <Rodape />
      </main>
    </div>
  )
}
