import {
  CallHandler,
  ForbiddenException,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { runWithTenant } from '../tenant.context';

@Injectable()
export class TenantInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const user = context.switchToHttp().getRequest().user as
      | { empresaId?: string }
      | undefined;

    // Rota pública (sem usuário): segue sem empresa. Usuário autenticado sem empresa nunca roda sem filtro.
    if (!user) return next.handle();
    const empresaId = user.empresaId;
    if (!empresaId) throw new ForbiddenException('Usuário sem empresa vinculada');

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
