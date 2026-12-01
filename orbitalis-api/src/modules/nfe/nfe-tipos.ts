export type ModeloNfe = '55' | '65';
export type AmbienteFiscal = 'restrita' | 'producao';

export interface EnderecoNfe {
  logradouro: string; numero: string; complemento?: string | null; bairro: string;
  ibge: string; cidade: string; uf: string; cep: string; fone?: string | null;
}
export interface EmitenteNfe {
  cnpj: string; razao: string; fantasia?: string | null; ie: string;
  /** 1 Simples Nacional · 2 Simples (excesso de sublimite) · 3 Regime normal · 4 MEI */
  crt: '1' | '2' | '3' | '4';
  endereco: EnderecoNfe;
}
export interface DestinatarioNfe {
  /** CPF (11) ou CNPJ (14), só dígitos */
  doc?: string | null; nome?: string | null;
  /** 1 contribuinte · 2 isento · 9 não contribuinte */
  indIE?: '1' | '2' | '9'; ie?: string | null; email?: string | null;
  endereco?: EnderecoNfe | null;
}
export interface TributacaoItem {
  /** Simples Nacional: 101 · 102 · 103 · 300 · 400 · 500 */
  csosn?: string;
  /** Regime normal: 00 · 20 · 40 · 41 · 50 · 60 */
  cst?: string;
  icmsAliquota?: number; icmsReducaoBase?: number;
  /** Crédito do Simples (CSOSN 101) */
  credSnAliquota?: number;
  cstPis: string; pisAliquota?: number;
  cstCofins: string; cofinsAliquota?: number;
}
export interface ItemNfe {
  codigo: string; ean?: string | null; descricao: string; ncm: string; cest?: string | null; cfop: string;
  unidade: string; quantidade: number; valorUnitario: number; desconto?: number; frete?: number; outras?: number;
  /** 0 nacional · 1 estrangeira (importação direta) · 2 estrangeira (mercado interno) … */
  origem: number;
  tributacao: TributacaoItem;
}
export interface PagamentoNfe { tPag: string; valor: number; descricao?: string }

export interface DadosNfe {
  modelo: ModeloNfe;
  ambiente: AmbienteFiscal;
  serie: number; numero: number;
  /** 8 dígitos, diferente do número da nota */
  cNF: string;
  emissao: Date;
  naturezaOperacao: string;
  emitente: EmitenteNfe;
  destinatario?: DestinatarioNfe | null;
  itens: ItemNfe[];
  pagamentos: PagamentoNfe[];
  infoComplementar?: string | null;
  /** NFC-e: identificação do CSC cadastrado na SEFAZ e o próprio código (segredo) */
  csc?: { id: string; token: string } | null;
}
