import Link from 'next/link'
import { api } from '@/lib/api'
import { brl, GRUPOS_DRE, hojeIso, type CentroCusto, type Dre } from '@/lib/financeiro'
import { Insight, Secao } from '@/components/ui/dash'

type SP = { de?: string; ate?: string; regime?: string; centroCustoId?: string }

export default async function DrePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams
  const hoje = hojeIso()
  const de = sp.de || `${hoje.slice(0, 8)}01`
  const ate = sp.ate || hoje
  const regime = sp.regime === 'competencia' ? 'competencia' : 'caixa'
  const qs = new URLSearchParams({ de, ate, regime })
  if (sp.centroCustoId) qs.set('centroCustoId', sp.centroCustoId)
  const [dre, centros] = await Promise.all([
    api.get<Dre>(`/financeiro/dre?${qs}`).catch(() => null),
    api.get<CentroCusto[]>('/financeiro/centros-custo').catch(() => [] as CentroCusto[]),
  ])

  const linha = (rotulo: string, valor: number, destaque = false, detalhe?: string) => (
    <div className={`flex items-baseline justify-between gap-3 px-4 py-2.5 ${destaque ? 'bg-surface font-semibold' : ''}`}>
      <span className={destaque ? 'text-gray-900' : 'text-gray-700'}>{rotulo}{detalhe && <span className="ml-2 text-xs font-normal text-gray-500">{detalhe}</span>}</span>
      <span className={`tabular-nums ${valor < 0 ? 'text-red-700' : 'text-gray-900'}`}>{brl(valor)}</span>
    </div>
  )
  const grupo = (g: string) => dre?.grupos.find((x) => x.grupo === g)
  const bloco = (g: string) => {
    const x = grupo(g)
    if (!x || x.total === 0) return null
    return (
      <div key={g} className="border-t border-border">
        {linha(GRUPOS_DRE[g], g === 'receita_bruta' || g === 'outras_receitas' ? x.total : -x.total, true)}
        {x.linhas.map((l) => <div key={`${g}-${l.categoriaId ?? 'sem'}`} className="flex justify-between gap-3 px-4 py-1.5 pl-8 text-sm text-gray-600"><span>{l.nome}</span><span className="tabular-nums">{brl(l.valor)}</span></div>)}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <form className="bg-white border border-border rounded-xl p-3 flex flex-wrap items-end gap-3">
        <label className="text-xs font-medium text-gray-600">De<input type="date" name="de" defaultValue={de} className="block mt-1 px-3 py-2 border border-border rounded-lg text-sm" /></label>
        <label className="text-xs font-medium text-gray-600">Até<input type="date" name="ate" defaultValue={ate} className="block mt-1 px-3 py-2 border border-border rounded-lg text-sm" /></label>
        <label className="text-xs font-medium text-gray-600">Regime
          <select name="regime" defaultValue={regime} className="block mt-1 px-3 py-2 border border-border rounded-lg text-sm"><option value="caixa">Caixa (o que foi pago/recebido)</option><option value="competencia">Competência (pelo vencimento)</option></select></label>
        {centros.length > 0 && <label className="text-xs font-medium text-gray-600">Centro de custo
          <select name="centroCustoId" defaultValue={sp.centroCustoId ?? ''} className="block mt-1 px-3 py-2 border border-border rounded-lg text-sm"><option value="">Todos</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>}
        <button className="px-4 py-2 text-sm font-semibold text-white bg-primary rounded-lg">Atualizar</button>
        <Link href="/financeiro/dre" className="px-2 py-2 text-sm text-gray-600 underline">Mês atual</Link>
      </form>

      {!dre ? <p className="text-sm text-gray-500">Não foi possível calcular o resultado agora.</p> : (
        <>
          <Insight tom={dre.resultado >= 0 ? 'verde' : 'vermelho'} titulo={dre.resultado >= 0 ? 'Resultado positivo no período' : 'Resultado negativo no período'}>
            Resultado de <strong>{brl(dre.resultado)}</strong>{dre.margemLiquida != null && <> ({dre.margemLiquida.toLocaleString('pt-BR')}% da receita bruta)</>}.{' '}
            {regime === 'caixa' ? 'Considera só o que já foi recebido e pago.' : 'Considera tudo que vence no período, mesmo o que ainda não foi pago.'}
          </Insight>
          <Secao titulo="Demonstrativo de resultado" comoLer={<>Sai da categoria de cada conta a pagar e a receber. Transferências entre contas não entram. Ajuste em qual linha cada categoria aparece em <Link href="/financeiro/contas" className="text-primary underline">Contas e categorias</Link>.</>}>
            <div className="bg-white border border-border rounded-xl overflow-hidden text-sm">
              {bloco('receita_bruta') ?? linha('Receita bruta', 0, true)}
              {bloco('deducoes')}
              {linha('= Receita líquida', dre.receitaLiquida, true, dre.receitaBruta > 0 ? undefined : undefined)}
              {bloco('custo')}
              {linha('= Lucro bruto', dre.lucroBruto, true, dre.margemBruta != null ? `margem ${dre.margemBruta.toLocaleString('pt-BR')}%` : undefined)}
              {bloco('despesa_operacional')}
              {linha('= Resultado operacional', dre.resultadoOperacional, true)}
              {bloco('outras_receitas')}
              {bloco('despesa_financeira')}
              {bloco('outras_despesas')}
              <div className="border-t-2 border-border">{linha('= Resultado do período', dre.resultado, true)}</div>
            </div>
          </Secao>
        </>
      )}
    </div>
  )
}
