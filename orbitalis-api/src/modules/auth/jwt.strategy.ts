import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { getJwtSecret } from '../../common/jwt-secret';
import { PrismaService } from '../../prisma/prisma.service';
import { permissoesEfetivas } from '../../common/modulos';
import { assinaturaBloqueada, type AssinaturaStatus } from '../cobranca/assinatura';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
  empresaId?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(),
    });
  }

  // Cache curto: evita 2 consultas por requisição sem deixar uma conta desativada valendo por mais que alguns segundos
  private readonly cache = new Map<string, { ate: number; v: { id: string; email: string; role: string; empresaId?: string; permissoes: string[] | null; assinaturaBloqueada: boolean } }>();

  async validate(payload: JwtPayload) {
    // Token de desafio da 2ª etapa do login não é sessão: só serve para /auth/login/2fa
    if (!payload.sub || (payload as { purpose?: string }).purpose) throw new UnauthorizedException();

    const agora = Date.now();
    const hit = this.cache.get(payload.sub);
    if (hit && hit.ate > agora) return hit.v;

    // A conta precisa continuar existindo (e a empresa ativa): excluir o usuário ou suspender a empresa
    // derruba o acesso mesmo com token ainda dentro da validade. Papel e permissões vêm do banco, não do token.
    const u = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      select: { email: true, tipo: true, empresaId: true, perfilAcesso: true, permissoes: true },
    });
    if (!u || !u.empresaId) throw new UnauthorizedException();
    const empresa = await this.prisma.empresa.findUnique({ where: { id: u.empresaId }, select: { ativo: true, assinaturaStatus: true, acessoAte: true } });
    if (!empresa?.ativo) throw new UnauthorizedException('Conta da empresa suspensa. Fale com o suporte do Orbitalis.');

    const v = {
      id: payload.sub,
      email: u.email,
      role: u.tipo as string,
      empresaId: u.empresaId,
      // Assinatura do Orbitalis vencida: só as rotas de cobrança respondem (ver TenantInterceptor)
      assinaturaBloqueada: assinaturaBloqueada({ status: empresa.assinaturaStatus as AssinaturaStatus, acessoAte: empresa.acessoAte }),
      // Equipe do escritório: o acesso por módulo vale na hora (mudar o perfil não espera o token expirar)
      permissoes: u.tipo === 'admin' ? permissoesEfetivas(u.perfilAcesso, u.permissoes) : null,
    };
    this.cache.set(payload.sub, { ate: agora + 15_000, v });
    if (this.cache.size > 5000) for (const [k, c] of this.cache) if (c.ate <= agora) this.cache.delete(k);
    return v;
  }
}
