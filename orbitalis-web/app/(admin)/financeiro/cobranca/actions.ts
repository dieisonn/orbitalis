'use server'
import { revalidatePath } from 'next/cache'
import { api } from '@/lib/api'
import type { Resultado } from '@/lib/suprimentos'

export async function salvarCobranca(d: { pixChave: string; pixBeneficiario: string; pixCidade: string; instrucoes: string; multaPercentual: number; jurosMensalPercentual: number }): Promise<Resultado> {
  try { await api.put('/financeiro/cobranca-config', d); revalidatePath('/financeiro/cobranca'); return { ok: true } } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível salvar' } }
}

export type ContaCobranca = { id: string; banco: string; nomeBanco: string; agencia: string; agenciaDv: string | null; conta: string; contaDv: string | null; carteira: string; variacaoCarteira: string | null; convenio: string | null; codigoBeneficiario: string | null; ativo: boolean; validadoEm: string | null }
export type PendenteRemessa = { id: string; numero: number; descricao: string; valor: number; vencimento: string; nossoNumero: string | null; contaCobrancaId: string | null; cliente: string | null }
export type DadosConta = { banco: string; agencia: string; agenciaDv: string; conta: string; contaDv: string; carteira: string; variacaoCarteira: string; convenio: string; codigoBeneficiario: string }

export async function salvarContaCobranca(d: DadosConta): Promise<Resultado> {
  try { await api.put('/financeiro/contas-cobranca', d); revalidatePath('/financeiro/cobranca'); return { ok: true } } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível salvar' } }
}
export async function validarContaCobranca(id: string, validada: boolean): Promise<Resultado> {
  try { await api.patch(`/financeiro/contas-cobranca/${id}/validada`, { validada }); revalidatePath('/financeiro/cobranca'); return { ok: true } } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível atualizar' } }
}
export async function gerarRemessa(contaCobrancaId: string, lancamentoIds: string[]): Promise<{ ok: true; nome: string; conteudo: string; titulos: number } | { ok: false; erro: string }> {
  try {
    const r = await api.post<{ nome: string; conteudo: string; titulos: number }>('/financeiro/remessa', { contaCobrancaId, lancamentoIds })
    revalidatePath('/financeiro/cobranca')
    return { ok: true, ...r }
  } catch (e) { return { ok: false, erro: e instanceof Error ? e.message : 'Não foi possível gerar a remessa' } }
}
