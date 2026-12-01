import Link from 'next/link'
import { api } from '@/lib/api'
import { dataBr } from '@/lib/financeiro'
import { InutilizacaoClient } from './client'

type Reg = { id: string; modelo: string; ambiente: string; serie: number; inicio: number; fim: number; justificativa: string; protocolo: string | null; criadoEm: string }

export default async function InutilizacaoPage() {
  const regs = await api.get<Reg[]>('/notas-produto/inutilizacoes').catch(() => [] as Reg[])
  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link href="/financeiro/notas" className="text-sm text-gray-500 hover:text-primary">← Notas fiscais</Link>
        <h1 className="text-lg font-semibold text-gray-900 mt-2">Inutilização de numeração (NF-e / NFC-e)</h1>
        <p className="text-sm text-gray-500 mt-1">Informe à SEFAZ números que foram pulados e não serão usados. Só vale para números sem nota emitida.</p>
      </div>
      <InutilizacaoClient />
      <section className="bg-white border border-border rounded-xl overflow-hidden">
        <h2 className="px-5 py-3 border-b border-border text-sm font-semibold text-gray-900">Já inutilizadas</h2>
        {regs.length === 0 ? <p className="px-5 py-4 text-sm text-gray-400">Nenhuma inutilização registrada.</p> : (
          <ul className="divide-y divide-border">{regs.map((r) => (
            <li key={r.id} className="px-5 py-3 text-sm"><span className="font-medium text-gray-900">{r.modelo === '65' ? 'NFC-e' : 'NF-e'} série {r.serie}: {r.inicio === r.fim ? r.inicio : `${r.inicio} a ${r.fim}`}</span>
              <span className="text-gray-500"> · {dataBr(r.criadoEm)}{r.ambiente === 'restrita' ? ' · homologação' : ''}</span><p className="text-xs text-gray-500">{r.justificativa}</p></li>))}</ul>
        )}
      </section>
    </div>
  )
}
