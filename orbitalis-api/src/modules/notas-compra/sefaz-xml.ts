import { createHash, createSign } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { XMLParser } from 'fast-xml-parser';

export const NFE_NS = 'http://www.portalfiscal.inf.br/nfe';
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, trimValues: true });
const arr = <T>(v: T | T[] | undefined | null): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: any): string | null => { if (v === undefined || v === null) return null; const s = String(typeof v === 'object' ? (v['#text'] ?? '') : v).trim(); return s === '' ? null : s; };

/** Pedido de distribuição por NSU (a sequência que a SEFAZ guarda por CNPJ). */
export function montarDistribuicao(args: { ambiente: 'restrita' | 'producao'; cnpj: string; uf: string; ultNsu: string }): string {
  const nsu = args.ultNsu.replace(/\D/g, '').padStart(15, '0');
  return `<distDFeInt xmlns="${NFE_NS}" versao="1.01"><tpAmb>${args.ambiente === 'producao' ? 1 : 2}</tpAmb><cUFAutor>${args.uf}</cUFAutor><CNPJ>${args.cnpj}</CNPJ><distNSU><ultNSU>${nsu}</ultNSU></distNSU></distDFeInt>`;
}

export interface DocDistribuido { nsu: string; schema: string; xml: string }
export interface RetornoDistribuicao { cStat: string; motivo: string; ultNsu: string; maxNsu: string; docs: DocDistribuido[] }

/** Lê o SOAP de resposta da distribuição e descompacta cada docZip (base64 + gzip). */
export function lerRetornoDistribuicao(soap: string): RetornoDistribuicao {
  const raiz = parser.parse(soap);
  const ret = achar(raiz, 'retDistDFeInt');
  if (!ret) throw new Error('Resposta da SEFAZ sem retDistDFeInt');
  const docs = arr<any>(ret.loteDistDFeInt?.docZip).map((d) => ({
    nsu: String(d['@_NSU'] ?? ''), schema: String(d['@_schema'] ?? ''),
    xml: gunzipSync(Buffer.from(String(typeof d === 'object' ? d['#text'] : d), 'base64')).toString('utf8'),
  }));
  return { cStat: txt(ret.cStat) ?? '', motivo: txt(ret.xMotivo) ?? '', ultNsu: txt(ret.ultNSU) ?? '', maxNsu: txt(ret.maxNSU) ?? '', docs };
}

function achar(o: any, nome: string): any {
  if (!o || typeof o !== 'object') return undefined;
  if (nome in o) return o[nome];
  for (const v of Object.values(o)) { const r = achar(v, nome); if (r !== undefined) return r; }
  return undefined;
}

/** Evento de cancelamento (110111) recebido para uma nota: devolve a chave, senão null. */
export function lerEventoCancelamento(xml: string): string | null {
  const r = parser.parse(xml);
  const inf = achar(r, 'infEvento');
  const ev = txt(inf?.tpEvento) ?? txt(r?.resEvento?.tpEvento);
  const chave = txt(inf?.chNFe) ?? txt(r?.resEvento?.chNFe);
  return ev === '110111' && chave ? chave : null;
}

// ───────────── Manifestação do destinatário ─────────────
export type TipoManifestacao = 'ciencia' | 'confirmada' | 'desconhecida' | 'nao_realizada';
export const EVENTOS: Record<TipoManifestacao, { codigo: string; descricao: string }> = {
  ciencia: { codigo: '210210', descricao: 'Ciencia da Operacao' },
  confirmada: { codigo: '210200', descricao: 'Confirmacao da Operacao' },
  desconhecida: { codigo: '210220', descricao: 'Desconhecimento da Operacao' },
  nao_realizada: { codigo: '210240', descricao: 'Operacao nao Realizada' },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const dhBr = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';

/**
 * Evento de manifestação já assinado (XMLDSig enveloped, RSA-SHA1, como a NF-e exige).
 * O XML é montado já em forma canônica: a forma canônica do infEvento é o próprio texto com o namespace declarado nele.
 */
export function montarEventoManifestacao(args: {
  tipo: TipoManifestacao; chave: string; cnpj: string; ambiente: 'restrita' | 'producao'; quando: Date; justificativa?: string; sequencia?: number; lote?: number
  chavePem: string; certB64: string
}): string {
  const ev = EVENTOS[args.tipo];
  const seq = args.sequencia ?? 1;
  const id = `ID${ev.codigo}${args.chave}${String(seq).padStart(2, '0')}`;
  const just = args.tipo === 'nao_realizada' ? args.justificativa?.trim() ?? '' : '';
  if (args.tipo === 'nao_realizada' && (just.length < 15 || just.length > 255)) throw new Error('A justificativa deve ter de 15 a 255 caracteres');
  const corpo =
    `<cOrgao>91</cOrgao><tpAmb>${args.ambiente === 'producao' ? 1 : 2}</tpAmb><CNPJ>${args.cnpj}</CNPJ><chNFe>${args.chave}</chNFe>` +
    `<dhEvento>${dhBr(args.quando)}</dhEvento><tpEvento>${ev.codigo}</tpEvento><nSeqEvento>${seq}</nSeqEvento><verEvento>1.00</verEvento>` +
    `<detEvento versao="1.00"><descEvento>${ev.descricao}</descEvento>${just ? `<xJust>${esc(just)}</xJust>` : ''}</detEvento>`;
  const infSemNs = `<infEvento Id="${id}">${corpo}</infEvento>`;
  const canonico = infSemNs.replace('<infEvento ', `<infEvento xmlns="${NFE_NS}" `);
  const digest = createHash('sha1').update(canonico).digest('base64');
  const signedInfo =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference>`;
  const valor = createSign('RSA-SHA1').update(`<SignedInfo xmlns="${DSIG}">${signedInfo}</SignedInfo>`).sign(args.chavePem, 'base64');
  const assinatura = `<Signature xmlns="${DSIG}"><SignedInfo>${signedInfo}</SignedInfo><SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${args.certB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return `<envEvento xmlns="${NFE_NS}" versao="1.00"><idLote>${args.lote ?? 1}</idLote><evento versao="1.00">${infSemNs}${assinatura}</evento></envEvento>`;
}

export interface RetornoEvento { ok: boolean; cStat: string; motivo: string; protocolo?: string }
/** Resposta do NFeRecepcaoEvento4. 135/136 = registrado; 573 = já havia o mesmo evento (conta como feito). */
export function lerRetornoEvento(soap: string): RetornoEvento {
  const raiz = parser.parse(soap);
  const env = achar(raiz, 'retEnvEvento');
  if (!env) throw new Error('Resposta da SEFAZ sem retEnvEvento');
  const lote = txt(env.cStat) ?? '';
  const ev = arr<any>(env.retEvento)[0]?.infEvento;
  const cStat = txt(ev?.cStat) ?? lote;
  const motivo = txt(ev?.xMotivo) ?? txt(env.xMotivo) ?? '';
  return { ok: ['135', '136', '573'].includes(cStat), cStat, motivo, protocolo: txt(ev?.nProt) ?? undefined };
}
