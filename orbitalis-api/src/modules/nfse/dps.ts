/**
 * Monta a DPS (e o evento de cancelamento) da NFS-e Padrão Nacional em XML canônico:
 * sem espaços entre as tags, sem tags autofechadas, texto escapado e namespace só na raiz.
 * A assinatura (assinatura.ts) depende dessa forma.
 */
import { codigoRetPisCofins, type Tributos } from './tributos';

export type Ambiente = 'producao' | 'restrita';

export interface Prestador {
  cnpj: string;
  /** IBGE do município do CNPJ (cLocEmi). */
  codigoIbge: string;
  /** Só com cadastro no CNC do município; senão a DPS é recusada. */
  inscricaoMunicipal?: string | null;
  /** '1' não optante, '2' MEI, '3' ME/EPP. */
  opcaoSimples: '1' | '2' | '3';
  /** ME/EPP: '1' = tributos federais e municipal pelo Simples. */
  apuracaoSimples?: '1' | '2' | '3';
  /** ME/EPP: alíquota aproximada do Simples (ex.: "6.00"). */
  aliquotaSimples?: string;
  /** Regime especial de tributação do ISS (TSRegEspTrib): '0' nenhum. */
  regimeEspecial?: string;
}

export interface Tomador {
  /** CPF (11) ou CNPJ (14), só dígitos. */
  documento: string;
  nome: string;
  telefone?: string | null;
  email?: string | null;
  inscricaoMunicipal?: string | null;
  /** Endereço nacional; só vai na DPS se estiver completo. */
  endereco?: { codMunicipio: string; cep: string; logradouro: string; numero: string; complemento?: string | null; bairro: string } | null;
}

/**
 * Pacote de leiaute da NT 009 com `indDest` logo após o tomador (obrigatório).
 * Produção restrita: desde 25/11/2026; produção: a partir de 01/12/2026.
 */
export const usaIndDest = (ambiente: Ambiente, emitidaEm: Date) => dataBrasilia(emitidaEm) >= (ambiente === 'restrita' ? '2026-11-25' : '2026-12-01');

export interface DpsEntrada {
  /** Tributos e retenções já calculados (tributos.ts). Sem isto a DPS segue o padrão do Simples (ISS não retido). */
  tributos?: Tributos | null;
  /** Grupo IBS/CBS (obrigatório a partir de 01/01/2027 para o Simples). CST = 3 primeiros dígitos da classificação. */
  ibscbs?: { cIndOp: string; cClassTrib: string } | null;
  /** Desconto incondicionado em centavos. */
  descontoCentavos?: number;
  /** IBGE do local da prestação (padrão: município do prestador). */
  localPrestacaoIbge?: string | null;
  /** Força (ou proíbe) o `indDest`; se omitido, vale a data de corte do ambiente. */
  indDest?: boolean;
  ambiente: Ambiente;
  prestador: Prestador;
  serie: number;
  numero: number;
  emitidaEm: Date;
  /** Data da prestação, AAAA-MM-DD (nunca depois de emitidaEm). */
  competencia: string;
  tomador: Tomador;
  /** cTribNac, 6 dígitos. */
  codTribNac: string;
  /** NBS, 9 dígitos. */
  nbs?: string | null;
  descricao: string;
  /** Valor em centavos. */
  valorCentavos: number;
  /** Texto fixo que sai em toda nota (xInfComp). */
  infoComplementar?: string | null;
}

export const NFSE_NS = 'http://www.sped.fazenda.gov.br/nfse';
const VERSAO_LEIAUTE = '1.01';
const VERSAO_APP = 'orbitalis-1';

export const hosts = {
  producao: { sefin: 'sefin.nfse.gov.br', adn: 'adn.nfse.gov.br', prefixoSefin: '/SefinNacional' },
  restrita: { sefin: 'sefin.producaorestrita.nfse.gov.br', adn: 'adn.producaorestrita.nfse.gov.br', prefixoSefin: '/SefinNacional' },
} as const;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const el = (nome: string, conteudo: string | readonly string[]) =>
  `<${nome}>${typeof conteudo === 'string' ? esc(conteudo) : conteudo.join('')}</${nome}>`;
const opt = (nome: string, v?: string | null) => (v ? el(nome, v) : '');
export const digitos = (t: string) => t.replace(/\D/g, '');
const corta = (v: string, max: number) => v.trim().slice(0, max);
const decimal = (centavos: number) => (centavos / 100).toFixed(2);

/** Horário de Brasília (UTC-3, sem horário de verão) no formato do leiaute. */
export const dataHoraBrasilia = (d: Date) => `${new Date(d.getTime() - 3 * 3_600_000).toISOString().slice(0, 19)}-03:00`;
export const dataBrasilia = (d: Date) => dataHoraBrasilia(d).slice(0, 10);

/** "DPS" + município (7) + tipo de inscrição (1 = CNPJ ... 2) + CNPJ (14) + série (5) + número (15). */
export const dpsId = (p: Prestador, serie: number, numero: number) =>
  `DPS${p.codigoIbge}2${digitos(p.cnpj)}${String(serie).padStart(5, '0')}${String(numero).padStart(15, '0')}`;

export function montarDps(e: DpsEntrada): { id: string; xml: string } {
  const p = e.prestador;
  const id = dpsId(p, e.serie, e.numero);
  const meEpp = p.opcaoSimples === '3';
  const doc = digitos(e.tomador.documento);
  const descricao = e.descricao.trim().slice(0, 2000);
  const restrita = e.ambiente === 'restrita';
  const corpo = [
    el('tpAmb', restrita ? '2' : '1'),
    el('dhEmi', dataHoraBrasilia(e.emitidaEm)),
    el('verAplic', VERSAO_APP),
    el('serie', String(e.serie).padStart(5, '0')),
    el('nDPS', String(e.numero)),
    el('dCompet', e.competencia),
    el('tpEmit', '1'),
    // A produção restrita já roda o leiaute da NT 009, que exige finNFSe aqui.
    restrita ? el('finNFSe', '0') : '',
    el('cLocEmi', p.codigoIbge),
    el('prest', [
      el('CNPJ', digitos(p.cnpj)),
      opt('IM', p.inscricaoMunicipal),
      el('regTrib', [
        el('opSimpNac', p.opcaoSimples),
        meEpp ? el('regApTribSN', p.apuracaoSimples ?? '1') : '',
        el('regEspTrib', p.regimeEspecial || '0'),
      ]),
    ]),
    el('toma', [
      el(doc.length === 14 ? 'CNPJ' : 'CPF', doc),
      opt('IM', e.tomador.inscricaoMunicipal ? corta(e.tomador.inscricaoMunicipal, 15) : null),
      el('xNome', corta(e.tomador.nome, 300)),
      e.tomador.endereco
        ? el('end', [
            el('endNac', [el('cMun', e.tomador.endereco.codMunicipio), el('CEP', digitos(e.tomador.endereco.cep))]),
            el('xLgr', corta(e.tomador.endereco.logradouro, 255)),
            el('nro', corta(e.tomador.endereco.numero, 60)),
            opt('xCpl', e.tomador.endereco.complemento ? corta(e.tomador.endereco.complemento, 156) : null),
            el('xBairro', corta(e.tomador.endereco.bairro, 60)),
          ])
        : '',
      opt('fone', e.tomador.telefone ? digitos(e.tomador.telefone) : null),
      opt('email', e.tomador.email ? corta(e.tomador.email, 80) : null),
    ]),
    e.indDest ?? usaIndDest(e.ambiente, e.emitidaEm) ? el('indDest', '0') : '',
    el('serv', [
      el('locPrest', [el('cLocPrestacao', e.localPrestacaoIbge || p.codigoIbge)]),
      // 1.01 (produção): cNBS depois da descrição; produção restrita (NT 009): antes.
      el(
        'cServ',
        restrita
          ? [el('cTribNac', e.codTribNac), opt('cNBS', e.nbs), el('xDescServ', descricao)]
          : [el('cTribNac', e.codTribNac), el('xDescServ', descricao), opt('cNBS', e.nbs)],
      ),
      e.infoComplementar?.trim() ? el('infoCompl', [el('xInfComp', corta(e.infoComplementar, 2000))]) : '',
    ]),
    el('valores', [
      el('vServPrest', [el('vServ', decimal(e.valorCentavos))]),
      e.descontoCentavos ? el('vDescCondIncond', [el('vDescIncond', decimal(e.descontoCentavos))]) : '',
      el('trib', [
        el('tribMun', [
          el('tribISSQN', '1'),
          el('tpRetISSQN', e.tributos?.iss.retido ? '2' : '1'),
          // vazio = o município aderente ao padrão nacional informa a alíquota parametrizada
          !meEpp && p.opcaoSimples === '1' && e.tributos?.iss.aliquota != null ? el('pAliq', e.tributos.iss.aliquota.toFixed(2)) : '',
        ]),
        tribFederal(e.tributos, !meEpp && p.opcaoSimples === '1'),
        // ME/EPP informa a alíquota aproximada do Simples; MEI e não optante usam indTotTrib.
        meEpp ? el('totTrib', [el('pTotTribSN', e.prestador.aliquotaSimples ?? '0')]) : el('totTrib', [el('indTotTrib', '0')]),
      ]),
    ]),
    e.ibscbs
      ? el('IBSCBS', [
          el('cIndOp', e.ibscbs.cIndOp),
          // pacote antigo do leiaute: indDest dentro do grupo (o novo o leva para depois do tomador)
          (e.indDest ?? usaIndDest(e.ambiente, e.emitidaEm)) ? '' : el('indDest', '0'),
          el('valores', [el('trib', [el('CST', e.ibscbs.cClassTrib.slice(0, 3)), el('cClassTrib', e.ibscbs.cClassTrib)])]),
        ])
      : '',
  ].join('');
  return { id, xml: `<?xml version="1.0" encoding="UTF-8"?><DPS xmlns="${NFSE_NS}" versao="${VERSAO_LEIAUTE}"><infDPS Id="${id}">${corpo}</infDPS></DPS>` };
}

export interface CancelamentoEntrada {
  ambiente: Ambiente;
  prestador: Prestador;
  chaveAcesso: string;
  em: Date;
  /** 1 = erro na emissão, 2 = serviço não prestado, 9 = outros. */
  codigoMotivo: '1' | '2' | '9';
  /** 15 a 255 caracteres. */
  motivo: string;
}

const EVENTO_CANCELAMENTO = '101101';

export function montarCancelamento(c: CancelamentoEntrada): string {
  const id = `PRE${c.chaveAcesso}${EVENTO_CANCELAMENTO}`;
  const corpo = [
    el('tpAmb', c.ambiente === 'producao' ? '1' : '2'),
    el('verAplic', VERSAO_APP),
    el('dhEvento', dataHoraBrasilia(c.em)),
    el('CNPJAutor', digitos(c.prestador.cnpj)),
    el('chNFSe', c.chaveAcesso),
    el(`e${EVENTO_CANCELAMENTO}`, [
      el('xDesc', 'Cancelamento de NFS-e'),
      el('cMotivo', c.codigoMotivo),
      el('xMotivo', c.motivo.trim().padEnd(15, '.').slice(0, 255)),
    ]),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8"?><pedRegEvento xmlns="${NFSE_NS}" versao="${VERSAO_LEIAUTE}"><infPedReg Id="${id}">${corpo}</infPedReg></pedRegEvento>`;
}

export const desescapar = (t: string) =>
  t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Primeiro `<tag>valor</tag>` do XML. */
export const valorXml = (xml: string, tag: string): string | undefined => xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1];


/** Grupo `tribFed`: PIS/COFINS próprios e retenções (CP, IRRF, CSLL). Só no regime normal; fora dele, só retenções, se houver. */
function tribFederal(t: Tributos | null | undefined, regimeNormal: boolean): string {
  if (!t) return '';
  const pc =
    regimeNormal && t.pis && t.cofins && (t.pis.valor > 0 || t.cofins.valor > 0)
      ? el('piscofins', [
          el('CST', '01'),
          el('vBCPisCofins', decimal(t.baseCentavos)),
          el('pAliqPis', t.pis.aliquota.toFixed(2)),
          el('pAliqCofins', t.cofins.aliquota.toFixed(2)),
          el('vPis', decimal(t.pis.valor)),
          el('vCofins', decimal(t.cofins.valor)),
          el('tpRetPisCofins', codigoRetPisCofins(t)),
        ])
      : '';
  const ret = [
    t.inss.retido ? el('vRetCP', decimal(t.inss.valor)) : '',
    t.irrf.retido ? el('vRetIRRF', decimal(t.irrf.valor)) : '',
    t.csll.retido ? el('vRetCSLL', decimal(t.csll.valor)) : '',
  ].join('');
  return pc || ret ? el('tribFed', [pc, ret]) : '';
}
