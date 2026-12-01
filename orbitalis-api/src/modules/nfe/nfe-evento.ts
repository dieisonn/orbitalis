import { createHash, createSign } from 'node:crypto';
import { CODIGO_UF, fusoDaUf } from './nfe-chave';
import { NFE_NS } from './nfe-xml';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');


/** Assinatura XMLDSig (RSA-SHA1, enveloped, C14N) do elemento `infEvento`/`infInut` identificado por `id`. */
export function assinarInf(inf: string, elemento: 'infEvento' | 'infInut', id: string, chavePem: string, certB64: string): string {
  const canonico = inf.replace(`<${elemento} `, `<${elemento} xmlns="${NFE_NS}" `);
  const digest = createHash('sha1').update(canonico).digest('base64');
  const signedInfo =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference>`;
  const valor = createSign('RSA-SHA1').update(`<SignedInfo xmlns="${DSIG}">${signedInfo}</SignedInfo>`).sign(chavePem, 'base64');
  return `<Signature xmlns="${DSIG}"><SignedInfo>${signedInfo}</SignedInfo><SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
}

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
  const assinatura = assinarInf(inf, 'infEvento', id, a.chavePem, a.certB64);
  return `<envEvento xmlns="${NFE_NS}" versao="1.00"><idLote>${a.lote ?? 1}</idLote><evento versao="1.00">${inf}${assinatura}</evento></envEvento>`;
}

const COND_USO = 'A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o do Convenio S/N, de 15 de dezembro de 1970 e pode ser utilizada para regularizacao de erro ocorrido na emissao de documento fiscal, desde que o erro nao esteja relacionado com: I - as variaveis que determinam o valor do imposto tais como: base de calculo, aliquota, diferenca de preco, quantidade, valor da operacao ou da prestacao; II - a correcao de dados cadastrais que implique mudanca do remetente ou do destinatario; III - a data de emissao ou de saida.';

/** Carta de Correção (110110) da NF-e (modelo 55), assinada. `sequencia` de 1 a 20. */
export function montarEventoCce(a: {
  chave: string; cnpj: string; uf: string; ambiente: 'restrita' | 'producao'; correcao: string; sequencia: number; quando: Date; chavePem: string; certB64: string; lote?: number
}): string {
  const txt = a.correcao.replace(/\s+/g, ' ').trim();
  if (txt.length < 15 || txt.length > 1000) throw new Error('A correção deve ter de 15 a 1000 caracteres');
  if (!Number.isInteger(a.sequencia) || a.sequencia < 1 || a.sequencia > 20) throw new Error('Limite de 20 cartas de correção por nota');
  const id = `ID110110${a.chave}${String(a.sequencia).padStart(2, '0')}`;
  const fuso = fusoDaUf(a.uf);
  const dh = new Date(a.quando.getTime() + Number(fuso.slice(0, 3)) * 3600_000).toISOString().slice(0, 19) + fuso;
  const inf =
    `<infEvento Id="${id}"><cOrgao>${CODIGO_UF[a.uf]}</cOrgao><tpAmb>${a.ambiente === 'producao' ? 1 : 2}</tpAmb><CNPJ>${a.cnpj}</CNPJ><chNFe>${a.chave}</chNFe>` +
    `<dhEvento>${dh}</dhEvento><tpEvento>110110</tpEvento><nSeqEvento>${a.sequencia}</nSeqEvento><verEvento>1.00</verEvento>` +
    `<detEvento versao="1.00"><descEvento>Carta de Correcao</descEvento><xCorrecao>${esc(txt)}</xCorrecao><xCondUso>${COND_USO}</xCondUso></detEvento></infEvento>`;
  const assinatura = assinarInf(inf, 'infEvento', id, a.chavePem, a.certB64);
  return `<envEvento xmlns="${NFE_NS}" versao="1.00"><idLote>${a.lote ?? 1}</idLote><evento versao="1.00">${inf}${assinatura}</evento></envEvento>`;
}

/** Pedido de inutilização de numeração (assinado). */
export function montarInutilizacao(a: {
  cnpj: string; uf: string; ambiente: 'restrita' | 'producao'; ano: number; modelo: '55' | '65'; serie: number; inicio: number; fim: number; justificativa: string; chavePem: string; certB64: string
}): string {
  const just = a.justificativa.replace(/\s+/g, ' ').trim();
  if (just.length < 15 || just.length > 255) throw new Error('A justificativa deve ter de 15 a 255 caracteres');
  if (a.inicio < 1 || a.fim < a.inicio || a.fim - a.inicio > 9999) throw new Error('Faixa de numeração inválida');
  const aa = String(a.ano % 100).padStart(2, '0');
  const id = `ID${CODIGO_UF[a.uf]}${aa}${a.cnpj}${a.modelo}${String(a.serie).padStart(3, '0')}${String(a.inicio).padStart(9, '0')}${String(a.fim).padStart(9, '0')}`;
  const inf =
    `<infInut Id="${id}"><tpAmb>${a.ambiente === 'producao' ? 1 : 2}</tpAmb><xServ>INUTILIZAR</xServ><cUF>${CODIGO_UF[a.uf]}</cUF><ano>${aa}</ano><CNPJ>${a.cnpj}</CNPJ>` +
    `<mod>${a.modelo}</mod><serie>${a.serie}</serie><nNFIni>${a.inicio}</nNFIni><nNFFin>${a.fim}</nNFFin><xJust>${esc(just)}</xJust></infInut>`;
  const assinatura = assinarInf(inf, 'infInut', id, a.chavePem, a.certB64);
  return `<inutNFe xmlns="${NFE_NS}" versao="4.00">${inf}${assinatura}</inutNFe>`;
}
