'use server'

import { api } from '@/lib/api'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')

export async function statusDoisFatores(): Promise<{ ativo: boolean; codigosRestantes: number }> {
  try { return await api.get('/auth/2fa') } catch { return { ativo: false, codigosRestantes: 0 } }
}

export async function iniciarDoisFatores(): Promise<{ ok: true; segredo: string; uri: string } | { ok: false; erro: string }> {
  try { return { ok: true, ...(await api.post<{ segredo: string; uri: string }>('/auth/2fa/iniciar', {})) } } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function ativarDoisFatores(codigo: string): Promise<{ ok: true; codigos: string[] } | { ok: false; erro: string }> {
  try { return { ok: true, codigos: (await api.post<{ codigosRecuperacao: string[] }>('/auth/2fa/ativar', { codigo })).codigosRecuperacao } } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function desativarDoisFatores(senha: string, codigo: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try { await api.post('/auth/2fa/desativar', { senha, codigo }); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
