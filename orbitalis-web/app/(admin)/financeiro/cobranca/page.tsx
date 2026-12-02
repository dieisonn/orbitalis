import { api } from '@/lib/api'
import { CobrancaClient, type ConfigCobranca } from './client'
import { BancoCobranca } from './banco'
import type { ContaCobranca, PendenteRemessa } from './actions'

export default async function CobrancaPage() {
  const [cfg, contas, pendentes] = await Promise.all([
    api.get<ConfigCobranca>('/financeiro/cobranca-config').catch(() => null),
    api.get<ContaCobranca[]>('/financeiro/contas-cobranca').catch(() => [] as ContaCobranca[]),
    api.get<PendenteRemessa[]>('/financeiro/remessa/pendentes').catch(() => [] as PendenteRemessa[]),
  ])
  return (
    <div className="space-y-8">
      <CobrancaClient cfg={cfg ?? { pixChave: null, pixBeneficiario: null, pixCidade: null, instrucoes: null, multaPercentual: 0, jurosMensalPercentual: 0 }} />
      <BancoCobranca contas={contas} pendentes={pendentes} />
    </div>
  )
}
