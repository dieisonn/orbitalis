import { api } from '@/lib/api'
import type { Fornecedor, Produto } from '@/lib/suprimentos'

export async function carregarApoioPedido() {
  const [fornecedores, produtos] = await Promise.all([
    api.get<Fornecedor[]>('/fornecedores?ativo=true').catch(() => [] as Fornecedor[]),
    api.get<Produto[]>('/produtos?ativo=true').catch(() => [] as Produto[]),
  ])
  return {
    fornecedores: fornecedores.map((f) => ({ id: f.id, nome: f.nomeFantasia ?? f.razaoSocial })),
    produtos: produtos.map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, precoCusto: Number(p.precoCusto), controlaEstoque: p.controlaEstoque })),
  }
}
