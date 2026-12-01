import { api } from '@/lib/api'
import { ConfiguracaoForm } from './form'
import Link from 'next/link'
import { NumeracaoCard, type Numeracao } from './numeracao-card'

type Config = {
  nomeEmpresa: string
  nomeFantasia: string | null
  logoUrl: string | null
  corPrimaria: string | null
  cnpj: string | null
  telefone: string | null
  endereco: string | null
  email?: string | null
  site?: string | null
  instrucoesOs?: string | null
  observacoesOrcamento?: string | null
  agrupamentoOsPadrao?: string | null
  cidade?: string | null
  uf?: string | null
  codigoIbge?: string | null
  responsavelTecnicoId?: string | null
  responsavelTecnico?: { id: string; nome: string | null; email: string; crea: string | null } | null
  mttrLimiteHoras?: number | null
  mtbfLimiteDias?: number | null
  custoHoraParada?: number | null
}

export default async function ConfiguracoesPage({
}: {
  searchParams: Promise<Record<string, string>>
}) {

  let config: Config = {
    nomeEmpresa: 'Orbitalis', nomeFantasia: null, logoUrl: null,
    corPrimaria: '#0505ad', cnpj: null, telefone: null, endereco: null,
  }
  let numeracoes: Numeracao[] = []
  try {
    [config] = await Promise.all([
      api.get<Config>('/configuracao'),
    ])
    numeracoes = await api.get<Numeracao[]>('/configuracao/numeracao').catch(() => [] as Numeracao[])
  } catch { /* usa padrão */ }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="mb-2">
        <h1 className="text-xl font-semibold text-gray-900">Empresa e marca</h1>
        <p className="text-gray-500 text-sm mt-1">
          Dados, logo e cores que aparecem em todo o sistema e nos documentos.
        </p>
      </div>

      <div className="bg-white rounded-xl p-6 border border-border">
        <ConfiguracaoForm config={config} />
      </div>

      <p className="text-sm text-gray-500 bg-white rounded-xl border border-border px-5 py-4">
        As configurações de cada área ficam junto dela: <Link href="/orcamentos/configuracoes" className="text-primary underline">Orçamentos</Link>,{' '}
        <Link href="/ordens-servico/configuracoes" className="text-primary underline">Ordens de serviço</Link> (inclui responsável técnico e confiabilidade) e{' '}
        <Link href="/financeiro/notas/configuracoes" className="text-primary underline">Notas fiscais</Link>.
      </p>

      {numeracoes.length > 0 && <NumeracaoCard numeracoes={numeracoes.filter((n) => !['orcamento', 'ordem_servico'].includes(n.nome))} />}
    </div>
  )
}
