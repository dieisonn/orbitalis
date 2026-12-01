import { createHash, createSign } from 'node:crypto';
import { CODIGO_UF, fusoDaUf } from './nfe-chave';
import { NFE_NS } from './nfe-xml';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Evento de cancelamento (110111) da NF-e/NFC-e, assinado, para o web service de eventos da UF. */
export function montarEventoCancelamento(a: {
  chave: string; cnpj: string; uf: string; ambiente: 'restrita' | 'producao'; protocolo: string; justificativa: string; quando: Date; chavePem: string; certB64: string; lote?: number
}): string {
  const just = a.justificativa.replace(/\s+/g, ' ').trim();
  if (just.length < 15 || just.length > 255) throw new Error('A justificativa deve ter de 15 a 255 caracteres');
  const id = `ID110111${a.chave}01`;
  const fuso = fusoDaUf(a.uf);
  const dh = new Date(a.quando.getTime() + Number(fuso.slice(0, 3)) * 3600_000).toISOString().slice(0, 19) + fuso;
  const inf =
    `<infEvento Id="${id}"><cOrgao>${CODIGO_UF[a.uf]}</cOrgao><tpAmb>${a.ambiente === 'producao' ? 1 : 2}</tpAmb><CNPJ>${a.cnpj}</CNPJ><chNFe>${a.chave}</chNFe>` +
    `<dhEvento>${dh}</dhEvento><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento>` +
    `<detEvento versao="1.00"><descEvento>Cancelamento</descEvento><nProt>${a.protocolo}</nProt><xJust>${esc(just)}</xJust></detEvento></infEvento>`;
  const canonico = inf.replace('<infEvento ', `<infEvento xmlns="${NFE_NS}" `);
  const digest = createHash('sha1').update(canonico).digest('base64');
  const signedInfo =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference>`;
  const valor = createSign('RSA-SHA1').update(`<SignedInfo xmlns="${DSIG}">${signedInfo}</SignedInfo>`).sign(a.chavePem, 'base64');
  const assinatura = `<Signature xmlns="${DSIG}"><SignedInfo>${signedInfo}</SignedInfo><SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${a.certB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  return `<envEvento xmlns="${NFE_NS}" versao="1.00"><idLote>${a.lote ?? 1}</idLote><evento versao="1.00">${inf}${assinatura}</evento></envEvento>`;
}
