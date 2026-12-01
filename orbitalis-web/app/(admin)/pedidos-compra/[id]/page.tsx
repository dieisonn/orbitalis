import { notFound } from 'next/navigation'
import { api } from '@/lib/api'
import type { Pedido } from '@/lib/compras'
import { carregarApoioPedido } from '../apoio'
import { PedidoClient } from '../pedido-client'

export default async function PedidoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let pedido: Pedido
  try { pedido = await api.get<Pedido>(`/pedidos-compra/${id}`) } catch { notFound() }
  const apoio = await carregarApoioPedido()
  return <PedidoClient pedido={pedido} {...apoio} />
}
