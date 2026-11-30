/**
 * Tributos e retenções de uma NFS-e (regime normal: Lucro Presumido/Real; também ISS retido no Simples).
 * Tudo em centavos inteiros, com arredondamento comercial (meio para cima).
 *
 * Regras aplicadas (confirmar com o contador de cada cliente):
 * - base de cálculo = valor do serviço − desconto incondicionado;
 * - ISS: calculado quando a alíquota é conhecida; só reduz o líquido se retido pelo tomador;
 * - PIS/COFINS/CSLL retidos: dispensados quando a soma retida for ≤ R$ 10,00 (Lei 10.833/2003, art. 31, § 3º);
 * - IRRF retido: dispensado quando o valor for < R$ 10,00 (art. 67 da Lei 9.430/1996);
 * - PIS e COFINS próprios (apuração do prestador) são informados na nota, mas só abatem o líquido se retidos.
 */
export interface EntradaTributos {
  valorCentavos: number;
  descontoCentavos: number;
  /** % do ISS (ex.: 2.5); null = o município parametriza */
  issAliquota: number | null;
  issRetido: boolean;
  regimeNormal: boolean;
  pisAliquota: number;
  cofinsAliquota: number;
  irrfAliquota: number;
  csllAliquota: number;
  inssAliquota: number;
  retPisCofins: boolean;
  retIrrf: boolean;
  retCsll: boolean;
  retInss: boolean;
}

export interface Tributos {
  baseCentavos: number;
  iss: { aliquota: number | null; valor: number | null; retido: boolean };
  /** só no regime normal */
  pis: { aliquota: number; valor: number; retido: boolean } | null;
  cofins: { aliquota: number; valor: number; retido: boolean } | null;
  irrf: { aliquota: number; valor: number; retido: boolean };
  csll: { aliquota: number; valor: number; retido: boolean };
  inss: { aliquota: number; valor: number; retido: boolean };
  /** soma do que o tomador retém (reduz o que o prestador recebe) */
  totalRetidoCentavos: number;
  liquidoCentavos: number;
  avisos: string[];
}

const DEZ_REAIS = 1000;
const pct = (base: number, aliquota: number) => Math.round((base * Math.round(aliquota * 100)) / 10000);

export function calcularTributos(e: EntradaTributos): Tributos {
  const base = Math.max(0, e.valorCentavos - e.descontoCentavos);
  const avisos: string[] = [];

  const issValor = e.issAliquota === null ? null : pct(base, e.issAliquota);
  if (e.issRetido && e.issAliquota === null) avisos.push('ISS retido sem alíquota informada: o líquido não desconta o ISS. Informe a alíquota para o cálculo.');

  let pisV = e.regimeNormal ? pct(base, e.pisAliquota) : 0;
  let cofV = e.regimeNormal ? pct(base, e.cofinsAliquota) : 0;
  let csllV = pct(base, e.csllAliquota);
  let irrfV = pct(base, e.irrfAliquota);
  const inssV = pct(base, e.inssAliquota);

  let pisCofinsRet = e.retPisCofins && e.regimeNormal;
  let csllRet = e.retCsll;
  let irrfRet = e.retIrrf;

  const somaFederaisRetidos = (pisCofinsRet ? pisV + cofV : 0) + (csllRet ? csllV : 0);
  if ((pisCofinsRet || csllRet) && somaFederaisRetidos <= DEZ_REAIS) {
    pisCofinsRet = false; csllRet = false;
    avisos.push('PIS/COFINS/CSLL: retenção dispensada (soma retida de até R$ 10,00).');
  }
  if (irrfRet && irrfV < DEZ_REAIS) {
    irrfRet = false;
    avisos.push('IRRF: retenção dispensada (valor menor que R$ 10,00).');
  }

  const retidos =
    (e.issRetido && issValor !== null ? issValor : 0) +
    (pisCofinsRet ? pisV + cofV : 0) +
    (csllRet ? csllV : 0) +
    (irrfRet ? irrfV : 0) +
    (e.retInss ? inssV : 0);

  return {
    baseCentavos: base,
    iss: { aliquota: e.issAliquota, valor: issValor, retido: e.issRetido },
    pis: e.regimeNormal ? { aliquota: e.pisAliquota, valor: pisV, retido: pisCofinsRet } : null,
    cofins: e.regimeNormal ? { aliquota: e.cofinsAliquota, valor: cofV, retido: pisCofinsRet } : null,
    irrf: { aliquota: e.irrfAliquota, valor: irrfV, retido: irrfRet },
    csll: { aliquota: e.csllAliquota, valor: csllV, retido: csllRet },
    inss: { aliquota: e.inssAliquota, valor: inssV, retido: e.retInss },
    totalRetidoCentavos: retidos,
    liquidoCentavos: base - retidos,
    avisos,
  };
}

/** tpRetPisCofins (TSTipoRetPISCofins) a partir do que foi retido. */
export function codigoRetPisCofins(t: Tributos): string {
  const pc = !!t.pis?.retido;
  const cs = t.csll.retido;
  if (pc && cs) return '3';
  if (pc) return '4';
  if (cs) return '8';
  return '0';
}
