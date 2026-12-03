'use server'
import { api } from '@/lib/api'

export async function triarOs(osId: string, tecnicoId: string, dataAgendamento: string) {
  try {
    await api.patch(`/ordens-servico/${osId}/triar`, { tecnicoId, dataAgendamento })
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao despachar' }
  }
}

// Triagem em bloco: atribui um técnico (e, opcionalmente, uma nova data) a várias O.S.
export async function atribuirTecnicoLote(ids: string[], tecnicoId: string, dataAgendamento?: string) {
  try {
    const r = await api.patch<{ atribuidas: number; agendadas: number; ignoradas: number }>('/ordens-servico/bulk-tecnico', {
      ids, tecnicoId, ...(dataAgendamento ? { dataAgendamento } : {}),
    })
    return { ok: true as const, ...r }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao atribuir técnico' }
  }
}

export async function cancelarOs(osId: string, motivo: string, detalhe: string) {
  try {
    await api.patch(`/ordens-servico/${osId}/cancelar`, { motivo, detalhe: detalhe.trim() || null })
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao cancelar' }
  }
}

// "2026-11-03T14:30" (horário de Brasília, digitado no campo) → instante em UTC
const paraInstante = (local?: string) => (local ? new Date(`${local}:00-03:00`).toISOString() : undefined)

export async function alterarStatusOs(osId: string, status: string, quando?: string, observacao?: string, cancelamento?: { motivo: string; detalhe: string }) {
  try {
    await api.patch(`/ordens-servico/${osId}/status`, {
      status, dataOcorrencia: paraInstante(quando), observacao: observacao?.trim() || undefined,
      ...(status === 'cancelada' && cancelamento ? { cancelamentoMotivo: cancelamento.motivo, cancelamentoDetalhe: cancelamento.detalhe.trim() || null } : {}),
    })
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao alterar status' }
  }
}

export async function concluirOs(
  osId: string,
  data: { assinaturaBase64?: string | null; tipoGas?: string; quantidadeGasGramas?: number },
) {
  try {
    await api.patch(`/ordens-servico/${osId}/concluir`, data)
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao concluir' }
  }
}

export async function alterarStatusLote(ids: string[], status: string, quando?: string, observacao?: string, cancelamento?: { motivo: string; detalhe: string }) {
  try {
    const res = await api.patch<{ atualizadas: number }>('/ordens-servico/bulk-status', {
      ids, status, dataOcorrencia: paraInstante(quando), observacao: observacao?.trim() || undefined,
      ...(status === 'cancelada' && cancelamento ? { cancelamentoMotivo: cancelamento.motivo, cancelamentoDetalhe: cancelamento.detalhe.trim() || null } : {}),
    })
    return { ok: true as const, atualizadas: res.atualizadas }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao alterar status em lote' }
  }
}

export async function definirAuxiliares(osId: string, tecnicoIds: string[]) {
  try {
    await api.patch(`/ordens-servico/${osId}/auxiliares`, { tecnicoIds })
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao salvar auxiliares' }
  }
}

export async function resolverAviso(osId: string, avisoId: string, resolvido: boolean) {
  try {
    await api.patch(`/ordens-servico/${osId}/avisos/${avisoId}`, { resolvido })
    return { ok: true as const }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao atualizar o aviso' }
  }
}

export async function criarExtensaoOs(osId: string, dados: { dataAgendamento: string; horaInicio?: string; horaFim?: string; tecnicoId?: string; avaliacao: string; motivo: string }) {
  try {
    const r = await api.post<{ id: string; numero: number }>(`/ordens-servico/${osId}/extensao`, dados)
    return { ok: true as const, id: r.id }
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : 'Erro ao criar a extensão' }
  }
}
