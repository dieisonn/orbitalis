import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateDevolucaoDto, DevolucoesService } from './devolucoes.service';

@Controller('devolucoes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class DevolucoesController {
  constructor(private readonly svc: DevolucoesService) {}

  @Get() listar(@Query('vendaId') vendaId?: string) { return this.svc.listar(vendaId || undefined); }

  @Get('venda/:vendaId/itens') itens(@Param('vendaId', ParseUUIDPipe) vendaId: string) { return this.svc.itensDaVenda(vendaId); }

  @Post() criar(@Body() dto: CreateDevolucaoDto, @CurrentUser() user: { id: string }) { return this.svc.criar(dto, user?.id ?? null); }
}
