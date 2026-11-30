import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const RATE_LIMIT_KEY = 'rate_limit';
/** Limita requisições por IP e rota: `max` chamadas a cada `janelaSeg` segundos. */
export const RateLimit = (max: number, janelaSeg: number) => SetMetadata(RATE_LIMIT_KEY, { max, janelaSeg });

type Balde = { n: number; ate: number };

/**
 * Limite de tentativas em memória (por instância). Protege login, recuperação de senha, cadastro e links públicos
 * contra força bruta. Com mais de uma réplica o limite vale por réplica; trocar por Redis quando escalar.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly baldes = new Map<string, Balde>();
  private ultimaLimpeza = Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const cfg = this.reflector.getAllAndOverride<{ max: number; janelaSeg: number } | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!cfg) return true;

    const req = context.switchToHttp().getRequest();
    const rota = `${req.method}:${req.routeOptions?.url ?? req.routerPath ?? req.url?.split('?')[0]}`;
    const chave = `${req.ip}|${rota}`;
    const agora = Date.now();
    this.limpar(agora);

    const b = this.baldes.get(chave);
    if (!b || b.ate <= agora) {
      this.baldes.set(chave, { n: 1, ate: agora + cfg.janelaSeg * 1000 });
      return true;
    }
    b.n += 1;
    if (b.n > cfg.max) {
      const espera = Math.ceil((b.ate - agora) / 1000);
      throw new HttpException(
        { statusCode: 429, message: `Muitas tentativas. Aguarde ${espera}s e tente de novo.` },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }

  private limpar(agora: number) {
    if (agora - this.ultimaLimpeza < 60_000) return;
    this.ultimaLimpeza = agora;
    for (const [k, b] of this.baldes) if (b.ate <= agora) this.baldes.delete(k);
  }
}
