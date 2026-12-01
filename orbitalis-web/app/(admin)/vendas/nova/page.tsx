import { OrcamentoForm } from '../../orcamentos/orcamento-form'
import { carregarApoioForm } from '../../orcamentos/carregar-form'

export default async function NovaVendaPage() {
  const apoio = await carregarApoioForm()
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Nova venda</h1>
        <p className="text-sm text-gray-500 mt-0.5">Venda direta, sem proposta: ao registrar, o estoque é baixado e as contas a receber são geradas.</p>
      </div>
      <OrcamentoForm {...apoio} visitas={[]} modoVenda />
    </div>
  )
}
