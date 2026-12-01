import { custoTotalItem, lerNfe, ratearDespesas } from './nfe-xml';

const CHAVE = '31261012345678000190550010000012341000012345';
const xml = (extra = '') => `<?xml version="1.0"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${CHAVE}" versao="4.00">
<ide><mod>55</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-10-10T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000190</CNPJ><xNome>Frio &amp; Cia Ltda</xNome><xFant>Frio Cia</xFant><IE>123</IE><enderEmit><xLgr>Rua A</xLgr><nro>10</nro><xBairro>Centro</xBairro><xMun>Patos de Minas</xMun><UF>MG</UF><CEP>38700000</CEP></enderEmit></emit>
<dest><CNPJ>11222333000144</CNPJ></dest>
<det nItem="1"><prod><cProd>A1</cProd><cEAN>7891234567895</cEAN><xProd>Tubo cobre 1/4</xProd><NCM>74111000</NCM><CFOP>5102</CFOP><uCom>RL</uCom><qCom>2.0000</qCom><vUnCom>100.0000</vUnCom><vProd>200.00</vProd></prod></det>
<det nItem="2"><prod><cProd>B2</cProd><cEAN>SEM GTIN</cEAN><xProd>Gás R410</xProd><uCom>UN</uCom><qCom>1</qCom><vUnCom>300</vUnCom><vProd>300.00</vProd><vDesc>10.00</vDesc></prod></det>
<total><ICMSTot><vProd>500.00</vProd><vFrete>${extra || '0.00'}</vFrete><vDesc>10.00</vDesc><vNF>${(490 + Number(extra || 0)).toFixed(2)}</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2026-11-10</dVenc><vDup>245.00</vDup></dup><dup><nDup>002</nDup><dVenc>2026-12-10</dVenc><vDup>245.00</vDup></dup></cobr>
</infNFe></NFe></nfeProc>`;

describe('lerNfe', () => {
  it('lê cabeçalho, emitente, itens e duplicatas', () => {
    const n = lerNfe(xml());
    expect(n.chave).toBe(CHAVE);
    expect(n.numero).toBe('1234');
    expect(n.emitente.cnpj).toBe('12345678000190');
    expect(n.emitente.nome).toBe('Frio & Cia Ltda');
    expect(n.destinatarioDoc).toBe('11222333000144');
    expect(n.itens).toHaveLength(2);
    expect(n.itens[0]).toMatchObject({ codigo: 'A1', ean: '7891234567895', unidade: 'rl', quantidade: 2, valorProduto: 200 });
    expect(n.itens[1].ean).toBeNull();
    expect(custoTotalItem(n.itens[1])).toBe(290);
    expect(n.duplicatas.map((d) => d.valor)).toEqual([245, 245]);
    expect(n.valorTotal).toBe(490);
  });
  it('rateia o frete do cabeçalho pelos itens', () => {
    const n = lerNfe(xml('30.00'));
    const it = ratearDespesas(n);
    expect(it.reduce((s, i) => s + custoTotalItem(i), 0)).toBeCloseTo(520, 2);
  });
  it('aceita item único (não-array) e resumo resNFe', () => {
    const r = lerNfe(`<resNFe><chNFe>${CHAVE}</chNFe><CNPJ>12345678000190</CNPJ><xNome>X</xNome><vNF>10.5</vNF><dhEmi>2026-10-10T10:00:00-03:00</dhEmi></resNFe>`);
    expect(r.resumo).toBe(true);
    expect(r.valorTotal).toBe(10.5);
  });
  it('recusa XML que não é NF-e', () => {
    expect(() => lerNfe('<a><b/></a>')).toThrow();
    expect(() => lerNfe('isso não é xml <<')).toThrow();
  });
});
