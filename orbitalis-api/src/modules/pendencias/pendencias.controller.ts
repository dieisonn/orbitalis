import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { IsString, MaxLength } from 'class-validator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PendenciasService } from './pendencias.service';

class DispensarDto { @IsString() @MaxLength(200) motivo!: string }

@Controller('pendencias')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
export class PendenciasController {
  constructor(private readonly svc: PendenciasService) {}
  @Get() listar() { return this.svc.listar(); }
  @Get('count') contar() { return this.svc.contar(); }
  @Post('os/:id/dispensar') dispensar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DispensarDto) { return this.svc.dispensarOs(id, dto.motivo); }
}
