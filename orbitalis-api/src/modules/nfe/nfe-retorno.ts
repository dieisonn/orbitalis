import { XMLParser } from 'fast-xml-parser';
import { NFE_NS } from './nfe-xml';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false, trimValues: true });
const txt = (v: any): string => (v === undefined || v === null ? '' : String(typeof v === 'object' ? (v['#text'] ?? '') : v).trim());
function achar(o: any, nome: string): any {
  if (!o || typeof o !== 'object') return undefined;
  if (nome in o) return o[nome];
  for (const v of Object.values(o)) { const r = achar(v, nome); if (r !== undefined) return r; }
  return undefined;
}

export interface RetornoAutorizacao {
  /** 100 autorizada · 110/301/302/303 denegada · outros: rejeição ou lote ainda em processamento */
  cStat: string; motivo: string; protocolo: string | null; chave: string | null; dhRecbto: string | null;
  /** <protNFe> pronto para montar o nfeProc */
  protNFe: string | null;
  /** 103/105: lote recebido/em processamento (sem resultado ainda) */
  emProcessamento: boolean;
}

/** Lê retEnviNFe (autorização) ou retConsSitNFe (consulta pela chave). */
export function lerRetornoAutorizacao(soap: string): RetornoAutorizacao {
  const raiz = parser.parse(soap);
  const ret = achar(raiz, 'retEnviNFe') ?? achar(raiz, 'retConsSitNFe');
  if (!ret) throw new Error('Resposta da SEFAZ sem retEnviNFe/retConsSitNFe');
  const prot = achar(ret, 'protNFe');
  const inf = prot?.infProt;
  const cStat = txt(inf?.cStat) || txt(ret.cStat);
  const motivo = txt(inf?.xMotivo) || txt(ret.xMotivo);
  let protNFe: string | null = soap.match(/<(?:\w+:)?protNFe[\s\S]*?<\/(?:\w+:)?protNFe>/)?.[0] ?? null;
  if (protNFe && !/xmlns=/.test(protNFe.slice(0, 120))) protNFe = protNFe.replace(/^<protNFe/, `<protNFe xmlns="${NFE_NS}"`);
  const stLote = txt(ret.cStat);
  return {
    cStat, motivo, protocolo: txt(inf?.nProt) || null, chave: txt(inf?.chNFe) || null, dhRecbto: txt(inf?.dhRecbto) || null,
    protNFe, emProcessamento: !prot && ['103', '105'].includes(stLote),
  };
}

export const AUTORIZADA = '100';
export const DENEGADA = ['110', '301', '302', '303'];
/** Nota que já consta na SEFAZ (duplicidade): consultar pela chave para pegar o protocolo. */
export const JA_AUTORIZADA = '204';

export function montarNfeProc(nfeXml: string, protNFe: string): string {
  return `<nfeProc xmlns="${NFE_NS}" versao="4.00">${nfeXml}${protNFe}</nfeProc>`;
}
export const montarEnviNfe = (nfeXml: string, idLote: number) =>
  `<enviNFe xmlns="${NFE_NS}" versao="4.00"><idLote>${idLote}</idLote><indSinc>1</indSinc>${nfeXml}</enviNFe>`;
export const montarConsulta = (chave: string, ambiente: 'restrita' | 'producao') =>
  `<consSitNFe xmlns="${NFE_NS}" versao="4.00"><tpAmb>${ambiente === 'producao' ? 1 : 2}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${chave}</chNFe></consSitNFe>`;
