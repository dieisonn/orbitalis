export const CODIGO_UF: Record<string, string> = {
  RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17', MA: '21', PI: '22', CE: '23', RN: '24', PB: '25', PE: '26', AL: '27', SE: '28', BA: '29',
  MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43', MS: '50', MT: '51', GO: '52', DF: '53',
};

/** Diferença de fuso da UF em relação a UTC (sem horário de verão desde 2019). */
export const FUSO_UF: Record<string, string> = { AC: '-05:00', AM: '-04:00', MT: '-04:00', MS: '-04:00', RO: '-04:00', RR: '-04:00' };
export const fusoDaUf = (uf: string) => FUSO_UF[uf] ?? '-03:00';

/** Dígito verificador da chave (módulo 11, pesos 2 a 9 da direita para a esquerda). */
export function dvChave(base43: string): number {
  let soma = 0, peso = 2;
  for (let i = base43.length - 1; i >= 0; i--) { soma += Number(base43[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11;
  return r === 0 || r === 1 ? 0 : 11 - r;
}

export function montarChave(a: { uf: string; emissao: Date; cnpj: string; modelo: string; serie: number; numero: number; cNF: string; tpEmis?: number }): string {
  const cUF = CODIGO_UF[a.uf];
  if (!cUF) throw new Error(`UF inválida: ${a.uf}`);
  const local = new Date(a.emissao.getTime() + Number(fusoDaUf(a.uf).slice(0, 3)) * 3600_000);
  const aamm = `${String(local.getUTCFullYear()).slice(2)}${String(local.getUTCMonth() + 1).padStart(2, '0')}`;
  const base = `${cUF}${aamm}${a.cnpj}${a.modelo}${String(a.serie).padStart(3, '0')}${String(a.numero).padStart(9, '0')}${a.tpEmis ?? 1}${a.cNF}`;
  if (base.length !== 43) throw new Error('Dados da chave de acesso inválidos');
  return base + dvChave(base);
}

export function chaveValida(chave: string): boolean {
  return /^\d{44}$/.test(chave) && dvChave(chave.slice(0, 43)) === Number(chave[43]);
}
