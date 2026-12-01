import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import { CalendarioContrato, type DadosCalendario, type Config } from './calendario-contrato'

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ inicio?: string }> }

// Calendário anual do contrato (PDF para entregar ao cliente). Só existe para contratos.
export default async function CalendarioContratoPage({ params, searchParams }: Props) {
  const { id } = await params
  const { inicio } = await searchParams
  const ini = /^\d{4}-\d{2}$/.test(inicio ?? '') ? inicio : undefined
  let dados: DadosCalendario
  let config: Config
  try {
    ;[dados, config] = await Promise.all([
      api.get<DadosCalendario>(`/contratos/${id}/calendario${ini ? `?inicio=${ini}` : ''}`),
      api.get<Config>('/configuracao').catch(() => null),
    ])
  } catch {
    notFound()
  }
  return <CalendarioContrato dados={dados} config={config} />
}
