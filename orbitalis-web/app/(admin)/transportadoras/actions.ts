'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
export type DadosTransportadora = { nome: string; cpfCnpj: string; inscricaoEstadual: string; telefone: string; email: string; placa: string; ufPlaca: string; observacoes: string }

export async function salvarTransportadora(id: string | null, d: DadosTransportadora): Promise<Resultado> {
  try { if (id) await api.patch(`/transportadoras/${id}`, d); else await api.post('/transportadoras', d); revalidatePath('/transportadoras'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function alternarTransportadora(id: string, ativo: boolean): Promise<Resultado> {
  try { await api.patch(`/transportadoras/${id}`, { ativo }); revalidatePath('/transportadoras'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function excluirTransportadora(id: string): Promise<Resultado> {
  try { await api.delete(`/transportadoras/${id}`); revalidatePath('/transportadoras'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
