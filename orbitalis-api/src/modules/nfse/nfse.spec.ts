import { escolherIbsCbs } from './ibscbs';
import { ehHomologacao, gerarDanfse } from './danfse';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as forge from 'node-forge';
import { assinarXml } from './assinatura';
import { calcularTributos, type EntradaTributos } from './tributos';
import { cifrar, decifrar, lerPfx } from './certificado';
import { dataBrasilia, dpsId, montarCancelamento, montarDps, type DpsEntrada, type Prestador } from './dps';

process.env.JWT_SECRET = 'segredo-de-teste';

const prestador: Prestador = { cnpj: '11222333000181', codigoIbge: '5103403', opcaoSimples: '3', apuracaoSimples: '1', aliquotaSimples: '6.00' };
const base = (ambiente: 'producao' | 'restrita', extra: Partial<DpsEntrada> = {}): DpsEntrada => ({
  ambiente, prestador, serie: 1, numero: 42, emitidaEm: new Date('2026-11-30T12:00:00Z'), competencia: '2026-11-30',
  tomador: { documento: '123.456.789-09', nome: 'Cliente & Filhos <Ltda>', email: 'a@b.com', telefone: '(65) 99999-0000' },
  codTribNac: '140101', nbs: '115012000', descricao: 'Manutenção preventiva de ar-condicionado "split"', valorCentavos: 123456, indDest: false, ...extra,
});

const tmp = mkdtempSync(join(tmpdir(), 'nfse-'));
const xsd = (amb: string, doc: string) => join(__dirname, 'xsd', amb, doc);
function validar(xml: string, amb: 'producao' | 'restrita', doc = 'DPS_v1.01.xsd') {
  const f = join(tmp, `x${Math.random()}.xml`);
  writeFileSync(f, xml);
  try { execFileSync('xmllint', ['--noout', '--schema', xsd(amb, doc), f], { stdio: 'pipe' }); return 'validates'; }
  catch (e: any) { return String(e.stderr || e.message); }
}

/** Certificado A1 de teste (autoassinado) com o CNPJ no CN, como nos e-CNPJ. */
function criarPfx(senha: string, cn = 'ACCO TESTE LTDA:11222333000181') {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey; cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 86_400_000); cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);
  const attrs = [{ name: 'commonName', value: cn }];
  cert.setSubject(attrs); cert.setIssuer(attrs); cert.sign(keys.privateKey, forge.md.sha256.create());
  const der = forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], senha, { algorithm: '3des' })).getBytes();
  return Buffer.from(der, 'binary');
}

describe('DPS', () => {
  it('tomador com endereço, IM, desconto e local da prestação validam no XSD', () => {
    const extra: Partial<DpsEntrada> = {
      descontoCentavos: 5000, localPrestacaoIbge: '3106200',
      tomador: { documento: '11222333000181', nome: 'Empresa X', inscricaoMunicipal: '998', email: 'x@y.com', telefone: '3133334444',
        endereco: { codMunicipio: '3106200', cep: '30130-000', logradouro: 'Av. Afonso Pena', numero: '100', complemento: 'sala 2', bairro: 'Centro' } },
    };
    for (const amb of ['producao', 'restrita'] as const) {
      const x = montarDps(base(amb, extra)).xml;
      expect(x).toContain('<IM>998</IM><xNome>Empresa X</xNome><end><endNac><cMun>3106200</cMun><CEP>30130000</CEP></endNac>');
      expect(x).toContain('<vDescCondIncond><vDescIncond>50.00</vDescIncond></vDescCondIncond>');
      expect(x).toContain('<cLocPrestacao>3106200</cLocPrestacao>');
      expect(validar(x, amb)).toContain('validates');
    }
  });

  it('grupo IBS/CBS: escolhe cIndOp pela tabela e valida no XSD da restrita', () => {
    const esc = escolherIbsCbs('120011000', '140101', '2027-01-05');
    expect(esc).toMatchObject({ cIndOp: '050102', cClassTrib: '000001' });
    expect(escolherIbsCbs('999999999', '140101', '2027-01-05')).toBeNull();
    const x = montarDps(base('restrita', { ibscbs: esc })).xml;
    expect(x).toContain('<IBSCBS><cIndOp>050102</cIndOp><indDest>0</indDest><valores><trib><CST>000</CST><cClassTrib>000001</cClassTrib></trib></valores></IBSCBS>');
    expect(validar(x, 'restrita')).toContain('validates');
    const novo = montarDps(base('restrita', { ibscbs: esc, indDest: undefined })).xml;
    expect(novo).toMatch(/<\/toma><indDest>0<\/indDest><serv>/);
    expect(novo).toContain('<IBSCBS><cIndOp>050102</cIndOp><valores>');
  });

  it('pacote novo da NT 009: indDest logo após o tomador, por data e ambiente', () => {
    const x = montarDps(base('restrita', { indDest: undefined })).xml;
    expect(x).toMatch(/<\/toma><indDest>0<\/indDest><serv>/);
    expect(montarDps(base('producao', { indDest: undefined })).xml).not.toContain('indDest');
    expect(montarDps(base('producao', { indDest: undefined, emitidaEm: new Date('2026-12-01T15:00:00Z') })).xml).toContain('<indDest>0</indDest>');
  });

  it('valida no XSD oficial (produção) e usa o id esperado', () => {
    const { id, xml } = montarDps(base('producao'));
    expect(id).toBe('DPS5103403211222333000181' + '00001' + '000000000000042');
    expect(id).toHaveLength(45);
    expect(validar(xml, 'producao')).toContain('validates');
  });
  it('valida no XSD da produção restrita (leiaute NT 009)', () => {
    expect(validar(montarDps(base('restrita')).xml, 'restrita')).toContain('validates');
  });
  it('MEI e opção sem NBS/IM também validam', () => {
    const x = montarDps(base('producao', { nbs: null, prestador: { ...prestador, opcaoSimples: '2', inscricaoMunicipal: '12345' }, tomador: { documento: '11222333000181', nome: 'Empresa X' } })).xml;
    expect(validar(x, 'producao')).toContain('validates');
    expect(x).toContain('<indTotTrib>0</indTotTrib>');
    expect(x).toContain('<CNPJ>11222333000181</CNPJ>');
  });
  it('escapa texto e tira máscara de CPF/telefone', () => {
    const { xml } = montarDps(base('producao'));
    expect(xml).toContain('Cliente &amp; Filhos &lt;Ltda&gt;');
    expect(xml).toContain('<CPF>12345678909</CPF>');
    expect(xml).toContain('<fone>65999990000</fone>');
    expect(xml).toContain('<vServ>1234.56</vServ>');
    expect(xml).toContain('<dhEmi>2026-11-30T09:00:00-03:00</dhEmi>');
  });
  it('informações complementares fixas validam no XSD (produção e restrita)', () => {
    const extra = { infoComplementar: '%TOTAL APROX. DOS TRIBUTOS FEDERAIS E MUNICIPAIS 6% - LEI 12.741/2012 - FONTE IBPT' };
    for (const amb of ['producao', 'restrita'] as const) {
      const { xml } = montarDps(base(amb, extra));
      expect(xml).toContain('<infoCompl><xInfComp>%TOTAL APROX.');
      expect(validar(xml, amb)).toContain('validates');
    }
  });
  it('data de Brasília e id do cancelamento', () => {
    expect(dataBrasilia(new Date('2026-12-01T02:30:00Z'))).toBe('2026-11-30');
    expect(dpsId(prestador, 7, 3)).toMatch(/00007000000000000003$/);
  });
  it('o evento de cancelamento valida no XSD', () => {
    const chave = '5'.repeat(50);
    const x = montarCancelamento({ ambiente: 'producao', prestador, chaveAcesso: chave, em: new Date('2026-11-30T12:00:00Z'), codigoMotivo: '2', motivo: 'Serviço não prestado ao cliente' });
    expect(validar(x, 'producao', 'pedRegEvento_v1.01.xsd')).toContain('validates');
  });
});

describe('certificado e assinatura', () => {
  const senha = 's3nh@';
  const pfx = criarPfx(senha);
  it('lê o .pfx, acha o CNPJ e rejeita senha errada', () => {
    const c = lerPfx(pfx, senha);
    expect(c.cnpj).toBe('11222333000181');
    expect(c.titular).toContain('ACCO TESTE');
    expect(c.validade.getTime()).toBeGreaterThan(Date.now());
    expect(() => lerPfx(pfx, 'errada')).toThrow(/senha/);
  });
  it('criptografa e descriptografa (e falha se adulterado)', () => {
    const blob = cifrar(pfx);
    expect(blob.equals(pfx)).toBe(false);
    expect(decifrar(blob).equals(pfx)).toBe(true);
    blob[blob.length - 1] ^= 1;
    expect(() => decifrar(blob)).toThrow();
  });
  it('a DPS assinada valida no XSD e a assinatura confere (openssl, independente do código)', () => {
    const c = lerPfx(pfx, senha);
    const { xml } = montarDps(base('producao'));
    const assinado = assinarXml(xml, c.chavePem, c.certB64);
    expect(validar(assinado, 'producao')).toContain('validates');
    // refaz a verificação com ferramentas externas: digest do infDPS canônico + RSA-SHA256 do SignedInfo
    const inf = assinado.match(/<infDPS Id="[^"]+">[\s\S]*<\/infDPS>/)![0].replace('<infDPS Id=', '<infDPS xmlns="http://www.sped.fazenda.gov.br/nfse" Id=');
    const digest = assinado.match(/<DigestValue>([^<]+)</)![1];
    expect(execFileSync('openssl', ['dgst', '-sha256', '-binary'], { input: inf }).toString('base64')).toBe(digest);
    const signedInfo = `<SignedInfo xmlns="http://www.w3.org/2000/09/xmldsig#">${assinado.match(/<SignedInfo>([\s\S]*)<\/SignedInfo>/)![1]}</SignedInfo>`;
    const sig = Buffer.from(assinado.match(/<SignatureValue>([^<]+)</)![1], 'base64');
    const fSig = join(tmp, 'sig.bin'); const fCert = join(tmp, 'c.pem'); const fMsg = join(tmp, 'm.xml'); const fPub = join(tmp, 'pub.pem');
    writeFileSync(fSig, sig); writeFileSync(fCert, c.certPem); writeFileSync(fMsg, signedInfo);
    writeFileSync(fPub, execFileSync('openssl', ['x509', '-in', fCert, '-pubkey', '-noout']));
    expect(execFileSync('openssl', ['dgst', '-sha256', '-verify', fPub, '-signature', fSig, fMsg]).toString()).toContain('Verified OK');
  });
  it('detecta adulteração: mudar o valor invalida o digest', () => {
    const c = lerPfx(pfx, senha);
    const assinado = assinarXml(montarDps(base('producao')).xml, c.chavePem, c.certB64).replace('<vServ>1234.56</vServ>', '<vServ>9999.99</vServ>');
    const inf = assinado.match(/<infDPS Id="[^"]+">[\s\S]*<\/infDPS>/)![0].replace('<infDPS Id=', '<infDPS xmlns="http://www.sped.fazenda.gov.br/nfse" Id=');
    expect(execFileSync('openssl', ['dgst', '-sha256', '-binary'], { input: inf }).toString('base64')).not.toBe(assinado.match(/<DigestValue>([^<]+)</)![1]);
  });

  it('gera o PDF (DANFSE) a partir do XML autorizado', async () => {
    const dps = montarDps(base('restrita')).xml.replace(/^<\?xml[^>]*\?>/, '').replace(/<DPS[^>]*>/, '<DPS>');
    const xml = `<NFSe><infNFSe><xLocEmi>Patos de Minas</xLocEmi><xLocPrestacao>Patos de Minas</xLocPrestacao><nNFSe>1</nNFSe><tpAmb>2</tpAmb><dhProc>2026-11-30T09:00:00-03:00</dhProc><emit><CNPJ>52829829000103</CNPJ><xNome>ACCO SOLUCOES</xNome></emit>${dps.replace('<DPS>','<DPS>')}</infNFSe></NFSe>`;
    const pdf = await gerarDanfse(xml, { chave: '3'.repeat(50) });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    expect(pdf.length).toBeGreaterThan(2000);
  });
});

describe('criptografia do certificado: chave própria', () => {
  it('lê o que foi gravado só com JWT_SECRET depois de ligar FISCAL_CHAVE_CRIPTO, e grava com a nova', () => {
    const antes = process.env.FISCAL_CHAVE_CRIPTO;
    delete process.env.FISCAL_CHAVE_CRIPTO;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'segredo-de-teste';
    const dado = Buffer.from('pfx-de-teste');
    const antigo = cifrar(dado);
    process.env.FISCAL_CHAVE_CRIPTO = 'chave-propria-de-teste';
    expect(decifrar(antigo).equals(dado)).toBe(true);
    const novo = cifrar(dado);
    delete process.env.JWT_SECRET;
    expect(decifrar(novo).equals(dado)).toBe(true); // independe do JWT_SECRET
    process.env.JWT_SECRET = 'segredo-de-teste';
    if (antes === undefined) delete process.env.FISCAL_CHAVE_CRIPTO; else process.env.FISCAL_CHAVE_CRIPTO = antes;
  });
});

describe('regime normal (Lucro Presumido): tributos e DPS', () => {
  const ent = (extra: Partial<EntradaTributos> = {}): EntradaTributos => ({
    valorCentavos: 100000, descontoCentavos: 0, issAliquota: 2.5, issRetido: false, regimeNormal: true,
    pisAliquota: 0.65, cofinsAliquota: 3, irrfAliquota: 1.5, csllAliquota: 1, inssAliquota: 11,
    retPisCofins: false, retIrrf: false, retCsll: false, retInss: false, ...extra,
  });

  it('calcula ISS, PIS e COFINS sobre o valor menos o desconto, sem reter por padrão', () => {
    const t = calcularTributos(ent({ descontoCentavos: 10000 }));
    expect(t.baseCentavos).toBe(90000);
    expect(t.iss.valor).toBe(2250);
    expect(t.pis!.valor).toBe(585);
    expect(t.cofins!.valor).toBe(2700);
    expect(t.totalRetidoCentavos).toBe(0);
    expect(t.liquidoCentavos).toBe(90000);
  });

  it('desconta do líquido só o que o tomador retém', () => {
    const t = calcularTributos(ent({ issRetido: true, retPisCofins: true, retCsll: true, retIrrf: true }));
    // ISS 25,00 + PIS 6,50 + COFINS 30,00 + CSLL 10,00 + IRRF 15,00 = 86,50
    expect(t.totalRetidoCentavos).toBe(8650);
    expect(t.liquidoCentavos).toBe(100000 - 8650);
  });

  it('dispensa retenção federal pequena (até R$ 10,00) e IRRF abaixo de R$ 10,00', () => {
    const t = calcularTributos(ent({ valorCentavos: 20000, retPisCofins: true, retCsll: true, retIrrf: true }));
    // PIS 1,30 + COFINS 6,00 + CSLL 2,00 = 9,30 → dispensado; IRRF 3,00 → dispensado
    expect(t.totalRetidoCentavos).toBe(0);
    expect(t.avisos.length).toBe(2);
  });

  it('DPS de regime normal valida no XSD (ISS retido, alíquota, PIS/COFINS e retenções)', () => {
    const t = calcularTributos(ent({ valorCentavos: 123456, issRetido: true, retPisCofins: true, retCsll: true, retIrrf: true, retInss: true }));
    const normal: Prestador = { cnpj: '11222333000181', codigoIbge: '5103403', opcaoSimples: '1', regimeEspecial: '0' };
    for (const amb of ['producao', 'restrita'] as const) {
      const x = montarDps({ ...base(amb), prestador: normal, tributos: t }).xml;
      expect(x).toContain('<opSimpNac>1</opSimpNac><regEspTrib>0</regEspTrib>');
      expect(x).toContain('<tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>2</tpRetISSQN><pAliq>2.50</pAliq></tribMun>');
      expect(x).toContain('<tribFed><piscofins><CST>01</CST><vBCPisCofins>1234.56</vBCPisCofins><pAliqPis>0.65</pAliqPis><pAliqCofins>3.00</pAliqCofins>');
      expect(x).toContain('<tpRetPisCofins>3</tpRetPisCofins></piscofins><vRetCP>');
      expect(x).toContain('<totTrib><indTotTrib>0</indTotTrib></totTrib>');
      expect(validar(x, amb)).toContain('validates');
    }
  });

  it('Simples com ISS retido valida e não leva alíquota nem PIS/COFINS', () => {
    const t = calcularTributos(ent({ regimeNormal: false, issAliquota: null, issRetido: true }));
    for (const amb of ['producao', 'restrita'] as const) {
      const x = montarDps({ ...base(amb), tributos: t }).xml;
      expect(x).toContain('<tpRetISSQN>2</tpRetISSQN></tribMun>');
      expect(x).not.toContain('pAliq>');
      expect(x).not.toContain('piscofins');
      expect(validar(x, amb)).toContain('validates');
    }
  });
});

describe('DANFSe: marca d\'água só em homologação', () => {
  it('ambGer=2 (Sefin Nacional) em produção não é homologação', () => {
    expect(ehHomologacao('<NFSe><infNFSe><ambGer>2</ambGer><tpAmb>1</tpAmb><DPS><infDPS><tpAmb>1</tpAmb></infDPS></DPS></infNFSe></NFSe>')).toBe(false);
    expect(ehHomologacao('<NFSe><infNFSe><ambGer>2</ambGer><DPS><infDPS><tpAmb>1</tpAmb></infDPS></DPS></infNFSe></NFSe>')).toBe(false);
  });
  it('tpAmb=2 é homologação', () => {
    expect(ehHomologacao('<NFSe><infNFSe><ambGer>2</ambGer><tpAmb>2</tpAmb><DPS><infDPS><tpAmb>2</tpAmb></infDPS></DPS></infNFSe></NFSe>')).toBe(true);
  });
});
