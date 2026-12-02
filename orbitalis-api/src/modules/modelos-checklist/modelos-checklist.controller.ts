import { Body, Controller, Delete, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ModelosChecklistService } from './modelos-checklist.service';
import { CreateModeloChecklistDto } from './dto/create-modelo-checklist.dto';

@Controller('modelos-checklist')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ModelosChecklistController {
  constructor(private readonly service: ModelosChecklistService) {}

  @Get()
  @Roles(UsuarioTipo.admin)
  findAll(@Query('page') page?: string, @Query('perPage') perPage?: string) {
    return this.service.findAll(Number(page) || 1, Number(perPage) || 20);
  }

  @Post('seed-pmoc-split')
  @Roles(UsuarioTipo.admin)
  seedPmoc() {
    return this.service.seedPmocSplitHiwall();
  }

  @Post('seed-anvisa')
  @Roles(UsuarioTipo.admin)
  seedAnvisa() {
    return this.service.seedAnvisa();
  }

  @Post('seed-limpeza-quimica')
  @Roles(UsuarioTipo.admin)
  seedLimpezaQuimica() {
    return this.service.seedLimpezaQuimica();
  }

  @Post('seed-corretiva')
  @Roles(UsuarioTipo.admin)
  seedCorretiva() {
    return this.service.seedCorretiva();
  }

  @Post('seed-instalacao-nova')
  @Roles(UsuarioTipo.admin)
  seedInstalacaoNova() {
    return this.service.seedInstalacaoNova();
  }

  @Post('seed-visita-tecnica')
  @Roles(UsuarioTipo.admin)
  seedVisitaTecnica() {
    return this.service.seedVisitaTecnica();
  }

  @Post('seed-atendimento-credenciado')
  @Roles(UsuarioTipo.admin)
  seedAtendimentoCredenciado() {
    return this.service.seedAtendimentoCredenciado();
  }

  @Get(':id')
  @Roles(UsuarioTipo.admin)
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @Roles(UsuarioTipo.admin)
  create(@Body() dto: CreateModeloChecklistDto) {
    return this.service.create(dto);
  }

  @Put(':id')
  @Roles(UsuarioTipo.admin)
  update(@Param('id') id: string, @Body() dto: CreateModeloChecklistDto) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @Roles(UsuarioTipo.admin)
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
