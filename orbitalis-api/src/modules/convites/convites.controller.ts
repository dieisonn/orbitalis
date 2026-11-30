import { RateLimit } from '../../common/guards/rate-limit.guard';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { ConvitesService } from './convites.service';
import { CriarConviteDto } from './dto/criar-convite.dto';
import { AceitarConviteDto } from './dto/aceitar-convite.dto';

@Controller('convites')
export class ConvitesController {
  constructor(private readonly svc: ConvitesService) {}

  // POST /api/v1/convites — admin gera link de convite
  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UsuarioTipo.admin)
  gerar(@Body() dto: CriarConviteDto, @CurrentUser() user: AuthUser) {
    return this.svc.gerar(dto, user);
  }

  // GET /api/v1/convites/:token — valida token (público)
  @Get(':token')
  @RateLimit(30, 60)
  buscarPorToken(@Param('token') token: string) {
    return this.svc.buscarPorToken(token);
  }

  // POST /api/v1/convites/:token/aceitar — completa cadastro (público)
  @Post(':token/aceitar')
  @RateLimit(10, 600)
  @HttpCode(HttpStatus.CREATED)
  aceitar(@Param('token') token: string, @Body() dto: AceitarConviteDto) {
    return this.svc.aceitar(token, dto);
  }

  // DELETE /api/v1/convites/:id — revoga convite pendente (admin)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UsuarioTipo.admin)
  revogar(@Param('id') id: string) {
    return this.svc.revogar(id);
  }
}
