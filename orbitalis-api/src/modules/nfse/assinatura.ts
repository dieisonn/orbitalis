import { createHash, createSign } from 'node:crypto';
import { NFSE_NS } from './dps';

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

/**
 * Assina o elemento com `Id` (infDPS, infPedReg) em XMLDSig (enveloped, RSA-SHA256).
 * O XML de dps.ts já está em forma canônica; a forma canônica do elemento assinado é o texto dele
 * com a declaração do namespace herdado da raiz.
 */
export function assinarXml(xml: string, chavePem: string, certificadoB64: string): string {
  const m = xml.match(/<(inf[A-Za-z]+) Id="([^"]+)">[\s\S]*<\/\1>/);
  if (!m) throw new Error('Documento sem elemento com Id para assinar');
  const [elemento, nome, id] = m;
  const canonico = elemento.replace(`<${nome} Id=`, `<${nome} xmlns="${NFSE_NS}" Id=`);
  const digest = createHash('sha256').update(canonico).digest('base64');
  const signedInfo =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>` +
    `<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms>` +
    `<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform>` +
    `<Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod>` +
    `<DigestValue>${digest}</DigestValue></Reference>`;
  const valor = createSign('RSA-SHA256').update(`<SignedInfo xmlns="${DSIG}">${signedInfo}</SignedInfo>`).sign(chavePem, 'base64');
  const assinatura =
    `<Signature xmlns="${DSIG}"><SignedInfo>${signedInfo}</SignedInfo><SignatureValue>${valor}</SignatureValue>` +
    `<KeyInfo><X509Data><X509Certificate>${certificadoB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  const fim = xml.lastIndexOf('</');
  return xml.slice(0, fim) + assinatura + xml.slice(fim);
}
