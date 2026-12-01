import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { MudarStatusPedidoDto, PedidosCompraService, ReceberPedidoDto, SalvarPedidoDto } from './pedidos-compra.service';

@Controller('pedidos-compra')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class PedidosCompraController {
  constructor(private readonly svc: PedidosCompraService) {}

  @Get() listar(@Query('status') status?: string, @Query('q') q?: string) { return this.svc.listar(status, q); }
  @Get(':id') buscar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.buscar(id); }
  @Post() criar(@Body() dto: SalvarPedidoDto, @CurrentUser() u: { id: string }) { return this.svc.criar(dto, u?.id ?? null); }
  @Patch(':id') atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SalvarPedidoDto) { return this.svc.atualizar(id, dto); }
  @Post(':id/status') status(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MudarStatusPedidoDto) { return this.svc.mudarStatus(id, dto.status); }
  @Post(':id/duplicar') duplicar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() u: { id: string }) { return this.svc.duplicar(id, u?.id ?? null); }
  @Post(':id/receber') receber(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceberPedidoDto, @CurrentUser() u: { id: string }) { return this.svc.receber(id, dto, u?.id ?? null); }
  @Delete(':id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }
}
