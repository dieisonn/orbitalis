import { Reflector } from '@nestjs/core';
import { RateLimitGuard } from './rate-limit.guard';

const ctx = (ip: string, cfg?: { max: number; janelaSeg: number }) =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ ip, method: 'POST', url: '/x' }) }),
    __cfg: cfg,
  }) as any;

describe('RateLimitGuard', () => {
  it('bloqueia depois do limite, por IP, e não afeta rotas sem limite', () => {
    const reflector = { getAllAndOverride: (_k: string, alvos: any[]) => undefined } as unknown as Reflector;
    const guard = new RateLimitGuard(reflector);
    expect(guard.canActivate(ctx('1.1.1.1'))).toBe(true); // sem configuração

    const comLimite = new RateLimitGuard({ getAllAndOverride: () => ({ max: 3, janelaSeg: 60 }) } as unknown as Reflector);
    for (let i = 0; i < 3; i++) expect(comLimite.canActivate(ctx('2.2.2.2'))).toBe(true);
    expect(() => comLimite.canActivate(ctx('2.2.2.2'))).toThrow(/Muitas tentativas/);
    expect(comLimite.canActivate(ctx('3.3.3.3'))).toBe(true); // outro IP segue livre
  });
});
