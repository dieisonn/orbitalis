import { Suspense } from 'react'
import { api } from '@/lib/api'
import { ListPagination } from '@/components/ui/list-pagination'
import { AmbientesList } from './ambientes-list'

type Equipamento = {
  id: string
  nome: string
  tipoEquipamento: string
}

type Ambiente = {
  id: string
  nome: string
  metrosQuadrados: number
  capacidadeTermica: string
  localizacaoInterna: string
  clienteId: string
  enderecoId?: string | null
  enderecoRotulo?: string | null
  equipamentos: Equipamento[]
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null } | null
}

type ApiResponse = { data: Ambiente[]; total: number; page: number; perPage: number }

type Props = { searchParams: Promise<{ page?: string }> }

export default async function AmbientesPage({ searchParams }: Props) {
  const { page } = await searchParams
  const currentPage = Number(page) || 1

  let result: ApiResponse = { data: [], total: 0, page: 1, perPage: 200 }
  try {
    result = await api.get<ApiResponse>(`/ambientes?page=${currentPage}&perPage=200`)
  } catch { /* API indisponível */ }

  const ambientes = result.data

  // Todos os clientes entram na lista (mesmo sem ambiente), para criar o primeiro direto no cliente
  let clientes: { id: string; razaoSocial: string; nomeFantasia: string | null; enderecosExtras?: { id: string; rotulo: string }[] }[] = []
  try {
    clientes = (await api.get<{ data: typeof clientes }>('/clientes?perPage=1000')).data
  } catch { /* sem a lista de clientes, mostra só os que já têm ambiente */ }

  // Rótulo do endereço do ambiente (só quando o cliente tem mais de um endereço)
  const extrasPorCliente = new Map(clientes.map((c) => [c.id, c.enderecosExtras ?? []]))
  for (const a of ambientes) {
    const extras = extrasPorCliente.get(a.clienteId) ?? []
    a.enderecoRotulo = extras.length ? (extras.find((e) => e.id === a.enderecoId)?.rotulo ?? 'Principal') : null
  }

  // Agrupa por cliente
  const porCliente = new Map<string, { cliente: NonNullable<Ambiente['cliente']>; ambientes: Ambiente[] }>()
  for (const a of ambientes) {
    if (!a.cliente) continue
    if (!porCliente.has(a.cliente.id)) {
      porCliente.set(a.cliente.id, { cliente: a.cliente, ambientes: [] })
    }
    porCliente.get(a.cliente.id)!.ambientes.push(a)
  }
  for (const c of clientes) {
    if (!porCliente.has(c.id)) porCliente.set(c.id, { cliente: c, ambientes: [] })
  }
  const grupos = Array.from(porCliente.values()).sort((a, b) =>
    (a.cliente.nomeFantasia ?? a.cliente.razaoSocial).localeCompare(b.cliente.nomeFantasia ?? b.cliente.razaoSocial)
  )

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Ambientes</h1>
          <p className="text-gray-500 text-sm mt-1">
            {result.total} ambiente(s) em {grupos.filter((g) => g.ambientes.length > 0).length} cliente(s)
          </p>
        </div>
        <a
          href="/ambientes/novo"
          className="inline-flex items-center gap-2 px-4 py-2 bg-action text-white text-sm font-semibold rounded-lg hover:bg-action/90 transition-colors"
        >
          + Novo Ambiente
        </a>
      </div>

      <Suspense><AmbientesList grupos={grupos} /></Suspense>

      {result.total > result.perPage && (
        <div className="mt-4 bg-white rounded-xl border border-border overflow-hidden">
          <Suspense>
            <ListPagination page={currentPage} total={result.total} perPage={result.perPage} basePath="/ambientes" />
          </Suspense>
        </div>
      )}
    </div>
  )
}
