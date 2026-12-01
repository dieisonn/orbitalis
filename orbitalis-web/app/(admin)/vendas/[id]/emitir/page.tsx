import Link from 'next/link'
import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import type { ConfigNfe, Rascunho } from '@/lib/nfe'
import { EmitirForm } from './emitir-form'

export default async function EmitirPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ modelo?: string }> }) {
  const { id } = await params
  const modelo = (await searchParams).modelo === '65' ? '65' : '55'
  const [cfg, rascunho] = await Promise.all([
    api.get<ConfigNfe>('/fiscal/nfe-config').catch(() => null),
    api.get<Rascunho>(`/notas-produto/rascunho/venda/${id}?modelo=${modelo}`).catch(() => null),
  ])
  if (!rascunho) notFound()
  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <Link href={`/vendas/${id}`} className="text-sm text-gray-500 hover:text-primary">← Venda</Link>
      <h1 className="text-xl font-bold text-gray-900">Emitir {modelo === '55' ? 'NF-e (modelo 55)' : 'NFC-e (modelo 65)'}</h1>
      {cfg && !cfg.pronta && <div className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-3">Configuração fiscal incompleta: {cfg.pendencias.join(', ')}. <Link href="/financeiro/notas/configuracoes" className="underline">Abrir configurações</Link></div>}
      {cfg?.ambiente === 'restrita' && <div className="text-sm bg-blue-50 border border-blue-200 text-blue-900 rounded-lg p-3">Ambiente de homologação: a nota não tem valor fiscal.</div>}
      <EmitirForm rascunho={rascunho} vendaId={id} regimeNormal={cfg?.regimeNormal ?? false} />
    </div>
  )
}
