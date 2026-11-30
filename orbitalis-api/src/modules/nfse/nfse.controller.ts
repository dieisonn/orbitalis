import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CancelarNotaDto, ConfiguracaoFiscalDto, CriarNotaDto, EnviarCertificadoDto } from './dto/nfse.dto';
import { NfseService } from './nfse.service';

/** Dados fiscais e certificado: só quem tem acesso a Configurações. */
@Controller('fiscal')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('configuracoes')
export class FiscalController {
  constructor(private readonly svc: NfseService) {}
  @Get('config') config() { return this.svc.obterConfig(); }
  @Put('config') salvar(@Body() dto: ConfiguracaoFiscalDto) { return this.svc.salvarConfig(dto); }
  @Post('certificado') certificado(@Body() dto: EnviarCertificadoDto) { return this.svc.enviarCertificado(dto); }
  @Delete('certificado') removerCertificado() { return this.svc.removerCertificado(); }
}

@Controller('notas-fiscais')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('financeiro')
export class NotasFiscaisController {
  constructor(private readonly svc: NfseService) {}

  @Get()
  listar(@Query() q: { status?: string; q?: string; orcamentoId?: string; ordemServicoId?: string; pagina?: string; limite?: string }) {
    return this.svc.listar({ ...q, pagina: q.pagina ? Number(q.pagina) : undefined, limite: q.limite ? Number(q.limite) : undefined });
  }

  @Get('status') status() { return this.svc.statusEmissao(); }
  @Get('sugestao/orcamento/:id') sugestao(@Param('id', ParseUUIDPipe) id: string) { return this.svc.sugestaoOrcamento(id); }
  @Get(':id') buscar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.buscar(id); }
  @Post() criar(@Body() dto: CriarNotaDto, @CurrentUser() u: { id: string }) { return this.svc.criar(dto, u?.id ?? null); }
  @Post(':id/emitir') emitir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.emitir(id); }
  @Post(':id/cancelar') cancelar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelarNotaDto) { return this.svc.cancelar(id, dto); }
  @Delete(':id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }

  @Get(':id/xml')
  async xml(@Param('id', ParseUUIDPipe) id: string) {
    const { nome, xml } = await this.svc.xml(id);
    return new StreamableFile(Buffer.from(xml, 'utf8'), { type: 'application/xml; charset=utf-8', disposition: `attachment; filename="${nome}"` });
  }

  @Get(':id/pdf')
  async pdf(@Param('id', ParseUUIDPipe) id: string) {
    const { nome, pdf } = await this.svc.pdf(id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${nome}"` });
  }
}
