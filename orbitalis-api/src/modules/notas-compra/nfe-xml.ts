import { XMLParser } from 'fast-xml-parser';
import { BadRequestException } from '@nestjs/common';

export interface ItemNfe {
  indice: number;
  codigo: string;
  ean: string | null;
  nome: string;
  ncm: string | null;
  cfop: string | null;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorProduto: number;
  desconto: number;
  frete: number;
  seguro: number;
  outras: number;
}
export interface DuplicataNfe { numero: string | null; vencimento: string | null; valor: number }
export interface NfeLida {
  chave: string;
  numero: string | null;
  serie: string | null;
  dataEmissao: Date | null;
  valorTotal: number;
  emitente: {
    cnpj: string | null; cpf: string | null; nome: string; fantasia: string | null; ie: string | null;
    logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; uf: string | null; cep: string | null; fone: string | null;
  };
  destinatarioDoc: string | null;
  itens: ItemNfe[];
  duplicatas: DuplicataNfe[];
  totais: { produtos: number; desconto: number; frete: number; seguro: number; outras: number; nota: number };
  infCpl: string | null;
  /** true se vier só o resumo (resNFe) sem itens */
  resumo: boolean;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, trimValues: true, processEntities: true });

const arr = <T>(v: T | T[] | undefined | null): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const txt = (v: any): string | null => { if (v === undefined || v === null) return null; const s = String(typeof v === 'object' ? (v['#text'] ?? '') : v).trim(); return s === '' ? null : s; };
const dec = (v: any): number => { const n = Number(txt(v) ?? 0); return Number.isFinite(n) ? n : 0; };
const so = (s: string | null) => (s ? s.replace(/\D/g, '') : null);

/** Lê o XML de uma NF-e (procNFe, NFe) ou o resumo da SEFAZ (resNFe). Lança 400 se não for NF-e de produtos. */
export function lerNfe(xml: string): NfeLida {
  if (!xml || typeof xml !== 'string') throw new BadRequestException('XML vazio');
  let raiz: any;
  try { raiz = parser.parse(xml); } catch { throw new BadRequestException('Arquivo XML inválido'); }

  if (raiz?.resNFe) {
    const r = raiz.resNFe;
    const chave = so(txt(r.chNFe)) ?? '';
    if (chave.length !== 44) throw new BadRequestException('Resumo sem chave de acesso');
    return {
      chave, numero: String(Number(chave.slice(25, 34))), serie: String(Number(chave.slice(22, 25))),
      dataEmissao: r.dhEmi ? new Date(String(r.dhEmi)) : null, valorTotal: dec(r.vNF),
      emitente: { cnpj: so(txt(r.CNPJ)), cpf: so(txt(r.CPF)), nome: txt(r.xNome) ?? '', fantasia: null, ie: txt(r.IE), logradouro: null, numero: null, bairro: null, cidade: null, uf: null, cep: null, fone: null },
      destinatarioDoc: null, itens: [], duplicatas: [], totais: { produtos: 0, desconto: 0, frete: 0, seguro: 0, outras: 0, nota: dec(r.vNF) }, infCpl: null, resumo: true,
    };
  }

  const nfe = raiz?.nfeProc?.NFe ?? raiz?.NFe;
  const inf = nfe?.infNFe;
  if (!inf) {
    if (raiz?.CompNfse || raiz?.NFSe || raiz?.nfse) throw new BadRequestException('Este XML é de NFS-e (serviço). Por enquanto só NF-e de produtos entra em compras.');
    throw new BadRequestException('Este arquivo não é o XML de uma NF-e');
  }
  const chave = (so(String(inf['@_Id'] ?? '')) ?? '').slice(-44);
  if (chave.length !== 44) throw new BadRequestException('NF-e sem chave de acesso válida');
  if (txt(inf.ide?.mod) && txt(inf.ide.mod) !== '55') throw new BadRequestException('Só NF-e (modelo 55) pode virar compra');

  const emit = inf.emit ?? {};
  const end = emit.enderEmit ?? {};
  const itens: ItemNfe[] = arr<any>(inf.det).map((d, i) => {
    const p = d.prod ?? {};
    const ean = txt(p.cEAN);
    const eanOk = ean && /^\d{8,14}$/.test(ean) ? ean : null;
    const qtd = dec(p.qCom);
    return {
      indice: Number(d['@_nItem']) || i + 1,
      codigo: txt(p.cProd) ?? '',
      ean: eanOk,
      nome: txt(p.xProd) ?? '(sem descrição)',
      ncm: txt(p.NCM), cfop: txt(p.CFOP),
      unidade: (txt(p.uCom) ?? 'UN').toLowerCase(),
      quantidade: qtd, valorUnitario: dec(p.vUnCom), valorProduto: dec(p.vProd),
      desconto: dec(p.vDesc), frete: dec(p.vFrete), seguro: dec(p.vSeg), outras: dec(p.vOutro),
    };
  });
  if (!itens.length) throw new BadRequestException('NF-e sem itens');

  const t = inf.total?.ICMSTot ?? {};
  const duplicatas: DuplicataNfe[] = arr<any>(inf.cobr?.dup).map((d) => ({ numero: txt(d.nDup), vencimento: txt(d.dVenc), valor: dec(d.vDup) }));
  const dh = txt(inf.ide?.dhEmi) ?? txt(inf.ide?.dEmi);
  return {
    chave,
    numero: txt(inf.ide?.nNF), serie: txt(inf.ide?.serie),
    dataEmissao: dh ? new Date(dh) : null,
    valorTotal: dec(t.vNF),
    emitente: {
      cnpj: so(txt(emit.CNPJ)), cpf: so(txt(emit.CPF)), nome: txt(emit.xNome) ?? '', fantasia: txt(emit.xFant), ie: txt(emit.IE),
      logradouro: txt(end.xLgr), numero: txt(end.nro), bairro: txt(end.xBairro), cidade: txt(end.xMun), uf: txt(end.UF), cep: so(txt(end.CEP)), fone: so(txt(end.fone)),
    },
    destinatarioDoc: so(txt(inf.dest?.CNPJ)) ?? so(txt(inf.dest?.CPF)),
    itens, duplicatas,
    totais: { produtos: dec(t.vProd), desconto: dec(t.vDesc), frete: dec(t.vFrete), seguro: dec(t.vSeg), outras: dec(t.vOutro), nota: dec(t.vNF) },
    infCpl: txt(inf.infAdic?.infCpl),
    resumo: false,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Custo total do item na nota: produto − desconto + frete + seguro + outras despesas (já rateadas pela nota). */
export const custoTotalItem = (i: ItemNfe) => r2(i.valorProduto - i.desconto + i.frete + i.seguro + i.outras);

/** Rateia o frete/seguro/outras despesas do cabeçalho que não vieram por item, proporcionalmente ao valor dos produtos. */
export function ratearDespesas(n: NfeLida): ItemNfe[] {
  const soItens = n.itens.reduce((s, i) => s + i.frete + i.seguro + i.outras, 0);
  const extra = r2(n.totais.frete + n.totais.seguro + n.totais.outras - soItens);
  const base = n.itens.reduce((s, i) => s + i.valorProduto, 0);
  if (extra <= 0.004 || base <= 0) return n.itens;
  let resto = extra;
  return n.itens.map((i, k) => {
    const parte = k === n.itens.length - 1 ? resto : r2((extra * i.valorProduto) / base);
    resto = r2(resto - parte);
    return { ...i, outras: r2(i.outras + parte) };
  });
}
