export type ErroGov = { codigo: string; mensagem: string; detalhe?: string }

export type NotaFiscal = {
  id: string; numero: number; status: 'pendente' | 'desconhecido' | 'autorizada' | 'rejeitada' | 'cancelada'
  ambiente: 'restrita' | 'producao'; serie: number; nDps: number
  clienteId: string | null; orcamentoId: string | null
  tomadorDoc: string; tomadorNome: string; codTribNac: string; descricao: string; valor: number; competencia: string
  chaveAcesso: string | null; numeroNfse: string | null; emitidaEm: string | null
  erros: ErroGov[] | null; errosCancelamento: ErroGov[] | null
  canceladaEm: string | null; cancelamentoMotivo: string | null; temXml: boolean; criadoEm: string
}

export const NOTA_STATUS_LABEL: Record<NotaFiscal['status'], string> = {
  pendente: 'Não emitida', desconhecido: 'Aguardando confirmação', autorizada: 'Autorizada', rejeitada: 'Rejeitada', cancelada: 'Cancelada',
}
export const NOTA_STATUS_COR: Record<NotaFiscal['status'], string> = {
  pendente: 'bg-gray-100 text-gray-700', desconhecido: 'bg-amber-100 text-amber-800', autorizada: 'bg-green-100 text-green-800',
  rejeitada: 'bg-red-100 text-red-700', cancelada: 'bg-gray-200 text-gray-600',
}

export type ConfigFiscal = {
  cnpj: string | null; inscricaoMunicipal: string | null; codigoIbge: string | null; cidade: string | null; uf: string | null
  opcaoSimples: '1' | '2' | '3'; apuracaoSimples: '1' | '2' | '3'; aliquotaSimples: number; serie: number
  ambiente: 'restrita' | 'producao'; codTribNacPadrao: string | null; nbsPadrao: string | null
  infoComplementar: string | null; ultimoNumero: number
  certificado: { presente: false } | { presente: true; validade: string | null; titular: string | null; vencido: boolean }
}

export type SugestaoNota = {
  clienteId: string; tomador: { nome: string; documento: string | null }
  descricao: string; valor: number; codTribNac: string | null; nbs: string | null; jaEmitido: number; aviso: string | null
}

export const soDigitos = (v: string) => v.replace(/\D/g, '')
export function docBr(d: string | null | undefined) {
  const x = soDigitos(d ?? '')
  if (x.length === 11) return x.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (x.length === 14) return x.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return d ?? ''
}
