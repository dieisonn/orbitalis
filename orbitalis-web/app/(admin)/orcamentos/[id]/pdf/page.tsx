import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import { PrintOrcamento } from './print-orcamento'

type Config = { nomeEmpresa: string; nomeFantasia: string | null; logoUrl: string | null; corPrimaria: string | null; cnpj: string | null; telefone: string | null; endereco: string | null }
type Props = { params: Promise<{ id: string }> }

/** O título vira o nome sugerido em "Salvar como PDF". */
export async function generateMetadata({ params }: Props) {
  const { id } = await params
  try {
    const [orc, config] = await Promise.all([api.get<any>(`/orcamentos/${id}`), api.get<Config>('/configuracao').catch(() => null)])
    const limpa = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
    const cli = orc.cliente?.nomeFantasia || orc.cliente?.razaoSocial || ''
    return { title: `${limpa(config?.nomeFantasia || config?.nomeEmpresa || 'Proposta')} - ${limpa(cli)} - ORC-${String(orc.numero).padStart(4, '0')}` }
  } catch {
    return { title: 'Proposta' }
  }
}

export default async function OrcamentoPdfPage({ params }: Props) {
  const { id } = await params
  try {
    const [orc, config] = await Promise.all([
      api.get<any>(`/orcamentos/${id}`),
      api.get<Config>('/configuracao').catch(() => null),
    ])
    return <PrintOrcamento orc={orc} config={config} />
  } catch {
    notFound()
  }
}
