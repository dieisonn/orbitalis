import { createHash, createVerify } from 'node:crypto';
import * as forge from 'node-forge';
import { XMLParser } from 'fast-xml-parser';
import { chaveValida, dvChave, montarChave } from './nfe-chave';
import { montarNfe, montarQrCode } from './nfe-xml';
import type { DadosNfe } from './nfe-tipos';
import { validarDados } from './nfe-validacao';

const keys = forge.pki.rsa.generateKeyPair(1024);
const c = forge.pki.createCertificate();
c.publicKey = keys.publicKey; c.serialNumber = '01'; c.validity.notBefore = new Date(Date.now() - 1e8); c.validity.notAfter = new Date(Date.now() + 1e10);
c.setSubject([{ name: 'commonName', value: 'T' }]); c.setIssuer([{ name: 'commonName', value: 'T' }]); c.sign(keys.privateKey, forge.md.sha256.create());
const cert = { chavePem: forge.pki.privateKeyToPem(keys.privateKey), certB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes()) };
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false });

const endereco = { logradouro: 'Av. Brasil', numero: '100', bairro: 'Centro', ibge: '3148103', cidade: 'Patos de Minas', uf: 'MG', cep: '38700000' };
const base = (): DadosNfe => ({
  modelo: '55', ambiente: 'restrita', serie: 1, numero: 10, cNF: '12345678', emissao: new Date('2026-12-01T13:00:00Z'),
  naturezaOperacao: 'Venda de mercadoria',
  emitente: { cnpj: '11222333000181', razao: 'Empresa & Cia', ie: '0012345670001', crt: '1', endereco },
  destinatario: { doc: '52998224725', nome: 'Cliente Teste', indIE: '9', endereco: { ...endereco, cidade: 'Uberlândia', ibge: '3170206' } },
  itens: [
    { codigo: 'P1', ean: '7891234567895', descricao: 'Tubo de cobre 1/4', ncm: '74111000', cfop: '5102', unidade: 'm', quantidade: 3, valorUnitario: 10.5, origem: 0, tributacao: { csosn: '102', cstPis: '49', cstCofins: '49' } },
    { codigo: 'P2', descricao: 'Gás <R410>', ncm: '38271000', cfop: '5102', unidade: 'un', quantidade: 1, valorUnitario: 100, desconto: 10, origem: 0, tributacao: { csosn: '102', cstPis: '49', cstCofins: '49' } },
  ],
  pagamentos: [{ tPag: '01', valor: 121.5 }],
});

describe('chave de acesso', () => {
  it('calcula o dígito verificador (exemplo do manual da NF-e)', () => {
    expect(dvChave('3508059999909091027055001000000001518005127')).toBe(3);
    expect(chaveValida('35080599999090910270550010000000015180051273')).toBe(true);
    expect(chaveValida('35080599999090910270550010000000015180051274')).toBe(false);
  });
  it('monta a chave com 44 dígitos e DV válido', () => {
    const ch = montarChave({ uf: 'MG', emissao: new Date('2026-12-01T13:00:00Z'), cnpj: '11222333000181', modelo: '55', serie: 1, numero: 10, cNF: '12345678' });
    expect(ch).toHaveLength(44);
    expect(ch.startsWith('312612112223330001815500100000001011')).toBe(true);
    expect(chaveValida(ch)).toBe(true);
  });
});

describe('NF-e 55', () => {
  it('gera XML na ordem do leiaute, com totais corretos e assinatura que confere', () => {
    const r = montarNfe(base(), cert);
    expect(r.valorTotal).toBe(121.5);
    const o = parser.parse(r.xml);
    const inf = o.NFe.infNFe;
    expect(inf['@_Id']).toBe(`NFe${r.chave}`);
    expect(Object.keys(inf.ide).slice(0, 7)).toEqual(['cUF', 'cNF', 'natOp', 'mod', 'serie', 'nNF', 'dhEmi']);
    expect(inf.ide.dhEmi).toBe('2026-12-01T10:00:00-03:00');
    expect(inf.ide.tpAmb).toBe('2');
    expect(inf.emit.xNome).toBe('Empresa & Cia');
    expect(Object.keys(inf.emit)).toEqual(['CNPJ', 'xNome', 'enderEmit', 'IE', 'CRT']);
    expect(inf.dest.xNome).toMatch(/HOMOLOGACAO/);
    expect(inf.det).toHaveLength(2);
    expect(inf.det[0].prod.cEAN).toBe('7891234567895');
    expect(inf.det[1].prod.cEAN).toBe('SEM GTIN');
    expect(inf.det[1].prod.xProd).toBe('Gás <R410>');
    expect(inf.det[0].imposto.ICMS.ICMSSN102.CSOSN).toBe('102');
    expect(inf.total.ICMSTot.vProd).toBe('131.50');
    expect(inf.total.ICMSTot.vDesc).toBe('10.00');
    expect(inf.total.ICMSTot.vNF).toBe('121.50');
    expect(inf.pag.detPag.tPag).toBe('01');
    // assinatura: digest e RSA-SHA1 conferem
    const infTexto = r.xml.match(/<infNFe [\s\S]*<\/infNFe>/)![0].replace('<infNFe ', '<infNFe xmlns="http://www.portalfiscal.inf.br/nfe" ');
    expect(createHash('sha1').update(infTexto).digest('base64')).toBe(r.xml.match(/<DigestValue>([^<]+)</)![1]);
    const sinfo = r.xml.match(/<SignedInfo>([\s\S]*?)<\/SignedInfo>/)![1];
    const pub = '-----BEGIN CERTIFICATE-----\n' + cert.certB64.match(/.{1,64}/g)!.join('\n') + '\n-----END CERTIFICATE-----';
    expect(createVerify('RSA-SHA1').update(`<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">${sinfo}</SignedInfo>`).verify(pub, r.xml.match(/<SignatureValue>([^<]+)</)![1], 'base64')).toBe(true);
  });
  it('regime normal: ICMS 00 com base e valor, PIS/COFINS com alíquota', () => {
    const d = base();
    d.emitente.crt = '3';
    d.itens = [{ codigo: 'A', descricao: 'Peça', ncm: '84145910', cfop: '5102', unidade: 'un', quantidade: 2, valorUnitario: 50, origem: 0, tributacao: { cst: '00', icmsAliquota: 18, cstPis: '01', pisAliquota: 0.65, cstCofins: '01', cofinsAliquota: 3 } }];
    d.pagamentos = [{ tPag: '15', valor: 100 }];
    const o = parser.parse(montarNfe(d, cert).xml).NFe.infNFe;
    expect(o.det.imposto.ICMS.ICMS00.vICMS).toBe('18.00');
    expect(o.det.imposto.PIS.PISAliq.vPIS).toBe('0.65');
    expect(o.det.imposto.COFINS.COFINSAliq.vCOFINS).toBe('3.00');
    expect(o.total.ICMSTot.vICMS).toBe('18.00');
  });
  it('destinatário de outra UF marca operação interestadual', () => {
    const d = base();
    d.destinatario!.endereco!.uf = 'SP';
    expect(parser.parse(montarNfe(d, cert).xml).NFe.infNFe.ide.idDest).toBe('2');
  });
  it('recusa dados incompletos com mensagens claras', () => {
    const d = base();
    d.itens[0].ncm = '123'; d.pagamentos = [{ tPag: '01', valor: 5 }]; d.destinatario = null; d.emitente.ie = '';
    const msgs = validarDados(d).join(' | ');
    expect(msgs).toMatch(/NCM/); expect(msgs).toMatch(/soma dos pagamentos/); expect(msgs).toMatch(/destinatário/); expect(msgs).toMatch(/inscrição estadual/);
    expect(() => montarNfe(d, cert)).toThrow(/NCM/);
  });
});

describe('NFC-e 65', () => {
  const nfce = (): DadosNfe => ({ ...base(), modelo: '65', serie: 1, numero: 7, destinatario: null, csc: { id: '000001', token: 'ABCDEF0123456789' }, pagamentos: [{ tPag: '01', valor: 130 }] });
  it('gera QR Code v2 com hash SHA-1 do CSC e infNFeSupl antes da assinatura; troco no pagamento', () => {
    const r = montarNfe(nfce(), cert);
    const o = parser.parse(r.xml).NFe;
    expect(o.infNFe.ide.mod).toBe('65');
    expect(o.infNFe.ide.tpImp).toBe('4');
    expect(o.infNFe.det[0].prod.xProd).toMatch(/HOMOLOGACAO/);
    expect(o.infNFe.pag.vTroco).toBe('8.50');
    expect(o.infNFe.dest).toBeUndefined();
    const esperado = createHash('sha1').update(`${r.chave}|2|2|1ABCDEF0123456789`).digest('hex').toUpperCase();
    expect(r.qrCode).toBe(`https://hportalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml?p=${r.chave}|2|2|1|${esperado}`);
    expect(r.xml.indexOf('<infNFeSupl>')).toBeLessThan(r.xml.indexOf('<Signature'));
    expect(r.xml.indexOf('</infNFe>')).toBeLessThan(r.xml.indexOf('<infNFeSupl>'));
  });
  it('exige CSC e identifica consumidor acima de R$ 5.000', () => {
    const d = nfce(); d.csc = null;
    expect(validarDados(d).join(' ')).toMatch(/CSC/);
    const g = nfce(); g.itens[0].valorUnitario = 5000; g.pagamentos = [{ tPag: '01', valor: 20000 }];
    expect(validarDados(g).join(' ')).toMatch(/identificar o consumidor/);
  });
  it('QR code usa o id do CSC sem zeros à esquerda', () => {
    expect(montarQrCode({ url: 'u', chave: 'C', ambiente: 'producao', cscId: '000002', csc: 'X' })).toMatch(/^u\?p=C\|2\|1\|2\|[0-9A-F]{40}$/);
  });
});

describe('eventos e DANFE', () => {
  const chave = montarChave({ uf: 'MG', emissao: new Date('2026-12-01T13:00:00Z'), cnpj: '11222333000181', modelo: '55', serie: 1, numero: 10, cNF: '12345678' });
  const verifica = (xml: string, elemento: string) => {
    const o = parser.parse(xml);
    return o;
  };
  it('Carta de Correção: leiaute, sequência e assinatura que confere', () => {
    const { montarEventoCce } = require('./nfe-evento');
    const xml = montarEventoCce({ chave, cnpj: '11222333000181', uf: 'MG', ambiente: 'restrita', correcao: 'Corrigir o complemento do endereço do destinatário', sequencia: 2, quando: new Date('2026-12-02T13:00:00Z'), ...cert });
    const o = verifica(xml, 'infEvento');
    const inf = o.envEvento.evento.infEvento;
    expect(inf['@_Id']).toBe(`ID110110${chave}02`);
    expect(inf.tpEvento).toBe('110110');
    expect(inf.nSeqEvento).toBe('2');
    expect(inf.detEvento.descEvento).toBe('Carta de Correcao');
    expect(Object.keys(inf.detEvento)).toEqual(['descEvento', 'xCorrecao', 'xCondUso', '@_versao']);
    // assinatura confere
    const canon = xml.match(/<infEvento[\s\S]*?<\/infEvento>/)![0].replace('<infEvento ', '<infEvento xmlns="http://www.portalfiscal.inf.br/nfe" ');
    expect(o.envEvento.evento.Signature.SignedInfo.Reference.DigestValue).toBe(createHash('sha1').update(canon).digest('base64'));
    expect(() => montarEventoCce({ chave, cnpj: '11222333000181', uf: 'MG', ambiente: 'restrita', correcao: 'curta', sequencia: 1, quando: new Date(), ...cert })).toThrow(/15 a 1000/);
    expect(() => montarEventoCce({ chave, cnpj: '11222333000181', uf: 'MG', ambiente: 'restrita', correcao: 'Correção com tamanho suficiente', sequencia: 21, quando: new Date(), ...cert })).toThrow(/20 cartas/);
  });
  it('Inutilização: Id no padrão, faixa validada e digest correto', () => {
    const { montarInutilizacao } = require('./nfe-evento');
    const xml = montarInutilizacao({ cnpj: '11222333000181', uf: 'MG', ambiente: 'restrita', ano: 2026, modelo: '55', serie: 1, inicio: 5, fim: 8, justificativa: 'Numeração pulada por erro de sistema', ...cert });
    const o = parser.parse(xml);
    expect(o.inutNFe.infInut['@_Id']).toBe('ID31261122233300018155001000000005000000008');
    expect(o.inutNFe.infInut.nNFFin).toBe('8');
    const canon = xml.match(/<infInut[\s\S]*?<\/infInut>/)![0].replace('<infInut ', '<infInut xmlns="http://www.portalfiscal.inf.br/nfe" ');
    expect(o.inutNFe.Signature.SignedInfo.Reference.DigestValue).toBe(createHash('sha1').update(canon).digest('base64'));
    expect(() => montarInutilizacao({ cnpj: '11222333000181', uf: 'MG', ambiente: 'restrita', ano: 2026, modelo: '55', serie: 1, inicio: 9, fim: 8, justificativa: 'Numeração pulada por erro de sistema', ...cert })).toThrow(/Faixa/);
  });
  it('DANFE: gera um PDF válido a partir do XML', async () => {
    const { gerarDanfe } = require('./danfe');
    const r = montarNfe(base(), cert);
    const proc = `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">${r.xml}<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>${r.chave}</chNFe><dhRecbto>2026-12-01T10:00:05-03:00</dhRecbto><nProt>131260000000001</nProt><cStat>100</cStat></infProt></protNFe></nfeProc>`;
    const pdf: Buffer = await gerarDanfe(proc, { ambiente: 'restrita' });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(2000);
    require('fs').writeFileSync('/tmp/e2e/danfe-teste.pdf', pdf);
  });
});
