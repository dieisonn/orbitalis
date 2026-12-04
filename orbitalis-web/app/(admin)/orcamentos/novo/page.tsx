import { api } from '@/lib/api'
import { numeroOs } from '@/lib/os-numero'
import { OrcamentoForm } from '../orcamento-form'
import { carregarApoioForm } from '../carregar-form'

type VisitaOs = {
  id: string; numero: number | null; dataConclusao: string | null; ambienteId: string
  ambiente: { cliente: { id: string } }
  tipoServico: { sigla: string; ehVisita?: boolean } | null
  observacoesGerais?: string | null
  observacoesTecnico?: string | null; observacoesTecnicoPor?: string | null; observacoesTecnicoEm?: string | null
}

export default async function NovoOrcamentoPage({ searchParams }: { searchParams: Promise<{ visita?: string }> }) {
  const { visita: visitaId } = await searchParams
  const apoio = await carregarApoioForm()

  // "Gerar orçamento" a partir de uma visita: já vem com cliente, ambiente e a visita de origem
  let prefill: { clienteId: string; ambienteId: string; visitaOrigemId: string; titulo: string } | undefined
  let visitas = apoio.visitas
  let contextoOs: { rotulo: string; id: string; atividade: string | null; responsavel: string | null; por: string | null; em: string | null } | undefined
  if (visitaId) {
    // Vale para a visita e para qualquer outra O.S.: o que o responsável registrou segue junto, para quem precifica
    const v = await api.get<VisitaOs>(`/ordens-servico/${visitaId}`).catch(() => null)
    if (v) {
      const clienteId = v.ambiente.cliente.id
      const ehVisita = !!v.tipoServico?.ehVisita
      prefill = { clienteId, ambienteId: v.ambienteId, visitaOrigemId: ehVisita ? v.id : '', titulo: `Orçamento ${ehVisita ? 'da visita' : 'da O.S.'} ${numeroOs(v)}` }
      if (ehVisita && v.tipoServico && !visitas.some((x) => x.id === v.id)) {
        visitas = [{ id: v.id, clienteId, numero: v.numero, sigla: v.tipoServico.sigla, dataConclusao: v.dataConclusao }, ...visitas]
      }
      if (v.observacoesGerais || v.observacoesTecnico) {
        contextoOs = { rotulo: numeroOs(v), id: v.id, atividade: v.observacoesGerais ?? null, responsavel: v.observacoesTecnico ?? null, por: v.observacoesTecnicoPor ?? null, em: v.observacoesTecnicoEm ?? null }
      }
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Novo Orçamento</h1>
        <p className="text-sm text-gray-500 mt-0.5">
          {prefill ? 'Gerado a partir da O.S.: cliente e ambiente já estão preenchidos.' : 'Crie uma proposta comercial para enviar ao cliente'}
        </p>
      </div>
      {contextoOs && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm" aria-label="Informações repassadas pela O.S.">
          <div className="flex items-center justify-between gap-3 mb-2">
            <h2 className="font-bold text-amber-900">O que foi repassado na O.S. {contextoOs.rotulo}</h2>
            <a href={`/ordens-servico/${contextoOs.id}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-primary hover:underline">Abrir O.S.</a>
          </div>
          {contextoOs.responsavel && (
            <div className="mb-3">
              <p className="text-xs font-bold uppercase tracking-wide text-amber-900/80 mb-1">Observações do responsável</p>
              <p className="text-gray-900 whitespace-pre-wrap">{contextoOs.responsavel}</p>
              {contextoOs.por && <p className="text-xs text-gray-600 mt-1">Registrado por {contextoOs.por}{contextoOs.em ? ` em ${new Date(contextoOs.em).toLocaleString('pt-BR')}` : ''}</p>}
            </div>
          )}
          {contextoOs.atividade && (
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-amber-900/80 mb-1">Atividade</p>
              <p className="text-gray-900 whitespace-pre-wrap">{contextoOs.atividade}</p>
            </div>
          )}
        </section>
      )}
      <OrcamentoForm {...apoio} visitas={visitas} prefill={prefill} />
    </div>
  )
}
