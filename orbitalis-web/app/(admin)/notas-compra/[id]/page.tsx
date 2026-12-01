import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { api } from '@/lib/api'
import type { Produto } from '@/lib/suprimentos'
import { GerarCompraForm, type Detalhe, type ProdutoLeve } from './gerar-compra'

export default async function GerarCompraPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let d: Detalhe
  try { d = await api.get<Detalhe>(`/notas-compra/${id}`) } catch { notFound() }
  if (d.nota.situacao === 'compra_gerada') redirect('/notas-compra?situacao=compra_gerada')
  const produtos = await api.get<Produto[]>('/produtos?ativo=true').catch(() => [] as Produto[])
  const leves: ProdutoLeve[] = produtos.map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, codigoInterno: p.codigoInterno, precoCusto: Number(p.precoCusto), precoVenda: Number(p.precoVenda), controlaEstoque: p.controlaEstoque }))

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <Link href="/notas-compra" className="text-sm text-gray-500 hover:text-primary">← Notas de compras</Link>
        <h1 className="text-xl font-bold text-gray-900 mt-2">Gerar compra · NF {d.nota.numero ?? '—'}</h1>
        <p className="text-sm text-gray-500">Confira os dados da nota, ligue cada item a um produto do estoque e escolha como foi o pagamento.</p>
      </div>
      {d.itens.length === 0
        ? <div className="bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl p-4">{d.aviso ?? 'Esta nota não tem itens.'}</div>
        : <GerarCompraForm id={id} d={d} produtos={leves} />}
    </div>
  )
}
