import { Body, Controller, Get, HttpCode, Headers, Post, ServiceUnavailableException, UnauthorizedException, UseGuards } from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { UsuarioTipo } from '@prisma/client';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PermiteSemAssinatura } from '../../common/decorators/assinatura.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CobrancaService } from './cobranca.service';

class AssinarDto {
  @IsOptional() @IsString() @MaxLength(20) cpfCnpj?: string;
  @IsOptional() @IsEmail() @MaxLength(255) email?: string;
}

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

@Controller('cobranca')
@PermiteSemAssinatura() // a empresa com assinatura vencida precisa chegar aqui para pagar
export class CobrancaController {
  constructor(private readonly svc: CobrancaService) {}

  /** Qualquer perfil logado: estado da assinatura (as telas usam para avisar/redirecionar). */
  @Get('situacao')
  @UseGuards(JwtAuthGuard)
  situacao(@CurrentUser() u: { empresaId: string }) { return this.svc.situacao(u.empresaId); }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UsuarioTipo.admin)
  detalhes(@CurrentUser() u: { empresaId: string }) { return this.svc.detalhes(u.empresaId); }

  @Post('assinar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UsuarioTipo.admin)
  @RateLimit(10, 600)
  assinar(@CurrentUser() u: { empresaId: string }, @Body() dto: AssinarDto) { return this.svc.assinar(u.empresaId, dto); }

  @Post('cancelar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UsuarioTipo.admin)
  @RateLimit(5, 600)
  cancelar(@CurrentUser() u: { empresaId: string }) { return this.svc.cancelar(u.empresaId); }

  /** Webhook do Asaas (rota pública, protegida por token compartilhado). */
  @Post('webhook/asaas')
  @HttpCode(200)
  @RateLimit(300, 60)
  async webhook(@Headers('asaas-access-token') token: string | undefined, @Body() corpo: unknown) {
    const esperado = process.env.ASAAS_WEBHOOK_TOKEN;
    if (!esperado) throw new ServiceUnavailableException('Webhook não configurado');
    if (!token || !iguais(token, esperado)) throw new UnauthorizedException();
    return { resultado: await this.svc.processarWebhook(corpo) };
  }
}
