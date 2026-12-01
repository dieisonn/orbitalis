export type PrioridadeOs = 'baixa' | 'normal' | 'alta' | 'urgente'
export const PRIORIDADES_OS: { valor: PrioridadeOs; rotulo: string; cor: string }[] = [
  { valor: 'urgente', rotulo: 'Urgente', cor: 'bg-red-50 text-red-700 border-red-200' },
  { valor: 'alta', rotulo: 'Alta', cor: 'bg-amber-50 text-amber-800 border-amber-200' },
  { valor: 'normal', rotulo: 'Normal', cor: 'bg-gray-50 text-gray-600 border-gray-200' },
  { valor: 'baixa', rotulo: 'Baixa', cor: 'bg-blue-50 text-blue-700 border-blue-200' },
]
export const corPrioridade = (p?: string | null) => PRIORIDADES_OS.find((x) => x.valor === p)?.cor ?? PRIORIDADES_OS[2].cor
export const rotuloPrioridade = (p?: string | null) => PRIORIDADES_OS.find((x) => x.valor === p)?.rotulo ?? 'Normal'
