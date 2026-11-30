import { api } from '@/lib/api'
import { lerPaginacao } from '@/lib/paginacao'
import type { NotaFiscal } from '@/lib/nfse'
import { NotasClient } from './notas-client'

type P = { status?: string; q?: string; pagina?: string; limite?: string }

export default async function NotasPage({ searchParams }: { searchParams: Promise<P> }) {
  const sp = await searchParams
  const { pagina, limite } = lerPaginacao(sp.pagina, sp.limite)
  const qs = new URLSearchParams({ pagina: String(pagina), limite: String(limite) })
  if (sp.status) qs.set('status', sp.status)
  if (sp.q) qs.set('q', sp.q)
  const [resp, clientes, cfg] = await Promise.all([
    api.get<{ itens: NotaFiscal[]; total: number }>(`/notas-fiscais?${qs}`).catch(() => ({ itens: [] as NotaFiscal[], total: 0 })),
    api.get<{ data: { id: string; razaoSocial: string; nomeFantasia: string | null; documento: string | null; email: string | null; telefone: string | null; celular: string | null }[] }>('/clientes?perPage=1000').then((r) => r.data).catch(() => []),
    api.get<{ configurada: boolean; ambiente: 'restrita' | 'producao' }>('/notas-fiscais/status').catch(() => null),
  ])
  return (
    <NotasClient
      itens={resp.itens} total={resp.total} pagina={pagina} limite={limite} status={sp.status ?? ''} q={sp.q ?? ''}
      clientes={clientes.map((c) => ({ id: c.id, nome: c.razaoSocial, documento: c.documento, email: c.email, telefone: c.celular || c.telefone }))}
      configurada={!!cfg?.configurada} ambiente={cfg?.ambiente ?? 'restrita'}
    />
  )
}
