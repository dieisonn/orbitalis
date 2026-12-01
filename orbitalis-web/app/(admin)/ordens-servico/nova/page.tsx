import { api } from '@/lib/api'
import { NovaOsForm } from './form'
import type { ModeloResumo } from '@/lib/checklist'

type Ambiente = {
  id: string
  nome: string
  localizacaoInterna: string
  clienteId: string
  cliente: { id: string; razaoSocial: string; nomeFantasia: string | null } | null
  equipamentos: { id: string; nome: string; tipoEquipamento: string }[]
}
type ClienteOpcao = { id: string; razaoSocial: string; nomeFantasia: string | null }
type Tecnico = { id: string; email: string; nome: string | null }
type TipoServico = { id: string; sigla: string; nome: string; corHex: string; ativo: boolean }

export default async function NovaOsPage({ searchParams }: { searchParams: Promise<{ orcamentoId?: string }> }) {
  const { orcamentoId } = await searchParams
  // Vindo de um orçamento aprovado: traz cliente, tipo, tipo de serviço e checklist já preenchidos
  const orcamento = orcamentoId
    ? await api.get<any>(`/orcamentos/${orcamentoId}`).then((o) => (o.status === 'aprovado' && !o.ordemServico ? { id: o.id as string, numero: o.numero as number, titulo: o.titulo as string, clienteId: o.cliente.id as string, ambienteId: (o.ambienteId ?? '') as string, tipoOs: o.tipoOs as string, tipoServicoId: (o.tipoServicoId ?? '') as string, modeloChecklistId: (o.modeloChecklistId ?? '') as string } : null)).catch(() => null)
    : null
  const [clientesRes, ambientesRes, tecnicosRes, tiposServico, modelosRes] = await Promise.all([
    api.get<{ data: ClienteOpcao[] }>('/clientes?perPage=1000').catch(() => ({ data: [] as ClienteOpcao[] })),
    api.get<{ data: Ambiente[] }>('/ambientes?perPage=1000').catch(() => ({ data: [] as Ambiente[] })),
    api.get<{ data: Tecnico[] }>('/usuarios/tecnicos?perPage=1000').catch(() => ({ data: [] as Tecnico[] })),
    api.get<TipoServico[]>('/tipos-servico').catch(() => [] as TipoServico[]),
    api.get<{ data: ModeloResumo[] }>('/modelos-checklist?perPage=500').catch(() => ({ data: [] as ModeloResumo[] })),
  ])
  const ambientes = ambientesRes.data
  const tecnicos  = tecnicosRes.data

  return (
    <div>
      <div className="flex items-center gap-2 mb-8">
        <a href="/ordens-servico" className="text-sm text-gray-500 hover:text-primary transition-colors">
          ← Ordens de Serviço
        </a>
        <span className="text-gray-300">/</span>
        <h1 className="text-xl font-semibold text-gray-900">{orcamento ? `Criar O.S. do orçamento #${String(orcamento.numero).padStart(4, '0')}` : 'Criar O.S. Manual'}</h1>
      </div>
      <div className="max-w-xl">
        <div className="bg-white rounded-xl border border-border p-6">
          {clientesRes.data.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-sm text-gray-500">
                Nenhum cliente cadastrado.{' '}
                <a href="/clientes/novo" className="text-primary font-semibold hover:underline">
                  Crie um cliente primeiro.
                </a>
              </p>
            </div>
          ) : (
            <NovaOsForm
              clientes={clientesRes.data}
              ambientes={ambientes}
              tecnicos={tecnicos}
              tiposServico={tiposServico.filter((t) => t.ativo)}
              modelos={modelosRes.data}
              orcamento={orcamento}
            />
          )}
        </div>
      </div>
    </div>
  )
}
