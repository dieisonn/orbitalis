import { CLASS_TRIB_NFSE, INDOP, NBS_INDOP } from './ibscbs-dados';

/** IBS/CBS entra na NFS-e dos optantes do Simples a partir desta data (Ato Conjunto RFB/CGIBS nº 7/2026). */
export const INICIO_IBS_CBS = '2027-01-01';

export interface IbsCbsEscolha { cIndOp: string; cClassTrib: string; descricao: string; local: string }

const vigente = (ini: string, fim: string | null, dia: string) => ini <= dia && (fim === null || fim >= dia);
const classValida = (c: string, dia: string) => (CLASS_TRIB_NFSE[c] ?? []).some(([i, f]) => vigente(i, f, dia));

/** Combinações NBS × serviço × cIndOp × cClassTrib vigentes na data (tabela da calculadora oficial). */
export function combinacoes(nbs: string, codTribNac: string, dia: string) {
  const out: { cIndOp: string; cClassTrib: string }[] = [];
  for (const [prefixo, cIndOp, cClassTrib, ini, fim] of NBS_INDOP[nbs.replace(/\D/g, '')] ?? []) {
    if (!vigente(ini, fim, dia) || !classValida(cClassTrib, dia) || !codTribNac.startsWith(prefixo)) continue;
    out.push({ cIndOp, cClassTrib });
  }
  return out;
}

/**
 * Escolhe o indicador de operação e a classificação padrão do serviço. Havendo mais de um indicador,
 * prefere o "Local da Prestação" e a classificação 000001 (tributação integral): é um padrão, o contador pode ajustar depois.
 */
export function escolherIbsCbs(nbs: string, codTribNac: string, dia: string): IbsCbsEscolha | null {
  const lista = combinacoes(nbs, codTribNac, dia);
  if (!lista.length) return null;
  const nota = (c: { cIndOp: string; cClassTrib: string }) => (INDOP[c.cIndOp]?.l === 'Local da Prestação' ? 0 : 1) * 10 + (c.cClassTrib === '000001' ? 0 : 5);
  const c = [...lista].sort((a, b) => nota(a) - nota(b) || a.cIndOp.localeCompare(b.cIndOp))[0];
  return { ...c, descricao: INDOP[c.cIndOp]?.d ?? '', local: INDOP[c.cIndOp]?.l ?? '' };
}
