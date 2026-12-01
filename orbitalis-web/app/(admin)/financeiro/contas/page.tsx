import { api } from '@/lib/api'
import type { Categoria, CentroCusto, Conta, Transferencia } from '@/lib/financeiro'
import { ContasClient } from './contas-client'

export default async function ContasPage() {
  const [contas, categorias, centros, transferencias] = await Promise.all([
    api.get<Conta[]>('/financeiro/contas').catch(() => [] as Conta[]),
    api.get<Categoria[]>('/financeiro/categorias').catch(() => [] as Categoria[]),
    api.get<CentroCusto[]>('/financeiro/centros-custo').catch(() => [] as CentroCusto[]),
    api.get<Transferencia[]>('/financeiro/transferencias').catch(() => [] as Transferencia[]),
  ])
  return <ContasClient contas={contas} categorias={categorias} centros={centros} transferencias={transferencias} />
}
