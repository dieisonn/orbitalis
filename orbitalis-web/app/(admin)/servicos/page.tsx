import { Suspense } from 'react'
import { api } from '@/lib/api'
import { ServicosClient } from './servicos-client'

export type TipoServico = {
  id: string
  sigla: string
  nome: string
  corHex: string
  duracaoMinutos: number
  valorPadrao: number | null
  ativo: boolean
  sistema: boolean
  entraNoRelatorio: boolean
  ehVisita: boolean
}

export type ChecklistResumo = { id: string; nome: string; tipo: 'preventiva' | 'corretiva' | null; tipoServicoId: string | null }

export default async function ServicosPage() {
  const [tipos, checklists] = await Promise.all([
    api.get<TipoServico[]>('/tipos-servico').catch(() => [] as TipoServico[]),
    api.get<ChecklistResumo[]>('/tipos-servico/checklists-resumo').catch(() => [] as ChecklistResumo[]),
  ])

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Tipos de Serviço</h1>
          <p className="text-gray-500 text-sm mt-1">
            Nomenclaturas, cores, duração e valores padrão usados nas Ordens de Serviço e na Agenda. A duração define quanto tempo o evento ocupa na agenda (ex.: Visita Técnica = 1h, Limpeza Química = 2h).
          </p>
        </div>
      </div>
      <Suspense><ServicosClient tipos={tipos} checklists={checklists} /></Suspense>
    </div>
  )
}
