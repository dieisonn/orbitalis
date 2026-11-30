import {
  CallHandler,
  ForbiddenException,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { runWithTenant } from '../tenant.context';
import { PERMITE_SEM_ASSINATURA } from '../decorators/assinatura.decorator';

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user = context.switchToHttp().getRequest().user as
      | { empresaId?: string; assinaturaBloqueada?: boolean }
      | undefined;

    // Rota pública (sem usuário): segue sem empresa. Usuário autenticado sem empresa nunca roda sem filtro.
    if (!user) return next.handle();
    const empresaId = user.empresaId;
    if (!empresaId) throw new ForbiddenException('Usuário sem empresa vinculada');
    if (user.assinaturaBloqueada && !this.reflector.getAllAndOverride<boolean>(PERMITE_SEM_ASSINATURA, [context.getHandler(), context.getClass()])) {
      throw new HttpException({ statusCode: 402, codigo: 'ASSINATURA_PENDENTE', message: 'A assinatura do Orbitalis está vencida. Regularize para continuar usando.' }, 402);
    }

    return new Observable((subscriber) => {
      runWithTenant(empresaId, () => {
        next.handle().subscribe({
          next: (v) => subscriber.next(v),
          error: (e) => subscriber.error(e),
          complete: () => subscriber.complete(),
        });
      });
    });
  }
}
