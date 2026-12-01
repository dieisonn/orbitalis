import Link from 'next/link'
import { ChevronLeft } from 'lucide-react'
import { api } from '@/lib/api'
import type { ConfigFiscal } from '@/lib/nfse'
import { FiscalCard } from '../../../configuracoes/fiscal-card'

export default async function ConfiguracoesNotasPage() {
  const fiscal = await api.get<ConfigFiscal>('/fiscal/config').catch(() => null)
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/financeiro/notas" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800"><ChevronLeft size={15} />Notas fiscais</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-1">Configurações de notas fiscais</h1>
        <p className="text-sm text-gray-500 mt-0.5">Emitente, regime tributário, certificado digital e dados da NFS-e. O logo e os dados da empresa ficam em Administração → Empresa e marca.</p>
      </div>
      {fiscal ? <FiscalCard config={fiscal} /> : <p className="text-sm text-gray-500">Configurações fiscais indisponíveis no momento.</p>}
    </div>
  )
}
