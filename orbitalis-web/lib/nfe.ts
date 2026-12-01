export type ConfigNfe = {
  inscricaoEstadual: string | null; endLogradouro: string | null; endNumero: string | null; endComplemento: string | null; endBairro: string | null; endCep: string | null; endFone: string | null
  serieNfe: number; serieNfce: number; cscId: string | null; cscConfigurado: boolean
  cfopPadrao: string; tribIcmsPadrao: string; icmsAliquotaPadrao: number; cstPisPadrao: string; cstCofinsPadrao: string
  regime: '1' | '3' | '4'; regimeNormal: boolean; ambiente: 'restrita' | 'producao'; uf: string | null
  ultimoNumeroNfe: number; ultimoNumeroNfce: number
  ufNfeSuportada: boolean; ufNfceSuportada: boolean; ufsNfe: string[]; ufsNfce: string[]
  pronta: boolean; pendencias: string[]
}

export type NotaProduto = {
  id: string; numero: number; modelo: '55' | '65'; status: 'pendente' | 'desconhecido' | 'autorizada' | 'rejeitada' | 'denegada' | 'cancelada'
  ambiente: string; serie: number; nNF: number; chave: string; protocolo: string | null; cStat: string | null; motivo: string | null
  valorTotal: number; emitidaEm: string; vendaId: string | null; qrCode: string | null
  cartasCorrecao?: { seq: number; texto: string; protocolo: string | null; em: string }[] | null
}

export const STATUS_NOTA_PRODUTO: Record<NotaProduto['status'], { rotulo: string; cor: string }> = {
  pendente: { rotulo: 'Enviando', cor: 'bg-amber-50 text-amber-800' },
  desconhecido: { rotulo: 'Sem resposta: consultar', cor: 'bg-amber-50 text-amber-800' },
  autorizada: { rotulo: 'Autorizada', cor: 'bg-green-50 text-green-700' },
  rejeitada: { rotulo: 'Rejeitada', cor: 'bg-red-50 text-red-700' },
  denegada: { rotulo: 'Denegada', cor: 'bg-red-50 text-red-700' },
  cancelada: { rotulo: 'Cancelada', cor: 'bg-gray-100 text-gray-600' },
}

export type ItemRascunho = {
  codigo: string; ean?: string; descricao: string; ncm: string; cest?: string; cfop: string; unidade: string; quantidade: number; valorUnitario: number; desconto?: number; origem: number
  csosn?: string; cst?: string; icmsAliquota?: number; cstPis: string; cstCofins: string; pisAliquota?: number; cofinsAliquota?: number
}
export type Rascunho = {
  modelo: '55' | '65'; vendaId: string; clienteId: string; naturezaOperacao: string
  destinatario: { doc?: string; nome: string; indIE: '1' | '2' | '9'; email?: string; enderecoTexto?: string; cidade?: string; uf?: string }
  itens: ItemRascunho[]; pagamentos: { tPag: string; valor: number; descricao?: string }[]; avisos: string[]
}

export const FORMAS_PAGAMENTO: [string, string][] = [
  ['01', 'Dinheiro'], ['02', 'Cheque'], ['03', 'Cartão de crédito'], ['04', 'Cartão de débito'], ['05', 'Crédito da loja'], ['15', 'Boleto bancário'],
  ['17', 'PIX'], ['16', 'Depósito bancário'], ['18', 'Transferência'], ['90', 'Sem pagamento'], ['99', 'Outros'],
]
