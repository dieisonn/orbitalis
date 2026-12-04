import Link from 'next/link'
import { api } from '@/lib/api'
import { Plus, FileText, Settings } from 'lucide-react'
import { ThOrdenavel } from '@/components/ui/th-ordenavel'
import { STATUS_COLOR, STATUS_LABEL as BASE_LABEL } from '@/lib/orcamento'
import { AcoesLinhaOrcamento, StatusInline } from './acoes-linha'
import { lerOrdem, type Ordem } from '@/lib/ordenacao'
import { lerPaginacao } from '@/lib/paginacao'
import { Paginacao } from '@/components/ui/paginacao'

type Orcamento = {
  id: string
  numero: number
  status: 'rascunho' | 'enviado' | 'aprovado' | 'rejeitado' | 'expirado'
  titulo: string
  criadoEm: string
  validadeDias: number
  total: number
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null }
  _count: { itens: number }
  ordemServico: { id: string; numero: number | null } | null
}

const STATUS_LABEL = { ...BASE_LABEL, enviado: 'Enviado' } as Record<string, string>

const PADRAO_ORDEM: Ordem = { ordem: 'numero', dir: 'desc' }
const CAMPOS = ['numero', 'titulo', 'cliente', 'itens', 'total', 'data', 'status']

export default async function OrcamentosPage({ searchParams }: { searchParams: Promise<{ ordem?: string; dir?: string; q?: string; status?: string; pagina?: string; limite?: string }> }) {
  const sp = await searchParams
  const ordem = lerOrdem(sp, CAMPOS, PADRAO_ORDEM)
  const { pagina, limite } = lerPaginacao(sp.pagina, sp.limite)
  const q = (sp.q ?? '').trim()
  const status = sp.status && STATUS_LABEL[sp.status] ? sp.status : ''
  const qs = new URLSearchParams({ pagina: String(pagina), limite: String(limite), ordem: ordem.ordem, dir: ordem.dir })
  if (q) qs.set('q', q)
  if (status) qs.set('status', status)
  const resp = await api.get<{ itens: Orcamento[]; total: number }>(`/orcamentos?${qs}`).catch(() => ({ itens: [] as Orcamento[], total: 0 }))
  const orcamentos = resp.itens
  const filtrando = !!(q || status)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Orçamentos</h1>
          <p className="text-sm text-gray-500 mt-0.5">{resp.total} proposta{resp.total !== 1 ? 's' : ''}{filtrando ? ' encontradas' : ''}</p>
        </div>
        <div className="flex items-center gap-2">
        <Link href="/orcamentos/configuracoes" title="Configurações de orçamentos" aria-label="Configurações de orçamentos" className="p-2 text-gray-500 hover:text-primary hover:bg-white rounded-lg border border-transparent hover:border-border"><Settings size={17} /></Link>
        <Link
          href="/orcamentos/novo"
          className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-medium rounded-lg hover:bg-action/90 transition-colors"
        >
          <Plus size={15} />
          Novo Orçamento
        </Link>
        </div>
      </div>

      <form method="get" className="flex flex-wrap items-center gap-2">
        <input type="search" name="q" defaultValue={q} placeholder="Buscar por número, título ou cliente" aria-label="Buscar orçamentos"
          className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-border rounded-lg bg-white" />
        <select name="status" defaultValue={status} aria-label="Filtrar por status" className="px-3 py-2 text-sm border border-border rounded-lg bg-white">
          <option value="">Todos os status</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="hidden" name="ordem" value={ordem.ordem} />
        <input type="hidden" name="dir" value={ordem.dir} />
        <input type="hidden" name="limite" value={limite} />
        <button className="px-4 py-2 text-sm font-medium border border-border rounded-lg bg-white hover:bg-surface">Filtrar</button>
        {filtrando && <Link href="/orcamentos" className="text-sm text-gray-500 hover:underline">Limpar</Link>}
      </form>

      {orcamentos.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <FileText size={40} className="text-gray-400 mb-3" />
          <p className="text-sm font-medium text-gray-500">{filtrando ? 'Nenhum orçamento encontrado' : 'Nenhum orçamento criado'}</p>
          <p className="text-xs text-gray-400 mt-1">{filtrando ? 'Tente outro termo ou limpe os filtros' : 'Crie o primeiro para enviar ao cliente'}</p>
        </div>
      ) : (
        <div className="bg-white border border-border rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <ThOrdenavel campo="numero" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">N°</ThOrdenavel>
                <ThOrdenavel campo="cliente" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Cliente / Serviço</ThOrdenavel>
                <ThOrdenavel campo="itens" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Itens</ThOrdenavel>
                <ThOrdenavel campo="total" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide">Total</ThOrdenavel>
                <ThOrdenavel campo="data" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide hidden md:table-cell">Data</ThOrdenavel>
                <ThOrdenavel campo="status" atual={ordem} padrao={PADRAO_ORDEM} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</ThOrdenavel>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wide"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {orcamentos.map((orc) => (
                <tr key={orc.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">
                    #{String(orc.numero).padStart(4, '0')}
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/orcamentos/${orc.id}`} className="font-semibold text-gray-900 hover:text-primary transition-colors">
                      {orc.cliente.nomeFantasia ?? orc.cliente.razaoSocial}
                    </Link>
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                      {orc.titulo}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-gray-500 hidden md:table-cell">
                    {orc._count.itens} {orc._count.itens === 1 ? 'item' : 'itens'}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-gray-900 whitespace-nowrap">
                    {Number(orc.total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                  </td>
                  <td className="px-4 py-3 text-gray-500 hidden md:table-cell">
                    {new Date(orc.criadoEm).toLocaleDateString('pt-BR')}
                  </td>
                  <td className="px-4 py-3">
                    <StatusInline id={orc.id} status={orc.status} />
                    {orc.ordemServico && (
                      <Link href={`/ordens-servico/${orc.ordemServico.id}`} className="ml-2 text-[11px] text-primary hover:underline">
                        O.S. #{String(orc.ordemServico.numero ?? '').padStart(4, '0')}
                      </Link>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <AcoesLinhaOrcamento id={orc.id} numero={orc.numero} status={orc.status} temOs={!!orc.ordemServico} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Paginacao total={resp.total} pagina={pagina} limite={limite} />
        </div>
      )}
    </div>
  )
}
