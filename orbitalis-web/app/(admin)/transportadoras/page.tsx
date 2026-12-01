import { api } from '@/lib/api'
import type { Transportadora } from '@/lib/compras'
import { TransportadorasClient } from './client'

export default async function TransportadorasPage() {
  const itens = await api.get<Transportadora[]>('/transportadoras').catch(() => [] as Transportadora[])
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Transportadoras</h1>
        <p className="text-gray-500 text-sm mt-1">Empresas e motoristas que entregam suas vendas e compras. Cadastro de apoio, para consulta e para as notas de produto.</p>
      </div>
      <TransportadorasClient itens={itens} />
    </div>
  )
}
