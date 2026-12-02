import { eanValido, palavras, ProdutoMatch, similaridade, sugerirProduto, VinculoMatch } from './produto-match';

const P = (id: string, nome: string, extra: Partial<ProdutoMatch> = {}): ProdutoMatch => ({ id, nome, codigoBarras: null, codigoInterno: null, ncm: null, ...extra });
const item = (nome: string, extra: Partial<{ codigo: string; ean: string | null; ncm: string | null }> = {}) => ({ codigo: 'X1', ean: null, ncm: null, nome, ...extra });

describe('similaridade de nomes', () => {
  it('descrição longa do fornecedor contém o nome curto do estoque', () => {
    expect(similaridade('COMPRESSOR ROTATIVO 9000 BTUS GMCC PA108X1CS-4KU1 220V', 'Compressor 9000 BTU')).toBeGreaterThanOrEqual(0.75);
  });
  it('capacidade diferente derruba a nota', () => {
    expect(similaridade('COMPRESSOR ROTATIVO 9000 BTUS GMCC 220V', 'Compressor 12000 BTU')).toBeLessThan(0.45);
  });
  it('plural, acento e stopwords não atrapalham', () => {
    expect([...palavras('Tubo de Cobre p/ Ar-Condicionado')].sort()).toEqual(['ar', 'condicionado', 'cobre', 'tubo'].sort());
    expect(similaridade('CAPACITOR 35UF 440V', 'Capacitor 35 uF')).toBeGreaterThan(0.3);
  });
  it('nome de uma palavra só não decide sozinho', () => { expect(similaridade('CABO FLEXIVEL 2,5MM AZUL', 'Cabo')).toBeLessThanOrEqual(0.6); });
});

describe('sugerirProduto', () => {
  const produtos = [P('a', 'Compressor 9000 BTU', { codigoInterno: 'CP-9K' }), P('b', 'Compressor 12000 BTU'), P('c', 'Gás R410A 11,3kg', { codigoBarras: '7891234567895' }), P('d', 'Cabo')];
  const vinculos: VinculoMatch[] = [{ cnpj: '111', codigo: 'F-77', descricao: 'FILTRO SECADOR 1/4', produtoId: 'd', fator: 12 }];

  it('vínculo do mesmo fornecedor e código vale primeiro, com o fator', () => {
    expect(sugerirProduto(item('QUALQUER', { codigo: 'F-77' }), '111', { vinculos, produtos }).sugestao).toMatchObject({ produtoId: 'd', fator: 12, origem: 'vinculo' });
  });
  it('mesma descrição de outro fornecedor reaproveita o produto (fator 1)', () => {
    expect(sugerirProduto(item('Filtro Secador 1/4', { codigo: 'ZZ' }), '999', { vinculos, produtos }).sugestao).toMatchObject({ produtoId: 'd', fator: 1, origem: 'descricao' });
  });
  it('código de barras, código interno e nome igual', () => {
    expect(sugerirProduto(item('GAS REFRIGERANTE', { ean: '7891234567895' }), null, { vinculos, produtos }).sugestao?.origem).toBe('ean');
    expect(sugerirProduto(item('OUTRO NOME', { codigo: 'cp 9k' }), null, { vinculos, produtos }).sugestao).toMatchObject({ produtoId: 'a', origem: 'codigo' });
    expect(sugerirProduto(item('compressor 12000 btu'), null, { vinculos, produtos }).sugestao).toMatchObject({ produtoId: 'b', origem: 'nome' });
  });
  it('EAN "SEM GTIN" ou zerado não casa', () => {
    expect(eanValido('SEM GTIN')).toBe(false);
    expect(eanValido('0000000000000')).toBe(false);
    expect(eanValido('7891234567895')).toBe(true);
  });
  it('semelhança clara vira sugestão automática; ambígua vira só alternativas', () => {
    const r = sugerirProduto(item('COMPRESSOR ROTATIVO 9000 BTUS GMCC 220V'), '111', { vinculos: [], produtos });
    expect(r.sugestao).toMatchObject({ produtoId: 'a', origem: 'parecido' });
    const amb = sugerirProduto(item('COMPRESSOR ROTATIVO BTU'), null, { vinculos: [], produtos: [P('a', 'Compressor 9000 BTU'), P('b', 'Compressor 9000 BTU rotativo')] });
    expect(amb.sugestao).toBeNull();
  });
  it('sem nada parecido não sugere', () => {
    expect(sugerirProduto(item('PARAFUSO SEXTAVADO 10MM'), null, { vinculos: [], produtos })).toEqual({ sugestao: null, alternativas: [] });
  });
});
