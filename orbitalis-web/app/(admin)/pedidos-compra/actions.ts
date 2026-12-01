'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Pedido } from '@/lib/compras'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
type R<T = object> = ({ ok: true } & T) | { ok: false; erro: string }
const atualizar = () => { revalidatePath('/pedidos-compra', 'layout'); revalidatePath('/produtos', 'layout'); revalidatePath('/estoque'); revalidatePath('/financeiro', 'layout') }

export type DadosPedido = {
  fornecedorId: string | null; previsaoEntrega: string | null; frete: number; observacoes: string
  itens: { produtoId: string | null; descricao: string; unidade: string; quantidade: number; custoUnitario: number }[]
  status?: 'cotacao' | 'pedido'
}

export async function salvarPedido(id: string | null, d: DadosPedido): Promise<R<{ id: string }>> {
  try { const p = id ? await api.patch<Pedido>(`/pedidos-compra/${id}`, d) : await api.post<Pedido>('/pedidos-compra', d); atualizar(); return { ok: true, id: p.id } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function mudarStatusPedido(id: string, status: 'cotacao' | 'pedido' | 'cancelado'): Promise<R> {
  try { await api.post(`/pedidos-compra/${id}/status`, { status }); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function duplicarPedido(id: string): Promise<R<{ id: string }>> {
  try { const p = await api.post<Pedido>(`/pedidos-compra/${id}/duplicar`, {}); atualizar(); return { ok: true, id: p.id } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function excluirPedido(id: string): Promise<R> {
  try { await api.delete(`/pedidos-compra/${id}`); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function receberPedido(id: string, d: { itens: { itemId: string; quantidade: number; custoUnitario?: number }[]; documento?: string; contaPagar?: { vencimento: string; parcelas?: number; intervalo?: string } }): Promise<R> {
  try { await api.post(`/pedidos-compra/${id}/receber`, d); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
