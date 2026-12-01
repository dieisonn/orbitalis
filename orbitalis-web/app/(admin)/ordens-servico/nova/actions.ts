'use server'

import { redirect } from 'next/navigation'
import { api } from '@/lib/api'

export async function criarOs(params: {
  clienteId: string
  ambienteId: string
  tecnicoId: string
  auxiliaresIds?: string[]
  dataAgendamento: string
  observacoesGerais: string
  tipo?: string
  modeloChecklistId?: string
  semChecklist?: boolean
  tipoServicoId: string
  tiposServicoExtras?: string[]
  enderecoId?: string
  dias?: { data: string; horaInicio: string; horaFim: string }[]
  equipamentosIds?: string[]
  horaInicio: string
  horaFim: string
  orcamentoId?: string
  prioridade?: string
}) {
  await api.post('/ordens-servico', {
    // sem ambiente escolhido, a API usa o ambiente padrão "Sem local definido" do cliente
    ...(params.ambienteId ? { ambienteId: params.ambienteId } : { clienteId: params.clienteId }),
    tecnicoId:         params.tecnicoId        || undefined,
    ...(params.tecnicoId && params.auxiliaresIds?.length ? { auxiliaresIds: params.auxiliaresIds } : {}),
    tipo:              params.tipo             || undefined,
    ...(params.prioridade && params.prioridade !== 'normal' ? { prioridade: params.prioridade } : {}),
    modeloChecklistId: params.semChecklist ? undefined : params.modeloChecklistId || undefined,
    ...(params.semChecklist ? { semChecklist: true } : {}),
    tipoServicoId:     params.tipoServicoId    || undefined,
    ...(params.dias?.length ? { dias: params.dias.map((d) => ({ data: d.data, horaInicio: d.horaInicio || null, horaFim: d.horaFim || null })) } : {}),
    ...(params.enderecoId ? { enderecoId: params.enderecoId } : {}),
    ...(params.tiposServicoExtras?.length ? { tiposServicoExtras: params.tiposServicoExtras } : {}),
    ...(params.equipamentosIds?.length ? { equipamentosIds: params.equipamentosIds } : {}),
    ...(params.orcamentoId ? { orcamentoId: params.orcamentoId } : {}),
    origem:            params.orcamentoId ? 'orcamento_aprovado' : 'manual_admin',
    dataAgendamento:   params.dataAgendamento,
    horaInicio:        params.horaInicio       || undefined,
    horaFim:           params.horaFim          || undefined,
    observacoesGerais: params.observacoesGerais || undefined,
  })
  redirect(params.orcamentoId ? `/orcamentos/${params.orcamentoId}` : '/ordens-servico')
}
