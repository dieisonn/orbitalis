import { RateLimit } from '../../common/guards/rate-limit.guard';
import {
  Body, Controller, Delete, Get, Param, Patch, Post, Query, StreamableFile, UseGuards,
} from '@nestjs/common';
import { OrcamentoStatus, UsuarioTipo } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { AlterarStatusOrcamentoDto, AnexoOrcamentoDto, CreateOrcamentoDto, VincularVisitasDto } from './dto/create-orcamento.dto';
import { OrcamentosService } from './orcamentos.service';

/** Content-Disposition com o nome real (acentos) e uma cópia ASCII para clientes antigos. */
const disposicaoArquivo = (nome: string, inline: boolean) =>
  `${inline ? 'inline' : 'attachment'}; filename="${nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(nome)}`;

@Controller('orcamentos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class OrcamentosController {
  constructor(private readonly svc: OrcamentosService) {}

  @Get()
  listar(
    @Query('clienteId') clienteId?: string,
    @Query('status') status?: OrcamentoStatus,
    @Query('q') q?: string,
    @Query('pagina') pagina?: string,
    @Query('limite') limite?: string,
    @Query('ordem') ordem?: string,
    @Query('dir') dir?: string,
  ) {
    // com `limite` devolve { itens, total, pagina, limite }; sem ele, a lista (até 1.000) para uso interno
    if (limite) return this.svc.listarPaginado({ q, status, clienteId }, Number(pagina) || 1, Number(limite), ordem, dir);
    return this.svc.listar(clienteId, status);
  }

  // Funil de conversão das visitas (antes de ':id')
  @Get('funil')
  funil(@Query('de') de?: string, @Query('ate') ate?: string) {
    return this.svc.funil(de, ate);
  }

  // Orçamentos antigos sem visita de origem + a visita que provavelmente os originou (mesmo cliente, visita concluída antes)
  @Get('funil/vinculos')
  sugerirVinculos() {
    return this.svc.sugerirVinculos();
  }

  @Post('funil/vinculos')
  vincular(@Body() dto: VincularVisitasDto) {
    return this.svc.vincularVisitas(dto.itens);
  }

  @Get(':id/arquivo')
  async arquivo(@Param('id') id: string, @Query('inline') inline?: string) {
    const { pdf, nome } = await this.svc.arquivoPdf(id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: disposicaoArquivo(nome, !!inline) });
  }

  @Get('visitas-recentes')
  visitasRecentes() {
    return this.svc.visitasRecentes();
  }

  @Get('meus')
  @Roles(UsuarioTipo.admin, UsuarioTipo.cliente)
  listarMeus(@CurrentUser() user: AuthUser) {
    return this.svc.listarDoCliente(user.id);
  }

  @Get(':id')
  buscar(@Param('id') id: string) {
    return this.svc.buscarPorId(id);
  }

  @Post()
  criar(@Body() dto: CreateOrcamentoDto, @CurrentUser() user: AuthUser) {
    return this.svc.criar(dto, user.id);
  }

  @Post(':id/duplicar')
  duplicar(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.svc.duplicar(id, user.id);
  }

  @Patch(':id')
  atualizar(@Param('id') id: string, @Body() dto: Partial<CreateOrcamentoDto>, @CurrentUser() user: AuthUser) {
    return this.svc.atualizar(id, dto, user.id);
  }

  // Troca manual de status (aprovar baixa o estoque; sair de aprovado devolve)
  @Patch(':id/status')
  alterarStatus(@Param('id') id: string, @Body() dto: AlterarStatusOrcamentoDto, @CurrentUser() user: AuthUser) {
    return this.svc.alterarStatus(id, dto.status as OrcamentoStatus, user.id);
  }

  @Post(':id/anexos')
  anexar(@Param('id') id: string, @Body() dto: AnexoOrcamentoDto) {
    return this.svc.anexar(id, dto);
  }

  @Get(':id/anexos/:anexoId')
  async baixarAnexo(@Param('id') id: string, @Param('anexoId') anexoId: string) {
    const a = await this.svc.baixarAnexo(id, anexoId);
    return new StreamableFile(a.conteudo, {
      type: a.tipo,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
    });
  }

  @Delete(':id/anexos/:anexoId')
  removerAnexo(@Param('id') id: string, @Param('anexoId') anexoId: string) {
    return this.svc.removerAnexo(id, anexoId);
  }

  // Gera (ou devolve) a O.S. de um orçamento aprovado; ambienteId só é necessário se
  // o orçamento não tem ambiente e o cliente possui vários.
  @Post(':id/gerar-os')
  gerarOs(@Param('id') id: string, @Body() body: { ambienteId?: string }) {
    return this.svc.gerarOs(id, body?.ambienteId);
  }

  @Post(':id/enviar')
  enviar(@Param('id') id: string) {
    return this.svc.enviar(id);
  }

  @Delete(':id')
  excluir(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.svc.excluir(id, user.id);
  }
}

// Rota pública — sem guard de auth
@Controller('orcamentos/publico')
export class OrcamentosPublicoController {
  constructor(private readonly svc: OrcamentosService) {}

  @Get(':token')
  @RateLimit(60, 60)
  buscarPorToken(@Param('token') token: string) {
    return this.svc.buscarPorToken(token);
  }

  @Get(':token/arquivo')
  @RateLimit(20, 60)
  async arquivo(@Param('token') token: string) {
    const { pdf, nome } = await this.svc.arquivoPdfPublico(token);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: disposicaoArquivo(nome, false) });
  }

  @Post(':token/aprovar')
  @RateLimit(10, 60)
  aprovar(@Param('token') token: string) {
    return this.svc.aprovar(token);
  }

  @Post(':token/rejeitar')
  @RateLimit(10, 60)
  rejeitar(@Param('token') token: string) {
    return this.svc.rejeitar(token);
  }
}
