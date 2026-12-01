import { api } from '@/lib/api'
import type { Categoria, CentroCusto, Conta } from '@/lib/financeiro'
import type { Fornecedor } from '@/lib/suprimentos'
import { FixasClient, type Fixa } from './client'

export default async function FixasPage() {
  // Gera o que estiver faltando (idempotente) antes de mostrar: as contas fixas aparecem em A pagar / A receber
  await api.post('/financeiro/recorrencias/gerar', {}).catch(() => null)
  const [fixas, contas, categorias, centros, clientes, fornecedores] = await Promise.all([
    api.get<Fixa[]>('/financeiro/recorrencias').catch(() => [] as Fixa[]),
    api.get<Conta[]>('/financeiro/contas').catch(() => [] as Conta[]),
    api.get<Categoria[]>('/financeiro/categorias').catch(() => [] as Categoria[]),
    api.get<CentroCusto[]>('/financeiro/centros-custo').catch(() => [] as CentroCusto[]),
    api.get<{ data: { id: string; razaoSocial: string; nomeFantasia: string | null }[] }>('/clientes?perPage=1000').then((r) => r.data).catch(() => []),
    api.get<Fornecedor[]>('/fornecedores?ativo=true').catch(() => [] as Fornecedor[]),
  ])
  return <FixasClient fixas={fixas} contas={contas.filter((c) => c.ativa)} categorias={categorias.filter((c) => c.ativa)} centros={centros.filter((c) => c.ativo)}
    clientes={clientes.map((c) => ({ id: c.id, nome: c.nomeFantasia ?? c.razaoSocial }))} fornecedores={fornecedores.map((f) => ({ id: f.id, nome: f.nomeFantasia ?? f.razaoSocial }))} />
}
