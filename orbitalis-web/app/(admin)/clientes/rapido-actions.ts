'use server'

import { api } from '@/lib/api'

export type ClienteCriado = { id: string; razaoSocial: string; nomeFantasia: string | null; endereco: string; telefone: string | null }
export type AmbienteCriado = { id: string; nome: string; localizacaoInterna: string; clienteId: string; enderecoId?: string | null }

/**
 * Cadastro rápido durante outra tarefa (criar O.S., criar evento): só o essencial do cliente e,
 * se pedido, um primeiro ambiente — o resto se completa depois na tela de Clientes/Ambientes.
 */
export type ResultadoClienteRapido =
  | { ok: true; cliente: ClienteCriado; ambiente: AmbienteCriado | null }
  | { ok: false; error: string; existente?: ClienteCriado }

/**
 * Devolve o erro como dado: em produção o Next esconde a mensagem de erros lançados por server actions
 * ("An unexpected response was received from the server"), e o usuário não sabe o que corrigir.
 */
export async function criarClienteRapido(
  d: { razaoSocial: string; documento?: string; telefone?: string; endereco: string },
  ambiente?: { nome: string; localizacaoInterna: string },
): Promise<ResultadoClienteRapido> {
  try {
    return { ok: true, ...(await criar(d, ambiente)) }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Não foi possível cadastrar o cliente.'
    // CPF/CNPJ já cadastrado: devolve o cliente existente para o usuário poder usá-lo
    const doc = d.documento?.replace(/\D/g, '')
    if (doc && /já cadastrado/i.test(msg)) {
      try {
        const r = await api.get<{ data: { id: string; documento?: string | null; razaoSocial: string; nomeFantasia?: string | null; endereco: string; telefone?: string | null }[] }>(`/clientes?q=${doc}&perPage=5`)
        const c = r.data.find((x) => (x.documento ?? '').replace(/\D/g, '') === doc)
        if (c) return { ok: false, error: `Já existe um cliente com este CPF/CNPJ: "${c.razaoSocial}".`, existente: { id: c.id, razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia ?? null, endereco: c.endereco, telefone: c.telefone ?? null } }
      } catch { /* cai na mensagem simples */ }
    }
    return { ok: false, error: msg }
  }
}

async function criar(
  d: { razaoSocial: string; documento?: string; telefone?: string; endereco: string },
  ambiente?: { nome: string; localizacaoInterna: string },
): Promise<{ cliente: ClienteCriado; ambiente: AmbienteCriado | null }> {
  const vazio = (v?: string) => (v && v.trim() ? v.trim() : undefined)
  const res = await api.post<{ cliente: { id: string } }>('/clientes', {
    razaoSocial: d.razaoSocial.trim(),
    documento: vazio(d.documento?.replace(/\D/g, '')),
    telefone: vazio(d.telefone),
    endereco: d.endereco.trim(),
  })
  const cliente: ClienteCriado = {
    id: res.cliente.id, razaoSocial: d.razaoSocial.trim(), nomeFantasia: null,
    endereco: d.endereco.trim(), telefone: vazio(d.telefone) ?? null,
  }
  if (!ambiente) return { cliente, ambiente: null }

  const nome = ambiente.nome.trim() || 'Principal'
  const localizacaoInterna = ambiente.localizacaoInterna.trim() || d.endereco.trim()
  const amb = await api.post<{ id: string }>('/ambientes', {
    clienteId: cliente.id, nome, localizacaoInterna,
    metrosQuadrados: '0', capacidadeTermica: 'A definir',   // completar depois em Ambientes
  })
  return { cliente, ambiente: { id: amb.id, nome, localizacaoInterna, clienteId: cliente.id } }
}

/** Cadastro rápido de um ambiente para um cliente já existente (sem sair da tela de O.S.). */
export async function criarAmbienteRapido(
  clienteId: string,
  d: { nome: string; localizacaoInterna: string },
  enderecoId?: string | null,
): Promise<AmbienteCriado> {
  const nome = d.nome.trim() || 'Principal'
  const localizacaoInterna = d.localizacaoInterna.trim() || nome
  const amb = await api.post<{ id: string }>('/ambientes', {
    clienteId, nome, localizacaoInterna, enderecoId: enderecoId || null,
    metrosQuadrados: '0', capacidadeTermica: 'A definir',   // completar depois em Ambientes
  })
  return { id: amb.id, nome, localizacaoInterna, clienteId, enderecoId: enderecoId || null }
}
