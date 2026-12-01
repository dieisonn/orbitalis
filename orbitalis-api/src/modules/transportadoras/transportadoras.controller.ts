import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TransportadoraDto, TransportadorasService } from './transportadoras.service';

@Controller('transportadoras')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class TransportadorasController {
  constructor(private readonly svc: TransportadorasService) {}
  @Get() listar(@Query('q') q?: string, @Query('ativo') ativo?: string) { return this.svc.listar(q, ativo); }
  @Post() criar(@Body() dto: TransportadoraDto) { return this.svc.criar(dto); }
  @Patch(':id') atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransportadoraDto) { return this.svc.atualizar(id, dto); }
  @Delete(':id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }
}
