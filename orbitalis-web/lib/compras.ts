// Tipos e utilidades de pedidos de compra, devoluções e transportadoras
export type StatusPedido = 'cotacao' | 'pedido' | 'parcial' | 'recebido' | 'cancelado'
export const STATUS_PEDIDO: Record<StatusPedido, { rotulo: string; cor: string }> = {
  cotacao: { rotulo: 'Cotação', cor: 'bg-gray-100 text-gray-700' },
  pedido: { rotulo: 'Aguardando entrega', cor: 'bg-blue-50 text-blue-700' },
  parcial: { rotulo: 'Recebido em parte', cor: 'bg-amber-50 text-amber-800' },
  recebido: { rotulo: 'Recebido', cor: 'bg-green-50 text-green-700' },
  cancelado: { rotulo: 'Cancelado', cor: 'bg-red-50 text-red-700' },
}
export type ItemPedido = { id?: string; produtoId: string | null; descricao: string; unidade: string; quantidade: number; custoUnitario: number; quantidadeRecebida?: number }
export type Pedido = {
  id: string; numero: number; status: StatusPedido; fornecedor: { id: string; razaoSocial: string; nomeFantasia: string | null } | null
  previsaoEntrega: string | null; frete: number; observacoes: string | null; recebidoEm: string | null; criadoEm: string
  itens: (ItemPedido & { id: string; quantidadeRecebida: number })[]; subtotal: number; total: number
}
export type Transportadora = {
  id: string; nome: string; cpfCnpj: string | null; inscricaoEstadual: string | null; telefone: string | null; email: string | null
  placa: string | null; ufPlaca: string | null; observacoes: string | null; ativo: boolean
}
export type ItemDevolvivel = {
  id: string; descricao: string; unidade: string; categoria: string; produtoId: string | null; quantidade: number; devolvido: number
  disponivel: number; valorUnitario: number; controlaEstoque: boolean; estoqueBaixado: number
}
export type Devolucao = {
  id: string; numero: number; data: string; motivo: string | null; total: number; acaoFinanceira: string; lancamentoId: string | null
  venda: { id: string; numero: number; titulo: string; cliente: string }
  itens: { id: string; descricao: string; unidade: string; quantidade: number; valorUnitario: number; voltaEstoque: boolean }[]
}
