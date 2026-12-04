'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'

type Res<T = object> = ({ ok: true } & T) | { ok: false; erro: string }
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir.')

/** Texto pronto da cobrança (com PIX). Erros voltam como dado: em produção o Next mascara exceções de server action. */
export async function mensagemCobranca(lancamentoId: string): Promise<Res<{ texto: string }>> {
  try { const r = await api.get<{ texto: string }>(`/financeiro/lancamentos/${lancamentoId}/cobranca-mensagem`); return { ok: true, texto: r.texto } }
  catch (e) { return { ok: false, erro: msg(e) } }
}

export async function marcarCobrancaEnviada(lancamentoId: string): Promise<Res> {
  try { await api.post(`/financeiro/lancamentos/${lancamentoId}/cobranca-enviada`, {}); revalidatePath('/pendencias'); return { ok: true } }
  catch (e) { return { ok: false, erro: msg(e) } }
}

export async function dispensarOs(osId: string, motivo: string): Promise<Res> {
  try { await api.post(`/pendencias/os/${osId}/dispensar`, { motivo }); revalidatePath('/pendencias'); return { ok: true } }
  catch (e) { return { ok: false, erro: msg(e) } }
}
