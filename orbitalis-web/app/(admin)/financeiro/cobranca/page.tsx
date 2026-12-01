import { api } from '@/lib/api'
import { CobrancaClient, type ConfigCobranca } from './client'

export default async function CobrancaPage() {
  const cfg = await api.get<ConfigCobranca>('/financeiro/cobranca-config').catch(() => null)
  return <CobrancaClient cfg={cfg ?? { pixChave: null, pixBeneficiario: null, pixCidade: null, instrucoes: null, multaPercentual: 0, jurosMensalPercentual: 0 }} />
}
