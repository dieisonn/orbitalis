import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CancelarNfeDto, CartaCorrecaoDto, ConfigNfeDto, EmitirNotaDto, InutilizarDto } from './dto/nfe.dto';
import { NfeEmissaoService } from './nfe-emissao.service';

@Controller('fiscal/nfe-config')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('configuracoes')
export class NfeConfigController {
  constructor(private readonly svc: NfeEmissaoService) {}
  @Get() obter() { return this.svc.obterConfig(); }
  @Put() salvar(@Body() dto: ConfigNfeDto) { return this.svc.salvarConfig(dto); }
}

@Controller('notas-produto')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('financeiro')
export class NotasProdutoController {
  constructor(private readonly svc: NfeEmissaoService) {}
  @Get() listar(@Query() q: { q?: string; modelo?: string; status?: string; vendaId?: string }) { return this.svc.listar(q); }
  @Get('rascunho/venda/:id') rascunho(@Param('id', ParseUUIDPipe) id: string, @Query('modelo') modelo?: string) { return this.svc.rascunhoVenda(id, modelo === '65' ? '65' : '55'); }
  @Post() emitir(@Body() dto: EmitirNotaDto, @CurrentUser() u: { id: string }) { return this.svc.emitir(dto, u?.id ?? null); }
  @Get('inutilizacoes') inutilizacoes() { return this.svc.listarInutilizacoes(); }
  @Post('inutilizar') inutilizar(@Body() dto: InutilizarDto) { return this.svc.inutilizar(dto); }
  @Get(':id') buscar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.buscar(id); }
  @Post(':id/reenviar') reenviar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.reenviar(id); }
  @Post(':id/consultar') consultar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.consultar(id); }
  @Post(':id/carta-correcao') corrigir(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CartaCorrecaoDto) { return this.svc.corrigir(id, dto); }
  @Get(':id/danfe')
  async danfe(@Param('id', ParseUUIDPipe) id: string) {
    const { nome, pdf } = await this.svc.danfe(id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${nome}"` });
  }
  @Post(':id/cancelar') cancelar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelarNfeDto) { return this.svc.cancelar(id, dto); }
  @Get(':id/xml')
  async xml(@Param('id', ParseUUIDPipe) id: string) {
    const { nome, xml } = await this.svc.xml(id);
    return new StreamableFile(Buffer.from(xml, 'utf8'), { type: 'application/xml; charset=utf-8', disposition: `attachment; filename="${nome}"` });
  }
}
