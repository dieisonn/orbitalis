// Prévia dos tributos na tela de emissão. Espelha orbitalis-api/src/modules/nfse/tributos.ts (que é quem vale).
export type Regime = { normal: boolean; issAliquota: number | null; pis: number; cofins: number; irrf: number; csll: number; inss: number }
export type Escolhas = { issRetido: boolean; retPisCofins: boolean; retIrrf: boolean; retCsll: boolean; retInss: boolean; issAliquota: number | null }

const pct = (base: number, a: number) => Math.round((base * Math.round(a * 100)) / 10000)

export function previaTributos(valor: number, desconto: number, r: Regime, e: Escolhas) {
  const base = Math.max(0, Math.round(valor * 100) - Math.round(desconto * 100))
  const issA = r.normal ? (e.issAliquota ?? r.issAliquota) : null
  const iss = issA === null ? null : pct(base, issA)
  let pc = e.retPisCofins && r.normal
  let cs = e.retCsll
  let ir = e.retIrrf
  const pis = r.normal ? pct(base, r.pis) : 0
  const cof = r.normal ? pct(base, r.cofins) : 0
  const csll = pct(base, r.csll)
  const irrf = pct(base, r.irrf)
  const inss = pct(base, r.inss)
  const avisos: string[] = []
  if ((pc || cs) && (pc ? pis + cof : 0) + (cs ? csll : 0) <= 1000) { pc = false; cs = false; avisos.push('PIS/COFINS/CSLL: retenção dispensada (até R$ 10,00).') }
  if (ir && irrf < 1000) { ir = false; avisos.push('IRRF: retenção dispensada (menos de R$ 10,00).') }
  const retido = (e.issRetido && iss !== null ? iss : 0) + (pc ? pis + cof : 0) + (cs ? csll : 0) + (ir ? irrf : 0) + (e.retInss ? inss : 0)
  return { base: base / 100, iss: iss === null ? null : iss / 100, issAliquota: issA, retido: retido / 100, liquido: (base - retido) / 100, avisos }
}
