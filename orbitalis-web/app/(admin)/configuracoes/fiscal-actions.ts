'use server'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { ConfigFiscal } from '@/lib/nfse'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
type R = { ok: true } | { ok: false; erro: string }

export type DadosFiscais = {
  cnpj: string; inscricaoMunicipal: string; codigoIbge: string; opcaoSimples: ConfigFiscal['opcaoSimples']; apuracaoSimples: ConfigFiscal['apuracaoSimples']
  aliquotaSimples: number; serie: number; ambiente: ConfigFiscal['ambiente']; codTribNacPadrao: string; nbsPadrao: string; infoComplementar: string; ibsCbsAntecipar: boolean; ultimoNumero: number
  regimeEspecial: string; issAliquota: number | null
  pisAliquota: number; cofinsAliquota: number; irrfAliquota: number; csllAliquota: number; inssAliquota: number
}

export async function salvarFiscal(d: DadosFiscais): Promise<R> {
  try { await api.put('/fiscal/config', d); revalidatePath('/configuracoes'); revalidatePath('/financeiro', 'layout'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function enviarCertificadoFiscal(arquivoBase64: string, senha: string): Promise<R> {
  try { await api.post('/fiscal/certificado', { arquivoBase64, senha }); revalidatePath('/configuracoes'); revalidatePath('/financeiro', 'layout'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function removerCertificadoFiscal(): Promise<R> {
  try { await api.delete('/fiscal/certificado'); revalidatePath('/configuracoes'); revalidatePath('/financeiro', 'layout'); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}
