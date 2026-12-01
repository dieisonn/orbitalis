import { createHash, createSign } from 'node:crypto';
import { CODIGO_UF, fusoDaUf, montarChave } from './nfe-chave';
import type { DadosNfe, ItemNfe, TributacaoItem } from './nfe-tipos';
import { r2, totalItem, totalNota, validarDados } from './nfe-validacao';

export const NFE_NS = 'http://www.portalfiscal.inf.br/nfe';
const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';
const TEXTO_HOMOLOG = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
const DEST_HOMOLOG = 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

// Texto de elemento: só & < > são escapados (é o que a canonicalização do XMLDSig também faz)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Remove acentos de nomes/descrições? Não: a NF-e aceita UTF-8. Só normaliza espaços e quebras.
const limpa = (s: string, max: number) => esc(s.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, max));
const tag = (n: string, v: string | number | null | undefined) => (v === undefined || v === null || v === '' ? '' : `<${n}>${v}</${n}>`);
const d2 = (n: number) => n.toFixed(2);
const d4 = (n: number) => n.toFixed(4);

function dhEmi(d: Date, uf: string): string {
  const fuso = fusoDaUf(uf);
  const local = new Date(d.getTime() + Number(fuso.slice(0, 3)) * 3600_000);
  return `${local.toISOString().slice(0, 19)}${fuso}`;
}

function icms(t: TributacaoItem, orig: number, base: number): { xml: string; vBC: number; vICMS: number } {
  if (t.csosn) {
    if (t.csosn === '101') {
      const cred = r2((base * (t.credSnAliquota ?? 0)) / 100);
      return { xml: `<ICMS><ICMSSN101><orig>${orig}</orig><CSOSN>101</CSOSN><pCredSN>${d4(t.credSnAliquota ?? 0)}</pCredSN><vCredICMSSN>${d2(cred)}</vCredICMSSN></ICMSSN101></ICMS>`, vBC: 0, vICMS: 0 };
    }
    const grupo = t.csosn === '500' ? 'ICMSSN500' : 'ICMSSN102';
    return { xml: `<ICMS><${grupo}><orig>${orig}</orig><CSOSN>${t.csosn}</CSOSN></${grupo}></ICMS>`, vBC: 0, vICMS: 0 };
  }
  const cst = t.cst!;
  if (cst === '00') {
    const v = r2((base * (t.icmsAliquota ?? 0)) / 100);
    return { xml: `<ICMS><ICMS00><orig>${orig}</orig><CST>00</CST><modBC>3</modBC><vBC>${d2(base)}</vBC><pICMS>${d4(t.icmsAliquota ?? 0)}</pICMS><vICMS>${d2(v)}</vICMS></ICMS00></ICMS>`, vBC: base, vICMS: v };
  }
  if (cst === '20') {
    const red = t.icmsReducaoBase ?? 0;
    const bc = r2(base * (1 - red / 100));
    const v = r2((bc * (t.icmsAliquota ?? 0)) / 100);
    return { xml: `<ICMS><ICMS20><orig>${orig}</orig><CST>20</CST><modBC>3</modBC><pRedBC>${d4(red)}</pRedBC><vBC>${d2(bc)}</vBC><pICMS>${d4(t.icmsAliquota ?? 0)}</pICMS><vICMS>${d2(v)}</vICMS></ICMS20></ICMS>`, vBC: bc, vICMS: v };
  }
  if (cst === '60') return { xml: `<ICMS><ICMS60><orig>${orig}</orig><CST>60</CST></ICMS60></ICMS>`, vBC: 0, vICMS: 0 };
  return { xml: `<ICMS><ICMS40><orig>${orig}</orig><CST>${cst}</CST></ICMS40></ICMS>`, vBC: 0, vICMS: 0 };
}

function piscofins(nome: 'PIS' | 'COFINS', cst: string, aliq: number | undefined, base: number): { xml: string; valor: number } {
  const p = nome === 'PIS' ? 'pPIS' : 'pCOFINS';
  const v = nome === 'PIS' ? 'vPIS' : 'vCOFINS';
  if (cst === '01' || cst === '02') {
    const valor = r2((base * (aliq ?? 0)) / 100);
    return { xml: `<${nome}><${nome}Aliq><CST>${cst}</CST><vBC>${d2(base)}</vBC><${p}>${d4(aliq ?? 0)}</${p}><${v}>${d2(valor)}</${v}></${nome}Aliq></${nome}>`, valor };
  }
  if (['04', '05', '06', '07', '08', '09'].includes(cst)) return { xml: `<${nome}><${nome}NT><CST>${cst}</CST></${nome}NT></${nome}>`, valor: 0 };
  return { xml: `<${nome}><${nome}Outr><CST>${cst}</CST><vBC>0.00</vBC><${p}>0.0000</${p}><${v}>0.00</${v}></${nome}Outr></${nome}>`, valor: 0 };
}

export interface NfeMontada {
  chave: string;
  /** <NFe> assinada, pronta para ir em enviNFe */
  xml: string;
  valorTotal: number;
  /** NFC-e: dados para o QR Code e a consulta pela chave */
  qrCode: string | null;
}

/** Endereço base do QR Code por UF (NFC-e). Só entra aqui o que foi conferido. */
export const URL_QRCODE: Record<string, { producao: string; restrita: string; consulta: { producao: string; restrita: string } }> = {
  MG: {
    producao: 'https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml',
    restrita: 'https://hportalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml',
    consulta: { producao: 'https://portalsped.fazenda.mg.gov.br/portalnfce', restrita: 'https://hportalsped.fazenda.mg.gov.br/portalnfce' },
  },
};

/** QR Code versão 2.0 (emissão normal): chave|2|tpAmb|idCSC + hash SHA-1(…+CSC). */
export function montarQrCode(args: { url: string; chave: string; ambiente: 'restrita' | 'producao'; cscId: string; csc: string }): string {
  const tpAmb = args.ambiente === 'producao' ? 1 : 2;
  const idToken = String(Number(args.cscId)); // sem zeros à esquerda
  const base = `${args.chave}|2|${tpAmb}|${idToken}`;
  const hash = createHash('sha1').update(base + args.csc).digest('hex').toUpperCase();
  return `${args.url}?p=${base}|${hash}`;
}

export function assinarInfNfe(xmlInf: string, id: string, chavePem: string, certB64: string): string {
  const canonico = xmlInf.replace(/^<infNFe /, `<infNFe xmlns="${NFE_NS}" `);
  const digest = createHash('sha1').update(canonico).digest('base64');
  const signedInfo =
    `<CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>` +
    `<Reference URI="#${id}"><Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>` +
    `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference>`;
  const valor = createSign('RSA-SHA1').update(`<SignedInfo xmlns="${DSIG}">${signedInfo}</SignedInfo>`).sign(chavePem, 'base64');
  return `<Signature xmlns="${DSIG}"><SignedInfo>${signedInfo}</SignedInfo><SignatureValue>${valor}</SignatureValue><KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo></Signature>`;
}

/** Monta e assina a NF-e (55) ou NFC-e (65). Lança Error com a lista de problemas se os dados não servirem. */
export function montarNfe(d: DadosNfe, cert: { chavePem: string; certB64: string }): NfeMontada {
  const erros = validarDados(d);
  if (erros.length) throw new Error(erros.join(' '));
  const em = d.emitente;
  const uf = em.endereco.uf;
  const homolog = d.ambiente === 'restrita';
  const nfce = d.modelo === '65';
  const chave = montarChave({ uf, emissao: d.emissao, cnpj: em.cnpj, modelo: d.modelo, serie: d.serie, numero: d.numero, cNF: d.cNF });
  const id = `NFe${chave}`;

  let vBC = 0, vICMS = 0, vProd = 0, vDesc = 0, vFrete = 0, vOutro = 0, vPIS = 0, vCOFINS = 0;
  const dets = d.itens.map((it: ItemNfe, k) => {
    const bruto = totalItem(it);
    const base = r2(bruto - (it.desconto ?? 0) + (it.frete ?? 0) + (it.outras ?? 0));
    const ic = icms(it.tributacao, it.origem, base);
    const pis = piscofins('PIS', it.tributacao.cstPis, it.tributacao.pisAliquota, base);
    const cof = piscofins('COFINS', it.tributacao.cstCofins, it.tributacao.cofinsAliquota, base);
    vBC += ic.vBC; vICMS += ic.vICMS; vProd += bruto; vDesc += it.desconto ?? 0; vFrete += it.frete ?? 0; vOutro += it.outras ?? 0; vPIS += pis.valor; vCOFINS += cof.valor;
    const ean = it.ean && /^\d{8,14}$/.test(it.ean) ? it.ean : 'SEM GTIN';
    const desc = homolog && nfce && k === 0 ? TEXTO_HOMOLOG : it.descricao;
    return (
      `<det nItem="${k + 1}"><prod>${tag('cProd', limpa(it.codigo, 60))}${tag('cEAN', ean)}${tag('xProd', limpa(desc, 120))}${tag('NCM', it.ncm)}${tag('CEST', it.cest)}` +
      `${tag('CFOP', it.cfop)}${tag('uCom', limpa(it.unidade.toUpperCase(), 6))}${tag('qCom', d4(it.quantidade))}${tag('vUnCom', d4(it.valorUnitario))}${tag('vProd', d2(bruto))}` +
      `${tag('cEANTrib', ean)}${tag('uTrib', limpa(it.unidade.toUpperCase(), 6))}${tag('qTrib', d4(it.quantidade))}${tag('vUnTrib', d4(it.valorUnitario))}` +
      `${it.frete ? tag('vFrete', d2(it.frete)) : ''}${it.desconto ? tag('vDesc', d2(it.desconto)) : ''}${it.outras ? tag('vOutro', d2(it.outras)) : ''}<indTot>1</indTot></prod>` +
      `<imposto>${ic.xml}${pis.xml}${cof.xml}</imposto></det>`
    );
  });
  const vNF = totalNota(d.itens);

  const e = em.endereco;
  const emit =
    `<emit>${tag('CNPJ', em.cnpj)}${tag('xNome', limpa(em.razao, 60))}${tag('xFant', em.fantasia ? limpa(em.fantasia, 60) : '')}` +
    `<enderEmit>${tag('xLgr', limpa(e.logradouro, 60))}${tag('nro', limpa(e.numero, 60))}${tag('xCpl', e.complemento ? limpa(e.complemento, 60) : '')}${tag('xBairro', limpa(e.bairro, 60))}` +
    `${tag('cMun', e.ibge)}${tag('xMun', limpa(e.cidade, 60))}${tag('UF', e.uf)}${tag('CEP', e.cep)}${tag('cPais', '1058')}${tag('xPais', 'BRASIL')}${tag('fone', e.fone?.replace(/\D/g, ''))}</enderEmit>` +
    `${tag('IE', em.ie.replace(/\D/g, '') || 'ISENTO')}${tag('CRT', em.crt)}</emit>`;

  let dest = '';
  const ds = d.destinatario;
  if (nfce) {
    if (ds?.doc) {
      dest = `<dest>${ds.doc.length === 14 ? tag('CNPJ', ds.doc) : tag('CPF', ds.doc)}${tag('xNome', homolog ? DEST_HOMOLOG : ds.nome ? limpa(ds.nome, 60) : '')}${tag('indIEDest', '9')}</dest>`;
    }
  } else if (ds) {
    const de = ds.endereco!;
    dest =
      `<dest>${ds.doc!.length === 14 ? tag('CNPJ', ds.doc) : tag('CPF', ds.doc)}${tag('xNome', homolog ? DEST_HOMOLOG : limpa(ds.nome!, 60))}` +
      `<enderDest>${tag('xLgr', limpa(de.logradouro, 60))}${tag('nro', limpa(de.numero, 60))}${tag('xCpl', de.complemento ? limpa(de.complemento, 60) : '')}${tag('xBairro', limpa(de.bairro, 60))}` +
      `${tag('cMun', de.ibge)}${tag('xMun', limpa(de.cidade, 60))}${tag('UF', de.uf)}${tag('CEP', de.cep)}${tag('cPais', '1058')}${tag('xPais', 'BRASIL')}${tag('fone', de.fone?.replace(/\D/g, ''))}</enderDest>` +
      `${tag('indIEDest', ds.indIE ?? '9')}${ds.indIE === '1' ? tag('IE', ds.ie!.replace(/\D/g, '')) : ''}${tag('email', ds.email ? esc(ds.email.slice(0, 60)) : '')}</dest>`;
  }
  // operação interestadual quando o destinatário está em outra UF (só NF-e)
  const idDest = !nfce && ds?.endereco && ds.endereco.uf !== uf ? '2' : '1';

  const ide =
    `<ide>${tag('cUF', CODIGO_UF[uf])}${tag('cNF', d.cNF)}${tag('natOp', limpa(d.naturezaOperacao, 60))}${tag('mod', d.modelo)}${tag('serie', d.serie)}${tag('nNF', d.numero)}` +
    `${tag('dhEmi', dhEmi(d.emissao, uf))}${tag('tpNF', '1')}${tag('idDest', idDest)}${tag('cMunFG', e.ibge)}${tag('tpImp', nfce ? '4' : '1')}${tag('tpEmis', '1')}${tag('cDV', chave[43])}` +
    `${tag('tpAmb', homolog ? '2' : '1')}${tag('finNFe', '1')}${tag('indFinal', nfce ? '1' : ds?.indIE === '1' ? '0' : '1')}${tag('indPres', nfce ? '1' : '9')}${tag('procEmi', '0')}${tag('verProc', 'Orbitalis 1.0')}</ide>`;

  const total =
    `<total><ICMSTot>${tag('vBC', d2(vBC))}${tag('vICMS', d2(vICMS))}${tag('vICMSDeson', '0.00')}${tag('vFCP', '0.00')}${tag('vBCST', '0.00')}${tag('vST', '0.00')}${tag('vFCPST', '0.00')}${tag('vFCPSTRet', '0.00')}` +
    `${tag('vProd', d2(vProd))}${tag('vFrete', d2(vFrete))}${tag('vSeg', '0.00')}${tag('vDesc', d2(vDesc))}${tag('vII', '0.00')}${tag('vIPI', '0.00')}${tag('vIPIDevol', '0.00')}${tag('vPIS', d2(vPIS))}${tag('vCOFINS', d2(vCOFINS))}${tag('vOutro', d2(vOutro))}${tag('vNF', d2(vNF))}</ICMSTot></total>`;
  const pago = r2(d.pagamentos.reduce((s, p) => s + p.valor, 0));
  const troco = nfce && pago > vNF ? r2(pago - vNF) : 0;
  const pag =
    `<pag>${d.pagamentos.map((p) => `<detPag>${tag('tPag', p.tPag)}${p.tPag === '99' ? tag('xPag', limpa(p.descricao!, 60)) : ''}${tag('vPag', d2(p.valor))}</detPag>`).join('')}${troco ? tag('vTroco', d2(troco)) : ''}</pag>`;
  const infAdic = d.infoComplementar?.trim() ? `<infAdic>${tag('infCpl', limpa(d.infoComplementar, 2000))}</infAdic>` : '';

  const inf = `<infNFe Id="${id}" versao="4.00">${ide}${emit}${dest}${dets.join('')}${total}<transp><modFrete>9</modFrete></transp>${pag}${infAdic}</infNFe>`;
  const assinatura = assinarInfNfe(inf, id, cert.chavePem, cert.certB64);

  let supl = '';
  let qrCode: string | null = null;
  if (nfce) {
    const q = URL_QRCODE[uf];
    if (!q) throw new Error(`NFC-e ainda não está mapeada para a UF ${uf} no Orbitalis.`);
    qrCode = montarQrCode({ url: q[d.ambiente], chave, ambiente: d.ambiente, cscId: d.csc!.id, csc: d.csc!.token });
    supl = `<infNFeSupl><qrCode><![CDATA[${qrCode}]]></qrCode><urlChave>${q.consulta[d.ambiente]}</urlChave></infNFeSupl>`;
  }
  return { chave, xml: `<NFe xmlns="${NFE_NS}">${inf}${supl}${assinatura}</NFe>`, valorTotal: vNF, qrCode };
}
