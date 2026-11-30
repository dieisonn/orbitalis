import { api } from '@/lib/api'
import { ConfiguracaoForm } from './form'
import { ResponsavelTecnicoCard } from './responsavel-tecnico-card'
import { ConfiabilidadeCard } from './confiabilidade-card'
import { NumeracaoCard, type Numeracao } from './numeracao-card'
import { FiscalCard } from './fiscal-card'
import type { ConfigFiscal } from '@/lib/nfse'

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

type Tecnico = { id: string; email: string; nome: string | null; crea: string | null }

export default async function ConfiguracoesPage({
}: {
  searchParams: Promise<Record<string, string>>
}) {

  let config: Config = {
    nomeEmpresa: 'Orbitalis', nomeFantasia: null, logoUrl: null,
    corPrimaria: '#0505ad', cnpj: null, telefone: null, endereco: null,
  }
  let tecnicos: Tecnico[] = []
  let numeracoes: Numeracao[] = []
  let fiscal: ConfigFiscal | null = null
  try {
    [config] = await Promise.all([
      api.get<Config>('/configuracao'),
    ])
    const tecnicosRes = await api.get<{ data: Tecnico[] }>('/usuarios/tecnicos?perPage=1000').catch(() => ({ data: [] as Tecnico[] }))
    tecnicos = tecnicosRes.data
    numeracoes = await api.get<Numeracao[]>('/configuracao/numeracao').catch(() => [] as Numeracao[])
    fiscal = await api.get<ConfigFiscal>('/fiscal/config').catch(() => null)
  } catch { /* usa padrão */ }

  return (
    <div className="max-w-2xl space-y-6">
      <div className="mb-2">
        <h1 className="text-xl font-semibold text-gray-900">Configurações</h1>
        <p className="text-gray-500 text-sm mt-1">
          Personalize a identidade visual da plataforma.
        </p>
      </div>

      <div className="bg-white rounded-xl p-6 border border-border">
        <ConfiguracaoForm config={config} />
      </div>

      <ResponsavelTecnicoCard
        tecnicos={tecnicos}
        responsavelTecnicoId={config.responsavelTecnicoId ?? null}
        responsavelTecnico={config.responsavelTecnico ?? null}
      />

      {fiscal && <FiscalCard config={fiscal} />}

      {numeracoes.length > 0 && <NumeracaoCard numeracoes={numeracoes} />}

      <ConfiabilidadeCard
        mttrLimiteHoras={config.mttrLimiteHoras ?? null}
        mtbfLimiteDias={config.mtbfLimiteDias ?? null}
        custoHoraParada={config.custoHoraParada ?? null}
      />
    </div>
  )
}
