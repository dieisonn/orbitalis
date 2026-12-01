import Link from 'next/link'
import { ChevronLeft, Hash } from 'lucide-react'
import { api } from '@/lib/api'
import type { OpcoesImpressao } from '@/lib/config-orcamento'
import { ConfigSecao } from '@/components/ui/config-secao'
import { NumeracaoLinhas, type Numeracao } from '../../configuracoes/numeracao-card'
import { ConfigOrcamentoForm } from './config-form'

type Config = { orcamentoIntroducao?: string | null; observacoesOrcamento?: string | null; orcamentoImpressao?: OpcoesImpressao }

export default async function ConfiguracoesOrcamentosPage() {
  const [cfg, numeracoes] = await Promise.all([
    api.get<Config>('/configuracao').catch(() => ({} as Config)),
    api.get<Numeracao[]>('/configuracao/numeracao').catch(() => [] as Numeracao[]),
  ])
  const impressao: OpcoesImpressao = cfg.orcamentoImpressao ?? {
    itemNumero: true, codigo: true, unidade: false, descricaoProduto: false, ncm: false, valorUnitario: true, subtotal: true,
    descricaoServico: false, anexos: true, imagemAnexo: false, vendedor: true, fonte: 'normal',
  }
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/orcamentos" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800"><ChevronLeft size={15} />Orçamentos</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-1">Configurações de orçamentos</h1>
        <p className="text-sm text-gray-500 mt-0.5">Numeração, textos padrão e o que sai no PDF. Tudo aqui vale só para orçamentos.</p>
      </div>

      <ConfigSecao icone={<Hash size={16} />} titulo="Numeração" descricao="Vindo de outro sistema? Defina em que número a contagem continua. Só é possível avançar, nunca voltar, para não repetir números já usados.">
        <NumeracaoLinhas numeracoes={numeracoes.filter((n) => n.nome === 'orcamento')} />
      </ConfigSecao>

      <ConfigOrcamentoForm introducao={cfg.orcamentoIntroducao ?? ''} observacoes={cfg.observacoesOrcamento ?? ''} impressao={impressao} />
    </div>
  )
}
