import Link from 'next/link'
import { ChevronLeft, Hash, Briefcase, ClipboardCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { ConfigSecao } from '@/components/ui/config-secao'
import { NumeracaoLinhas, type Numeracao } from '../../configuracoes/numeracao-card'
import { ResponsavelTecnicoCard } from '../../configuracoes/responsavel-tecnico-card'
import { ConfiabilidadeCard } from '../../configuracoes/confiabilidade-card'
import { ConfigOsForm } from './config-form'

type Tecnico = { id: string; email: string; nome: string | null; crea: string | null }
type Config = {
  instrucoesOs?: string | null; agrupamentoOsPadrao?: 'cliente' | 'ambiente' | null
  responsavelTecnicoId?: string | null; responsavelTecnico?: Tecnico | null
  mttrLimiteHoras?: number | null; mtbfLimiteDias?: number | null; custoHoraParada?: number | null
}

export default async function ConfiguracoesOsPage() {
  const [cfg, numeracoes, tecnicos] = await Promise.all([
    api.get<Config>('/configuracao').catch(() => ({} as Config)),
    api.get<Numeracao[]>('/configuracao/numeracao').catch(() => [] as Numeracao[]),
    api.get<{ data: Tecnico[] }>('/usuarios/tecnicos?perPage=1000').then((r) => r.data).catch(() => [] as Tecnico[]),
  ])
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/ordens-servico" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800"><ChevronLeft size={15} />Ordens de serviço</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-1">Configurações de O.S. e manutenção</h1>
        <p className="text-sm text-gray-500 mt-0.5">Numeração, impressão, responsável técnico (PMOC) e metas de confiabilidade.</p>
      </div>

      <ConfigSecao icone={<Hash size={16} />} titulo="Numeração" descricao="Vindo de outro sistema? Defina em que número a contagem continua. Só é possível avançar, nunca voltar.">
        <NumeracaoLinhas numeracoes={numeracoes.filter((n) => n.nome === 'ordem_servico')} />
      </ConfigSecao>

      <ConfigOsForm instrucoes={cfg.instrucoesOs ?? ''} agrupamento={cfg.agrupamentoOsPadrao ?? 'cliente'} />

      <ConfigSecao icone={<Briefcase size={16} />} titulo="Cadastros desta área" descricao="O que alimenta as ordens de serviço.">
        <div className="grid sm:grid-cols-2 gap-3">
          <Link href="/servicos" className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-surface text-sm"><Briefcase size={16} className="text-primary" /><span><b className="font-medium text-gray-900">Tipos de O.S.</b><br /><span className="text-xs text-gray-500">Siglas, cores e duração padrão</span></span></Link>
          <Link href="/checklists" className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-surface text-sm"><ClipboardCheck size={16} className="text-primary" /><span><b className="font-medium text-gray-900">Modelos de checklist</b><br /><span className="text-xs text-gray-500">O que o técnico confere em campo</span></span></Link>
        </div>
      </ConfigSecao>

      <ResponsavelTecnicoCard tecnicos={tecnicos} responsavelTecnicoId={cfg.responsavelTecnicoId ?? null} responsavelTecnico={cfg.responsavelTecnico ?? null} />
      <ConfiabilidadeCard mttrLimiteHoras={cfg.mttrLimiteHoras ?? null} mtbfLimiteDias={cfg.mtbfLimiteDias ?? null} custoHoraParada={cfg.custoHoraParada ?? null} />
    </div>
  )
}
