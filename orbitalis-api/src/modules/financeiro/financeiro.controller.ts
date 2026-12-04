import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { UsuarioTipo } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { BaixaDto, CategoriaDto, CentroCustoDto, ContaDto, CreateLancamentoDto, GerarReceberDto, TransferenciaDto, UpdateLancamentoDto } from './dto/financeiro.dto';
import { FinanceiroService } from './financeiro.service';
import { CobrancaService, ConfigCobrancaDto } from './cobranca.service';
import { CobrancaBancariaService, ContaCobrancaDto, GerarBoletoDto, GerarRemessaDto, ValidarContaDto } from './cobranca-bancaria.service';
import { AnalisarOfxDto, ConciliacaoService, ConciliarDto } from './conciliacao.service';
import { AtualizarRecorrenciaDto, RecorrenciaDto, RecorrenciasService } from './recorrencias.service';

@Controller('financeiro')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('financeiro')
export class FinanceiroController {
  constructor(private readonly svc: FinanceiroService, private readonly recorr: RecorrenciasService, private readonly conc: ConciliacaoService, private readonly cobr: CobrancaService, private readonly banc: CobrancaBancariaService) {}

  @Get('resumo')
  resumo() { return this.svc.resumo(); }

  @Get('fluxo')
  fluxo(@Query('de') de: string, @Query('ate') ate: string, @Query('agrupar') agrupar?: string) {
    return this.svc.fluxo(de, ate, agrupar === 'mes' ? 'mes' : 'dia');
  }

  @Get('a-faturar')
  aFaturar() { return this.svc.aFaturar(); }

  @Post('orcamentos/:id/gerar-receber')
  gerarReceber(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GerarReceberDto, @CurrentUser() user: { id: string }) {
    return this.svc.gerarReceberDoOrcamento(id, dto, user?.id ?? null);
  }

  // ─── contas e categorias ───
  @Get('contas') contas() { return this.svc.listarContas(); }
  @Post('contas') criarConta(@Body() dto: ContaDto) { return this.svc.criarConta(dto); }
  @Patch('contas/:id') atualizarConta(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ContaDto) { return this.svc.atualizarConta(id, dto); }

  @Get('categorias') categorias(@Query('tipo') tipo?: string) { return this.svc.listarCategorias(tipo); }
  @Post('categorias') criarCategoria(@Body() dto: CategoriaDto) { return this.svc.criarCategoria(dto); }
  @Patch('categorias/:id') atualizarCategoria(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CategoriaDto) { return this.svc.atualizarCategoria(id, dto); }

  // ─── cobrança: PIX, multa/juros e fatura em PDF ───
  @Get('cobranca-config') cobrancaConfig() { return this.cobr.obterConfig(); }
  @Get('lancamentos/:id/cobranca-mensagem') cobrancaMensagem(@Param('id', ParseUUIDPipe) id: string) { return this.cobr.mensagem(id); }
  @Post('lancamentos/:id/cobranca-enviada') cobrancaEnviada(@Param('id', ParseUUIDPipe) id: string, @Body() b: { enviada?: boolean }) { return this.cobr.marcarEnviada(id, b?.enviada !== false); }
  @Put('cobranca-config') salvarCobrancaConfig(@Body() dto: ConfigCobrancaDto) { return this.cobr.salvarConfig(dto); }
  @Get('lancamentos/:id/fatura')
  async fatura(@Param('id', ParseUUIDPipe) id: string) {
    const { nome, pdf } = await this.cobr.fatura(id);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${nome}"` });
  }

  // ─── boleto registrado e remessa CNAB 400 (Bradesco, Itaú, Santander, Banco do Brasil) ───
  @Get('contas-cobranca') contasCobranca() { return this.banc.listarContas(); }
  @Get('contas-cobranca/bancos') bancosCobranca() { return this.banc.bancos(); }
  @Put('contas-cobranca') salvarContaCobranca(@Body() dto: ContaCobrancaDto) { return this.banc.salvarConta(dto); }
  @Patch('contas-cobranca/:id/validada') validarContaCobranca(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ValidarContaDto) { return this.banc.marcarValidada(id, dto.validada); }
  @Post('lancamentos/:id/boleto')
  async boleto(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GerarBoletoDto) {
    const { nome, pdf } = await this.banc.boleto(id, dto.contaCobrancaId);
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `inline; filename="${nome}"` });
  }
  @Get('remessa/pendentes') remessaPendentes(@Query('contaCobrancaId') contaCobrancaId?: string) { return this.banc.pendentesRemessa(contaCobrancaId); }
  @Post('remessa') gerarRemessa(@Body() dto: GerarRemessaDto) { return this.banc.remessa(dto); }

  // ─── conciliação bancária (OFX) ───
  @Post('conciliacao/analisar') analisarOfx(@Body() dto: AnalisarOfxDto) { return this.conc.analisar(dto); }
  @Post('conciliacao/confirmar') conciliar(@Body() dto: ConciliarDto) { return this.conc.conciliar(dto); }

  // ─── contas fixas (recorrências) ───
  @Get('recorrencias') recorrencias() { return this.recorr.listar(); }
  @Post('recorrencias') criarRecorrencia(@Body() dto: RecorrenciaDto) { return this.recorr.criar(dto); }
  @Post('recorrencias/gerar') gerarRecorrencias() { return this.recorr.gerarTodas(); }
  @Patch('recorrencias/:id') atualizarRecorrencia(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarRecorrenciaDto) { return this.recorr.atualizar(id, dto); }
  @Delete('recorrencias/:id') excluirRecorrencia(@Param('id', ParseUUIDPipe) id: string) { return this.recorr.excluir(id); }

  @Get('centros-custo') centros() { return this.svc.listarCentros(); }
  @Post('centros-custo') criarCentro(@Body() dto: CentroCustoDto) { return this.svc.criarCentro(dto); }
  @Patch('centros-custo/:id') atualizarCentro(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CentroCustoDto) { return this.svc.atualizarCentro(id, dto); }

  // ─── transferências entre contas ───
  @Get('transferencias') transferencias() { return this.svc.listarTransferencias(); }
  @Post('transferencias') transferir(@Body() dto: TransferenciaDto, @CurrentUser() user: { id: string }) { return this.svc.transferir(dto, user?.id ?? null); }
  @Delete('transferencias/:id') excluirTransferencia(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluirTransferencia(id); }

  @Get('dre')
  dre(@Query('de') de: string, @Query('ate') ate: string, @Query('regime') regime?: string, @Query('centroCustoId') centroCustoId?: string, @Query('filialId') filialId?: string) {
    return this.svc.dre(de, ate, regime === 'competencia' ? 'competencia' : 'caixa', centroCustoId || undefined, filialId || undefined);
  }

  @Get('lancamentos/resumo')
  resumoLista(@Query('tipo') tipo?: string) { return this.svc.resumoLista(tipo === 'pagar' ? 'pagar' : 'receber'); }

  // ─── lançamentos ───
  @Get('lancamentos')
  listar(
    @Query('tipo') tipo?: string, @Query('status') status?: string, @Query('q') q?: string, @Query('de') de?: string, @Query('ate') ate?: string,
    @Query('contaId') contaId?: string, @Query('categoriaId') categoriaId?: string, @Query('centroCustoId') centroCustoId?: string, @Query('filialId') filialId?: string, @Query('formaPagamento') formaPagamento?: string, @Query('clienteId') clienteId?: string,
    @Query('fornecedorId') fornecedorId?: string, @Query('orcamentoId') orcamentoId?: string,
    @Query('pagina') pagina?: string, @Query('limite') limite?: string, @Query('ordem') ordem?: string, @Query('dir') dir?: string,
  ) {
    return this.svc.listar({ tipo, status, q, de, ate, contaId, categoriaId, centroCustoId, filialId, formaPagamento, clienteId, fornecedorId, orcamentoId, pagina: Number(pagina) || 1, limite: Number(limite) || 50, ordem, dir });
  }

  @Post('lancamentos')
  criar(@Body() dto: CreateLancamentoDto, @CurrentUser() user: { id: string }) { return this.svc.criar(dto, user?.id ?? null); }

  @Get('lancamentos/:id') buscar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.buscar(id); }
  @Patch('lancamentos/:id') atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLancamentoDto) { return this.svc.atualizar(id, dto); }
  @Post('lancamentos/:id/baixar') baixar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: BaixaDto) { return this.svc.baixar(id, dto); }
  @Post('lancamentos/:id/estornar') estornar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.estornar(id); }
  @Post('lancamentos/:id/cancelar') cancelar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.cancelar(id); }
  @Delete('lancamentos/:id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }
}
