import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of } from 'rxjs';
import { TenantInterceptor } from '../../common/interceptors/tenant.interceptor';
import { PermiteSemAssinatura } from '../../common/decorators/assinatura.decorator';
import { acessoAposPagamento, assinaturaBloqueada, fimDoPeriodo } from './assinatura';

const dia = (s: string) => new Date(`${s}T00:00:00Z`);

describe('regras da assinatura', () => {
  const agora = dia('2026-12-10');
  it('isenta nunca bloqueia; sem data ou data vencida bloqueia', () => {
    expect(assinaturaBloqueada({ status: 'isenta', acessoAte: null }, agora)).toBe(false);
    expect(assinaturaBloqueada({ status: 'trial', acessoAte: null }, agora)).toBe(true);
    expect(assinaturaBloqueada({ status: 'trial', acessoAte: dia('2026-12-09') }, agora)).toBe(true);
    expect(assinaturaBloqueada({ status: 'ativa', acessoAte: dia('2026-12-11') }, agora)).toBe(false);
    expect(assinaturaBloqueada({ status: 'cancelada', acessoAte: dia('2026-12-11') }, agora)).toBe(false);
  });
  it('período mensal preserva fim de mês', () => {
    expect(fimDoPeriodo(dia('2026-01-31')).toISOString().slice(0, 10)).toBe('2026-02-28');
    expect(fimDoPeriodo(dia('2026-12-15')).toISOString().slice(0, 10)).toBe('2027-01-15');
  });
  it('pagamento estende com tolerância e nunca diminui', () => {
    expect(acessoAposPagamento(null, dia('2026-12-15')).toISOString().slice(0, 10)).toBe('2027-01-20');
    expect(acessoAposPagamento(dia('2027-06-01'), dia('2026-12-15')).toISOString().slice(0, 10)).toBe('2027-06-01');
  });
});

describe('bloqueio por assinatura vencida', () => {
  class Aberta { @PermiteSemAssinatura() cobranca() {} outra() {} }
  const ctx = (user: unknown, handler: () => void): ExecutionContext =>
    ({ switchToHttp: () => ({ getRequest: () => ({ user }) }), getHandler: () => handler, getClass: () => Aberta }) as unknown as ExecutionContext;
  const next = { handle: () => of('ok') };
  const ic = new TenantInterceptor(new Reflector());

  it('responde 402 nas rotas comuns quando vencida', () => {
    try {
      ic.intercept(ctx({ empresaId: 'e', assinaturaBloqueada: true }, Aberta.prototype.outra), next);
      throw new Error('deveria bloquear');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpException);
      expect((e as HttpException).getStatus()).toBe(402);
    }
  });
  it('deixa passar rotas marcadas e empresas em dia', () => {
    expect(() => ic.intercept(ctx({ empresaId: 'e', assinaturaBloqueada: true }, Aberta.prototype.cobranca), next)).not.toThrow();
    expect(() => ic.intercept(ctx({ empresaId: 'e', assinaturaBloqueada: false }, Aberta.prototype.outra), next)).not.toThrow();
  });
});
