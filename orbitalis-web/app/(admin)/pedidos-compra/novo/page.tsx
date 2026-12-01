import { carregarApoioPedido } from '../apoio'
import { PedidoClient } from '../pedido-client'

export default async function NovoPedidoPage() {
  const apoio = await carregarApoioPedido()
  return <PedidoClient pedido={null} {...apoio} />
}
