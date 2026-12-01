import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { IsInt, Max, Min } from 'class-validator';
import { UsuarioTipo } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { VendasService } from './vendas.service';

class AlterarNumeroDto {
  @IsInt() @Min(1) @Max(999_999_999) numero!: number;
}

@Controller('vendas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class VendasController {
  constructor(private readonly svc: VendasService) {}

  @Get()
  listar(@Query('q') q?: string, @Query('status') status?: string) {
    return this.svc.listar(q, status);
  }

  @Get(':id')
  buscar(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.buscar(id);
  }

  @Patch(':id/numero')
  alterarNumero(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AlterarNumeroDto) {
    return this.svc.alterarNumero(id, dto.numero);
  }
}
