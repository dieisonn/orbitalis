'use server'

import type { Regime } from '@/lib/tributos'

import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { NotaFiscal } from '@/lib/nfse'

const msg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir')
const atualizar = () => { revalidatePath('/financeiro', 'layout'); revalidatePath('/orcamentos', 'layout') }

export type DadosNota = {
  clienteId: string; orcamentoId?: string; tomadorDocumento?: string; tomadorNome?: string; salvarDocumentoNoCliente?: boolean; descricao: string; valor: number; codTribNac: string; nbs?: string; competencia?: string
  tomadorIm?: string; tomadorEmail?: string; tomadorTelefone?: string; tomadorCep?: string; tomadorLogradouro?: string; tomadorNumero?: string; tomadorComplemento?: string
  tomadorBairro?: string; tomadorCidade?: string; tomadorUf?: string; tomadorCodMunicipio?: string; localPrestacaoIbge?: string; desconto?: number
  issRetido?: boolean; issAliquota?: number | null; retPisCofins?: boolean; retIrrf?: boolean; retCsll?: boolean; retInss?: boolean
}
/** Regime e alíquotas da empresa, para a prévia de tributos na emissão. */
export async function regimeFiscal(): Promise<Regime | null> {
  try { return (await api.get<{ regime: Regime }>('/fiscal/status')).regime ?? null } catch { return null }
}
export type ResultadoNota = { ok: true; nota: NotaFiscal } | { ok: false; erro: string; nota?: NotaFiscal }

/** Cria a nota e já envia ao governo. Se o envio falhar, a nota fica salva para tentar de novo. */
export async function emitirNota(d: DadosNota): Promise<ResultadoNota> {
  let nota: NotaFiscal
  try { nota = await api.post<NotaFiscal>('/notas-fiscais', d) } catch (e) { return { ok: false, erro: msg(e) } }
  return reenviarNota(nota.id)
}

export async function reenviarNota(id: string): Promise<ResultadoNota> {
  try {
    const nota = await api.post<NotaFiscal>(`/notas-fiscais/${id}/emitir`, {})
    atualizar()
    if (nota.status === 'rejeitada') return { ok: false, erro: `O governo rejeitou a nota${nota.erros?.[0]?.mensagem ? `: ${nota.erros[0].mensagem}` : '. Veja o motivo na lista.'}`, nota }
    return { ok: true, nota }
  } catch (e) { atualizar(); return { ok: false, erro: msg(e) } }
}

export async function cancelarNota(id: string, motivo: string, codigo: '1' | '2' | '9'): Promise<ResultadoNota> {
  try {
    const nota = await api.post<NotaFiscal>(`/notas-fiscais/${id}/cancelar`, { motivo, codigo })
    atualizar()
    if (nota.status !== 'cancelada') return { ok: false, erro: 'O governo não aceitou o cancelamento. Veja o motivo na nota.', nota }
    return { ok: true, nota }
  } catch (e) { return { ok: false, erro: msg(e) } }
}

export async function excluirNota(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try { await api.delete(`/notas-fiscais/${id}`); atualizar(); return { ok: true } } catch (e) { return { ok: false, erro: msg(e) } }
}

/** Endereço cadastrado do cliente (texto livre + CEP/cidade/UF, se houver) para preencher o tomador da nota. */
export async function enderecoCadastro(clienteId: string): Promise<{ ok: true; endereco: string; cep: string | null; cidade: string | null; uf: string | null } | { ok: false }> {
  try {
    const c = await api.get<{ endereco?: string | null; cep?: string | null; cidade?: string | null; uf?: string | null }>(`/clientes/${clienteId}`)
    return { ok: true, endereco: c.endereco ?? '', cep: c.cep ?? null, cidade: c.cidade ?? null, uf: c.uf ?? null }
  } catch { return { ok: false } }
}
