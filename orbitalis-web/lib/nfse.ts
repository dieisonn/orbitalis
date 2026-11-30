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
  infoComplementar: string | null; ultimoNumero: number; ibsCbsAntecipar: boolean
  regimeEspecial: string; issAliquota: number | null
  pisAliquota: number; cofinsAliquota: number; irrfAliquota: number; csllAliquota: number; inssAliquota: number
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

function dv(base: number[], pesos: number[]) { const r = base.reduce((t, n, i) => t + n * pesos[i], 0) % 11; return r < 2 ? 0 : 11 - r }
/** CPF (11) ou CNPJ (14) com dígitos verificadores corretos. */
export function cpfCnpjValido(v: string): boolean {
  const d = soDigitos(v); if (/^(\d)\1+$/.test(d)) return false
  const n = d.split('').map(Number)
  if (d.length === 11) {
    const a = (b: number[], p: number) => { const r = (b.reduce((t, x, i) => t + x * (p - i), 0) * 10) % 11; return r === 10 ? 0 : r }
    return a(n.slice(0, 9), 10) === n[9] && a(n.slice(0, 10), 11) === n[10]
  }
  if (d.length === 14) return dv(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[12] && dv(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === n[13]
  return false
}

export type StatusEmissao = {
  configurada: boolean; ambiente: 'restrita' | 'producao'
  ibsCbs?: { inicio: string; ativo: boolean; antecipar: boolean; semNbs: string[]; semTabela: string[]; nbsPadrao: boolean }
}
