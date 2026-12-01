import Link from 'next/link'
import { AlertTriangle, ArrowDownCircle, ArrowUpCircle, CalendarClock, Landmark, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { brl, dataBr, PERIODOS_FLUXO, periodoFluxo, type Fluxo, type Resumo } from '@/lib/financeiro'
import { BarraH, Insight, Kpi, Secao, Seletor } from '@/components/ui/dash'
import { AFaturarPainel } from './a-faturar'
import { FluxoChart } from './fluxo-chart'

export default async function FinanceiroPage({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const { periodo = '30' } = await searchParams
  const p = periodoFluxo(periodo)
  const [resumo, fluxo] = await Promise.all([
    api.get<Resumo>('/financeiro/resumo').catch(() => null),
    api.get<Fluxo>(`/financeiro/fluxo?de=${p.de}&ate=${p.ate}&agrupar=${p.agrupar}`).catch(() => null),
  ])
  if (!resumo) return <p className="text-sm text-gray-500">Não foi possível carregar o financeiro agora. Tente novamente em instantes.</p>
  const n = (s: { qtd: number }, um: string, varios: string) => `${s.qtd} ${s.qtd === 1 ? um : varios}`
  const atraso = resumo.receberAtrasado.total + resumo.pagarAtrasado.total
  const resultadoMes = resumo.recebidoMes.total - resumo.pagoMes.total
  const contasAtivas = resumo.contas.filter((c) => c.ativa)
  const maiorSaldo = Math.max(1, ...contasAtivas.map((c) => Math.abs(c.saldoAtual)))
  const chaveAtual = PERIODOS_FLUXO.some(([x]) => x === periodo) ? periodo : '30'

  // Leitura em linguagem simples do momento do caixa
  const saldoFim = fluxo?.totais.saldoFinal
  const insight = saldoFim !== undefined && saldoFim < 0
    ? { tom: 'vermelho' as const, titulo: 'Atenção: o caixa deve ficar negativo', texto: `Pelo que está previsto, o saldo termina ${p.rotulo.toLowerCase()} em ${brl(saldoFim)}. Veja o que dá para antecipar receber ou postergar pagar.` }
    : atraso > 0
      ? { tom: 'ambar' as const, titulo: 'Há contas vencidas', texto: `Estão atrasados ${brl(resumo.receberAtrasado.total)} a receber e ${brl(resumo.pagarAtrasado.total)} a pagar. Resolver isso primeiro deixa o fluxo mais confiável.` }
      : { tom: 'verde' as const, titulo: 'Caixa saudável', texto: saldoFim !== undefined ? `Nada vencido e saldo projetado de ${brl(saldoFim)} ao fim de ${p.rotulo.toLowerCase()}.` : 'Nenhuma conta vencida no momento.' }

  return (
    <div className="space-y-6">
      <Insight tom={insight.tom} titulo={insight.titulo}>{insight.texto}</Insight>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icone={Wallet} tom={resumo.saldoContas < 0 ? 'vermelho' : 'azul'} rotulo="Dinheiro nas contas" valor={brl(resumo.saldoContas)} detalhe={`Soma de ${contasAtivas.length} conta(s) ativa(s)`} href="/financeiro/contas" dica="Saldo atual de todas as contas e caixas ativos, já com o que foi pago e recebido." />
        <Kpi icone={ArrowDownCircle} tom="verde" rotulo="A receber" valor={brl(resumo.receberAberto.total)} detalhe={`${n(resumo.receberAberto, 'conta', 'contas')} em aberto`} href="/financeiro/receber" dica="Total que clientes ainda vão pagar, incluindo o que já venceu." />
        <Kpi icone={ArrowUpCircle} tom="ambar" rotulo="A pagar" valor={brl(resumo.pagarAberto.total)} detalhe={`${n(resumo.pagarAberto, 'conta', 'contas')} em aberto`} href="/financeiro/pagar" dica="Total que a empresa ainda vai pagar a fornecedores e despesas." />
        <Kpi icone={AlertTriangle} tom={atraso > 0 ? 'vermelho' : 'neutro'} rotulo="Em atraso" valor={brl(atraso)} detalhe={`receber ${brl(resumo.receberAtrasado.total)} · pagar ${brl(resumo.pagarAtrasado.total)}`} href="/financeiro/receber?status=atrasado" dica="Contas cujo vencimento já passou e ainda não foram baixadas." />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi icone={CalendarClock} rotulo="Vence hoje · receber" valor={brl(resumo.venceHojeReceber.total)} detalhe={n(resumo.venceHojeReceber, 'conta', 'contas')} />
        <Kpi icone={CalendarClock} rotulo="Vence hoje · pagar" valor={brl(resumo.venceHojePagar.total)} detalhe={n(resumo.venceHojePagar, 'conta', 'contas')} />
        <Kpi icone={TrendingUp} tom="verde" rotulo="Recebido no mês" valor={brl(resumo.recebidoMes.total)} detalhe={n(resumo.recebidoMes, 'recebimento', 'recebimentos')} />
        <Kpi icone={TrendingDown} tom={resultadoMes < 0 ? 'vermelho' : 'verde'} rotulo="Resultado do mês" valor={brl(resultadoMes)} detalhe={`recebido ${brl(resumo.recebidoMes.total)} − pago ${brl(resumo.pagoMes.total)}`} dica="Diferença entre o que entrou e o que saiu de fato neste mês (pela data do pagamento)." />
      </div>

      <AFaturarPainel itens={resumo.aFaturar} />

      <Secao id="fluxo" titulo="Fluxo de caixa" comoLer={<>Barras verdes são entradas e vermelhas, saídas. A linha azul mostra como o saldo evolui. {p.rotulo}, de {dataBr(p.de)} a {dataBr(p.ate)}. Realizado conta pela data do pagamento; previsto, pelo vencimento.</>}
        acoes={<Seletor rotulo="Período" atual={chaveAtual} itens={PERIODOS_FLUXO.map(([k, r]) => ({ chave: k, rotulo: r, href: `/financeiro?periodo=${k}` }))} />}>
        {fluxo ? (
          <>
            <dl className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
              {[
                ['Saldo no início', fluxo.saldoInicial, 'text-gray-900'],
                ['Vai entrar', fluxo.totais.entradasRealizadas + fluxo.totais.entradasPrevistas, 'text-emerald-700'],
                ['Vai sair', fluxo.totais.saidasRealizadas + fluxo.totais.saidasPrevistas, 'text-red-700'],
                ['Já realizado', fluxo.totais.entradasRealizadas - fluxo.totais.saidasRealizadas, 'text-gray-900'],
                ['Saldo no fim', fluxo.totais.saldoFinal, fluxo.totais.saldoFinal < 0 ? 'text-red-700' : 'text-primary'],
              ].map(([r, v, c]) => (
                <div key={String(r)} className="rounded-xl bg-gray-50 px-3 py-2.5"><dt className="text-[11px] text-gray-500">{r}</dt><dd className={`text-base font-bold tabular-nums ${c}`}>{brl(Number(v))}</dd></div>
              ))}
            </dl>
            {(fluxo.atrasadosEntradas > 0 || fluxo.atrasadosSaidas > 0) && (
              <p className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2 mb-3">
                Há contas vencidas antes deste período ainda em aberto (receber {brl(fluxo.atrasadosEntradas)} · pagar {brl(fluxo.atrasadosSaidas)}). Elas entram no primeiro dia, pois ainda vão acontecer.
              </p>
            )}
            <FluxoChart periodos={fluxo.periodos} />
          </>
        ) : <p className="text-sm text-gray-500">Não foi possível calcular o fluxo.</p>}
      </Secao>

      <Secao id="contas" titulo="Onde está o dinheiro" comoLer="Saldo atual de cada conta. A barra compara uma conta com a maior."
        acoes={<Link href="/financeiro/contas" className="text-xs font-medium text-action hover:underline inline-flex items-center gap-1"><Landmark size={14} aria-hidden /> Gerenciar</Link>}>
        {contasAtivas.length === 0 ? <p className="text-sm text-gray-500">Nenhuma conta ativa.</p> : (
          <div>{contasAtivas.map((c) => <BarraH key={c.id} rotulo={c.nome} valor={brl(c.saldoAtual)} pct={(Math.abs(c.saldoAtual) / maiorSaldo) * 100} tom={c.saldoAtual < 0 ? 'vermelho' : 'azul'} />)}</div>
        )}
      </Secao>
    </div>
  )
}
