import { api } from '@/lib/api'
import { lerPaginacao } from '@/lib/paginacao'
import type { Categoria, CentroCusto, Filial, Conta, Lancamento, ResumoLista, TipoLanc } from '@/lib/financeiro'
import type { Fornecedor } from '@/lib/suprimentos'
import { LancamentosClient } from './lancamentos-client'

export type ParamsLista = { status?: string; q?: string; de?: string; ate?: string; contaId?: string; categoriaId?: string; centroCustoId?: string; filialId?: string; formaPagamento?: string; pagina?: string; limite?: string; ordem?: string; dir?: string }

export async function ListaLancamentos({ tipo, sp }: { tipo: TipoLanc; sp: ParamsLista }) {
  const { status = 'aberto', q = '', de = '', ate = '', contaId = '', categoriaId = '', centroCustoId = '', filialId = '', formaPagamento = '' } = sp
  const { pagina, limite } = lerPaginacao(sp.pagina, sp.limite)
  const qs = new URLSearchParams({ tipo, status, pagina: String(pagina), limite: String(limite) })
  for (const [k, v] of Object.entries({ q, de, ate, contaId, categoriaId, centroCustoId, filialId, formaPagamento, ordem: sp.ordem ?? '', dir: sp.dir ?? '' })) if (v) qs.set(k, v)
  const [resp, contas, categorias, clientes, fornecedores, centros, resumo, filiais] = await Promise.all([
    api.get<{ itens: Lancamento[]; total: number; somaValor: number }>(`/financeiro/lancamentos?${qs}`).catch(() => ({ itens: [] as Lancamento[], total: 0, somaValor: 0 })),
    api.get<Conta[]>('/financeiro/contas').catch(() => [] as Conta[]),
    api.get<Categoria[]>(`/financeiro/categorias?tipo=${tipo === 'receber' ? 'receita' : 'despesa'}`).catch(() => [] as Categoria[]),
    tipo === 'receber' ? api.get<{ data: { id: string; razaoSocial: string; nomeFantasia: string | null }[] }>('/clientes?perPage=1000').then((r) => r.data).catch(() => []) : Promise.resolve([]),
    tipo === 'pagar' ? api.get<Fornecedor[]>('/fornecedores?ativo=true').catch(() => [] as Fornecedor[]) : Promise.resolve([] as Fornecedor[]),
    api.get<CentroCusto[]>('/financeiro/centros-custo').catch(() => [] as CentroCusto[]),
    api.get<ResumoLista>(`/financeiro/lancamentos/resumo?tipo=${tipo}`).catch(() => null),
    api.get<Filial[]>('/filiais').catch(() => [] as Filial[]),
  ])
  return (
    <LancamentosClient
      tipo={tipo} itens={resp.itens} total={resp.total} somaValor={resp.somaValor} pagina={pagina} limite={limite}
      contas={contas.filter((c) => c.ativa)} categorias={categorias.filter((c) => c.ativa)} clientes={clientes} fornecedores={fornecedores.map((f) => ({ id: f.id, razaoSocial: f.razaoSocial, nomeFantasia: f.nomeFantasia }))}
      centros={centros.filter((c) => c.ativo)} resumo={resumo} filiais={filiais.filter((f) => f.ativo)}
      filtros={{ status, q, de, ate, contaId, categoriaId, centroCustoId, filialId, formaPagamento }}
    />
  )
}
