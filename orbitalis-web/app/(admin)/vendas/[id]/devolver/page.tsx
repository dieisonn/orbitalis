import Link from 'next/link'
import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import type { ItemDevolvivel } from '@/lib/compras'
import { DevolverClient } from './client'

export default async function DevolverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let itens: ItemDevolvivel[]
  try { itens = await api.get<ItemDevolvivel[]>(`/devolucoes/venda/${id}/itens`) } catch { notFound() }
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <Link href={`/vendas/${id}`} className="text-sm text-gray-500 hover:text-primary">← Venda</Link>
        <h1 className="text-xl font-semibold text-gray-900 mt-2">Registrar devolução</h1>
        <p className="text-sm text-gray-500 mt-0.5">Escolha o que voltou. Os itens que retornam ao estoque são devolvidos ao saldo; o reembolso ao cliente pode virar uma conta a pagar.</p>
      </div>
      <DevolverClient vendaId={id} itens={itens} />
    </div>
  )
}
