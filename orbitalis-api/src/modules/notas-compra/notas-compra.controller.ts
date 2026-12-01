import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { GerarCompraDto, ImportarXmlDto, ManifestarDto } from './dto/nota-compra.dto';
import { NotasCompraService } from './notas-compra.service';
import { SefazComprasService } from './sefaz-compras.service';

@Controller('notas-compra')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class NotasCompraController {
  constructor(private readonly svc: NotasCompraService, private readonly sefaz: SefazComprasService) {}

  @Get() listar(@Query('q') q?: string, @Query('situacao') situacao?: string, @Query('de') de?: string, @Query('ate') ate?: string, @Query('pagina') pagina?: string, @Query('limite') limite?: string) { return this.svc.listar(q, situacao, de, ate, Number(pagina), Number(limite)); }
  @Post('importar') importar(@Body() dto: ImportarXmlDto) { return this.svc.importar(dto); }
  @Get('sefaz/estado') estadoSefaz() { return this.sefaz.estado(); }
  @Post('sefaz/sincronizar') sincronizar() { return this.sefaz.sincronizar(); }
  @Get(':id') detalhar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.detalhar(id); }
  @Get(':id/xml') xml(@Param('id', ParseUUIDPipe) id: string) { return this.svc.xml(id); }
  @Post(':id/gerar-compra') gerar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GerarCompraDto, @CurrentUser() user: AuthUser) { return this.svc.gerarCompra(id, dto, user.id); }
  @Post(':id/manifestar') manifestar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ManifestarDto) { return this.sefaz.manifestar(id, dto.tipo, dto.justificativa); }
  @Post(':id/ignorar') ignorar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.ignorar(id, true); }
  @Post(':id/reabrir') reabrir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.ignorar(id, false); }
  @Delete(':id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }
}
