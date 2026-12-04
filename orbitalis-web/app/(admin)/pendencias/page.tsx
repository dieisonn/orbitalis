import { api } from '@/lib/api'
import { PendenciasClient, type Pendencias } from './client'

export const dynamic = 'force-dynamic'

export default async function PendenciasPage() {
  const dados = await api.get<Pendencias>('/pendencias').catch(() => null)
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Pendências de envio</h1>
        <p className="text-sm text-gray-500 mt-0.5">O que ficou para trás depois do atendimento: serviço sem orçamento, orçamento parado e cobrança não enviada.</p>
      </div>
      {dados ? <PendenciasClient dados={dados} /> : <p className="text-sm text-destructive">Não foi possível carregar as pendências agora.</p>}
    </div>
  )
}
