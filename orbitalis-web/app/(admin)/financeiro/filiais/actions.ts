'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
const atualizar = () => revalidatePath('/financeiro', 'layout')
export type DadosFilial = { nome: string; cnpj: string; cidade: string; uf: string }

export async function salvarFilial(id: string | null, d: DadosFilial): Promise<Resultado> {
  try { if (id) await api.patch(`/filiais/${id}`, d); else await api.post('/filiais', d); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function alternarFilial(id: string, ativo: boolean): Promise<Resultado> {
  try { await api.patch(`/filiais/${id}`, { ativo }); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
export async function excluirFilial(id: string): Promise<Resultado> {
  try { await api.delete(`/filiais/${id}`); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
