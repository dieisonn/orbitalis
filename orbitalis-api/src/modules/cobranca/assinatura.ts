/** Regras puras da assinatura do Orbitalis (sem banco/rede, fáceis de testar). */

export type AssinaturaStatus = 'isenta' | 'trial' | 'ativa' | 'cancelada';

export interface AssinaturaInfo {
  status: AssinaturaStatus;
  acessoAte: Date | null;
}

/** Dias de teste grátis no cadastro e tolerância após o vencimento (configuráveis por variável de ambiente). */
export const trialDias = () => numeroEnv('TRIAL_DIAS', 14);
export const carenciaDias = () => numeroEnv('CARENCIA_DIAS', 5);

function numeroEnv(nome: string, padrao: number): number {
  const n = Number(process.env[nome]);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : padrao;
}

const DIA = 86_400_000;

/** Isenta nunca bloqueia; as demais só até `acessoAte` (sem data = bloqueada). */
export function assinaturaBloqueada(a: AssinaturaInfo, agora = new Date()): boolean {
  if (a.status === 'isenta') return false;
  return !a.acessoAte || a.acessoAte.getTime() < agora.getTime();
}

/** Fim do teste a partir de agora. */
export function fimDoTrial(agora = new Date()): Date {
  return new Date(agora.getTime() + trialDias() * DIA);
}

/** Soma 1 mês ao vencimento (cobrança mensal) preservando o fim de mês. */
export function fimDoPeriodo(vencimento: Date): Date {
  const d = new Date(Date.UTC(vencimento.getUTCFullYear(), vencimento.getUTCMonth() + 1, 1));
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(vencimento.getUTCDate(), ultimo));
  return d;
}

/** Novo `acessoAte` após um pagamento: cobre o período pago + tolerância e nunca diminui. */
export function acessoAposPagamento(atual: Date | null, vencimento: Date): Date {
  const novo = new Date(fimDoPeriodo(vencimento).getTime() + carenciaDias() * DIA);
  return atual && atual.getTime() > novo.getTime() ? atual : novo;
}
