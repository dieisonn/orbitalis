import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { getTenantId } from '../../common/tenant.context';
import { apenasDigitos } from '../../common/documento';
import { NfseService } from '../nfse/nfse.service';
import { cifrar, decifrar } from '../nfse/certificado';
import { CODIGO_UF } from './nfe-chave';
import { NfeClient } from './nfe-client';
import { montarEventoCancelamento, montarEventoCce, montarInutilizacao } from './nfe-evento';
import { AUTORIZADA, DENEGADA, JA_AUTORIZADA, lerRetornoAutorizacao, montarConsulta, montarEnviNfe, montarNfeProc, RetornoAutorizacao } from './nfe-retorno';
import type { DadosNfe, ModeloNfe } from './nfe-tipos';
import { urlSefaz, ufsSuportadas } from './nfe-uf';
import { montarNfe } from './nfe-xml';
import { r2, totalItem, validarDados } from './nfe-validacao';
import { lerRetornoEvento } from '../notas-compra/sefaz-xml';
import { CancelarNfeDto, CartaCorrecaoDto, ConfigNfeDto, EmitirNotaDto, InutilizarDto } from './dto/nfe.dto';
import { gerarDanfe } from './danfe';

const UF_POR_CODIGO = Object.fromEntries(Object.entries(CODIGO_UF).map(([uf, c]) => [c, uf]));
const num = (v: unknown) => Number(v ?? 0);
const SO_NOTA = { xmlAssinado: false, xmlAutorizado: false, dados: false } as const;

@Injectable()
export class NfeEmissaoService {
  constructor(private readonly prisma: PrismaService, private readonly nfse: NfseService, private readonly ws: NfeClient) {}

  // ───────────── configuração ─────────────
  async obterConfig() {
    const [cfg, emp] = await Promise.all([this.prisma.configuracaoFiscal.findFirst(), this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, uf: true, cidade: true } })]);
    const c = cfg as any;
    const crt = this.crt(c?.opcaoSimples);
    const uf = c?.codigoIbge ? UF_POR_CODIGO[String(c.codigoIbge).slice(0, 2)] ?? null : (emp?.uf ?? null);
    const pendencias: string[] = [];
    if (!c?.cnpj) pendencias.push('CNPJ da empresa');
    if (!c?.codigoIbge) pendencias.push('Município (código IBGE)');
    if (!c?.inscricaoEstadual) pendencias.push('Inscrição estadual');
    if (!c?.endLogradouro || !c?.endNumero || !c?.endBairro || !c?.endCep) pendencias.push('Endereço completo da empresa');
    if (!c?.certificado) pendencias.push('Certificado digital A1');
    return {
      inscricaoEstadual: c?.inscricaoEstadual ?? null, endLogradouro: c?.endLogradouro ?? null, endNumero: c?.endNumero ?? null, endComplemento: c?.endComplemento ?? null,
      endBairro: c?.endBairro ?? null, endCep: c?.endCep ?? null, endFone: c?.endFone ?? null,
      serieNfe: c?.serieNfe ?? 1, serieNfce: c?.serieNfce ?? 1,
      cscId: c?.cscId ?? null, cscConfigurado: !!c?.cscToken,
      cfopPadrao: c?.cfopPadrao ?? '5102', tribIcmsPadrao: c?.tribIcmsPadrao ?? '102', icmsAliquotaPadrao: num(c?.icmsAliquotaPadrao), cstPisPadrao: c?.cstPisPadrao ?? '49', cstCofinsPadrao: c?.cstCofinsPadrao ?? '49',
      regime: crt, regimeNormal: crt === '3', ambiente: c?.ambiente ?? 'restrita', uf,
      ultimoNumeroNfe: await this.ultimoNumero('55', c?.ambiente ?? 'restrita', c?.serieNfe ?? 1),
      ultimoNumeroNfce: await this.ultimoNumero('65', c?.ambiente ?? 'restrita', c?.serieNfce ?? 1),
      ufNfeSuportada: !!uf && ufsSuportadas('55').includes(uf), ufNfceSuportada: !!uf && ufsSuportadas('65').includes(uf),
      ufsNfe: ufsSuportadas('55'), ufsNfce: ufsSuportadas('65'),
      pronta: pendencias.length === 0, pendencias,
    };
  }

  private crt(opcaoSimples?: string): '1' | '3' | '4' { return opcaoSimples === '1' ? '3' : opcaoSimples === '2' ? '4' : '1'; }

  async salvarConfig(dto: ConfigNfeDto) {
    const { cscToken, ultimoNumeroNfe, ultimoNumeroNfce, ...resto } = dto;
    const data: Record<string, unknown> = { ...resto };
    if (cscToken !== undefined && cscToken.trim() !== '') data.cscToken = cifrar(Buffer.from(cscToken.trim(), 'utf8')).toString('base64');
    const existente = await this.prisma.configuracaoFiscal.findFirst({ select: { id: true } });
    if (existente) await this.prisma.configuracaoFiscal.update({ where: { id: existente.id }, data: data as any });
    else await this.prisma.configuracaoFiscal.create({ data: data as any });
    const cfg = await this.prisma.configuracaoFiscal.findFirstOrThrow();
    for (const [modelo, ultimo, serie] of [['55', ultimoNumeroNfe, cfg.serieNfe], ['65', ultimoNumeroNfce, cfg.serieNfce]] as const) {
      if (ultimo !== undefined) await this.avancarNumero(modelo, cfg.ambiente, serie, ultimo);
    }
    return this.obterConfig();
  }

  private nomeContador = (modelo: string, ambiente: string, serie: number) => `nfe_${ambiente}_${modelo}_${serie}`;
  private async ultimoNumero(modelo: string, ambiente: string, serie: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ valor: number }[]>(Prisma.sql`SELECT valor FROM contadores_empresa WHERE empresa_id = ${getTenantId()}::uuid AND nome = ${this.nomeContador(modelo, ambiente, serie)}`);
    return rows[0]?.valor ?? 0;
  }
  private async avancarNumero(modelo: string, ambiente: string, serie: number, ultimo: number) {
    const atual = await this.ultimoNumero(modelo, ambiente, serie);
    if (ultimo < atual) throw new BadRequestException(`O último número só pode avançar (hoje está em ${atual}).`);
    await this.prisma.$executeRaw(Prisma.sql`INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${getTenantId()}::uuid, ${this.nomeContador(modelo, ambiente, serie)}, ${ultimo}) ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = GREATEST(contadores_empresa.valor, ${ultimo})`);
  }
  private async proximoNumero(modelo: string, ambiente: string, serie: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ valor: number }[]>(Prisma.sql`
      INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${getTenantId()}::uuid, ${this.nomeContador(modelo, ambiente, serie)}, 1)
      ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = contadores_empresa.valor + 1 RETURNING valor`);
    return rows[0].valor;
  }

  // ───────────── rascunho a partir da venda ─────────────
  async rascunhoVenda(vendaId: string, modelo: ModeloNfe) {
    const venda = await this.prisma.venda.findFirst({ where: { id: vendaId }, include: { cliente: true } });
    if (!venda) throw new NotFoundException('Venda não encontrada');
    const cfg: any = await this.prisma.configuracaoFiscal.findFirst();
    const normal = this.crt(cfg?.opcaoSimples) === '3';
    const itensOrc = venda.orcamentoId ? await this.prisma.orcamentoItem.findMany({ where: { orcamentoId: venda.orcamentoId }, orderBy: { ordem: 'asc' } }) : [];
    const orc = venda.orcamentoId ? await this.prisma.orcamento.findFirst({ where: { id: venda.orcamentoId }, select: { desconto: true, descontoTipo: true, frete: true } }) : null;
    const bruto = itensOrc.reduce((s, i) => s + num(i.quantidade) * num(i.precoUnitario), 0);
    const descTotal = orc ? (orc.descontoTipo === 'percentual' ? (bruto * Math.min(num(orc.desconto), 100)) / 100 : num(orc.desconto)) : 0;
    const produtos = await this.prisma.produto.findMany({ where: { id: { in: itensOrc.map((i) => i.produtoId).filter((x): x is string => !!x) } } });
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const mercadorias = itensOrc.filter((i) => i.produtoId);
    const avisos: string[] = [];
    const servicos = itensOrc.length - mercadorias.length;
    if (servicos) avisos.push(`${servicos} item(ns) de serviço ou sem produto no cadastro não entram aqui: serviço sai pela NFS-e.`);
    if (orc && num(orc.frete) > 0) avisos.push('O frete do orçamento não foi incluído na nota: confira os valores.');
    const itens = mercadorias.map((i) => {
      const p = porId.get(i.produtoId!)!;
      const sub = num(i.quantidade) * num(i.precoUnitario);
      const desc = bruto > 0 && descTotal > 0 ? r2((descTotal * sub) / bruto) : 0;
      const trib = p.tribIcms ?? cfg?.tribIcmsPadrao ?? (normal ? '00' : '102');
      return {
        codigo: (p.codigoInterno ?? String(p.numero)).slice(0, 60), ean: p.codigoBarras ?? undefined, descricao: p.nome.slice(0, 120), ncm: (p.ncm ?? '').replace(/\D/g, ''), cest: p.cest ?? undefined,
        cfop: p.cfop ?? cfg?.cfopPadrao ?? '5102', unidade: (i.unidade || p.unidade || 'un').toUpperCase().slice(0, 6), quantidade: num(i.quantidade), valorUnitario: num(i.precoUnitario),
        desconto: desc || undefined, origem: p.origem ?? 0,
        ...(normal ? { cst: trib, icmsAliquota: p.icmsAliquota != null ? num(p.icmsAliquota) : num(cfg?.icmsAliquotaPadrao) } : { csosn: trib }),
        cstPis: cfg?.cstPisPadrao ?? '49', cstCofins: cfg?.cstCofinsPadrao ?? '49',
      };
    });
    const total = r2(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario - (i.desconto ?? 0), 0));
    const c = venda.cliente;
    return {
      modelo, vendaId, clienteId: c.id, naturezaOperacao: 'Venda de mercadoria',
      destinatario: { doc: apenasDigitos(c.documento) || undefined, nome: c.razaoSocial.slice(0, 60), indIE: '9', email: c.email ?? undefined, enderecoTexto: c.endereco, cidade: c.cidade ?? undefined, uf: c.uf ?? undefined },
      itens, pagamentos: [{ tPag: '99', valor: total, descricao: 'Conforme combinado' }],
      avisos,
    };
  }

  // ───────────── emissão ─────────────
  private async contexto() {
    const { cert, cnpj, ambiente } = await this.nfse.certificadoFiscal();
    const cfg: any = await this.prisma.configuracaoFiscal.findFirstOrThrow();
    const emp = await this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, cidade: true } });
    const uf = UF_POR_CODIGO[String(cfg.codigoIbge).slice(0, 2)];
    return { cert, cnpj, ambiente: ambiente as 'restrita' | 'producao', cfg, emp, uf };
  }

  private async dadosNfe(ctx: Awaited<ReturnType<NfeEmissaoService['contexto']>>, dto: Pick<EmitirNotaDto, 'modelo' | 'naturezaOperacao' | 'destinatario' | 'itens' | 'pagamentos' | 'infoComplementar'>, numero: number, serie: number, emissao: Date): Promise<DadosNfe> {
    const { cfg, emp, cnpj, ambiente, uf } = ctx;
    let csc: DadosNfe['csc'] = null;
    if (dto.modelo === '65' && cfg.cscId && cfg.cscToken) csc = { id: cfg.cscId, token: decifrar(Buffer.from(cfg.cscToken, 'base64')).toString('utf8') };
    return {
      modelo: dto.modelo, ambiente, serie, numero, cNF: this.codigoNumerico(numero), emissao,
      naturezaOperacao: dto.naturezaOperacao?.trim() || 'Venda de mercadoria',
      emitente: {
        cnpj, razao: emp?.nomeEmpresa ?? '', fantasia: emp?.nomeFantasia, ie: cfg.inscricaoEstadual ?? '', crt: this.crt(cfg.opcaoSimples) === '4' ? '4' : this.crt(cfg.opcaoSimples),
        endereco: { logradouro: cfg.endLogradouro ?? '', numero: cfg.endNumero ?? '', complemento: cfg.endComplemento, bairro: cfg.endBairro ?? '', ibge: cfg.codigoIbge ?? '', cidade: emp?.cidade ?? '', uf, cep: cfg.endCep ?? '', fone: cfg.endFone },
      },
      destinatario: dto.destinatario ? { doc: dto.destinatario.doc, nome: dto.destinatario.nome, indIE: dto.destinatario.indIE, ie: dto.destinatario.ie, email: dto.destinatario.email, endereco: dto.destinatario.endereco ?? null } : null,
      itens: dto.itens.map((i) => ({
        codigo: i.codigo, ean: i.ean, descricao: i.descricao, ncm: i.ncm, cest: i.cest, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade, valorUnitario: i.valorUnitario, desconto: i.desconto, origem: i.origem,
        tributacao: { csosn: i.csosn, cst: i.cst, icmsAliquota: i.icmsAliquota, icmsReducaoBase: i.icmsReducaoBase, credSnAliquota: i.credSnAliquota, cstPis: i.cstPis, pisAliquota: i.pisAliquota, cstCofins: i.cstCofins, cofinsAliquota: i.cofinsAliquota },
      })),
      pagamentos: dto.pagamentos.map((p) => ({ tPag: p.tPag, valor: p.valor, descricao: p.descricao })),
      infoComplementar: dto.infoComplementar, csc,
    };
  }

  /** 8 dígitos, sempre diferente do número da nota (regra da SEFAZ). */
  private codigoNumerico(numero: number): string {
    for (;;) { const c = String(randomInt(10_000_000, 99_999_999)); if (Number(c) !== numero) return c; }
  }

  async emitir(dto: EmitirNotaDto, usuarioId: string | null) {
    const ctx = await this.contexto();
    if (!ctx.uf) throw new BadRequestException('Informe o município da empresa (código IBGE) em Configurações → Fiscal.');
    if (!urlSefaz(ctx.uf, dto.modelo, ctx.ambiente, 'autorizacao')) throw new BadRequestException(`${dto.modelo === '65' ? 'NFC-e' : 'NF-e'} ainda não está disponível para a UF ${ctx.uf} no Orbitalis.`);
    const serie = dto.modelo === '65' ? ctx.cfg.serieNfce : ctx.cfg.serieNfe;
    // valida antes de gastar um número
    const previa = await this.dadosNfe(ctx, dto, 999_999_999, serie, new Date());
    const erros = validarDados({ ...previa, numero: 1 });
    if (erros.length) throw new BadRequestException(erros);

    const numero = await this.proximoNumero(dto.modelo, ctx.ambiente, serie);
    const dados = await this.dadosNfe(ctx, dto, numero, serie, new Date());
    const total = r2(dados.itens.reduce((s, i) => s + totalItem(i) - (i.desconto ?? 0), 0));
    const nota = await this.prisma.notaFiscalProduto.create({
      data: { modelo: dto.modelo, ambiente: ctx.ambiente, serie, nNF: numero, clienteId: dto.clienteId ?? null, vendaId: dto.vendaId ?? null, valorTotal: total, dados: JSON.parse(JSON.stringify({ ...dto, itens: dto.itens, pagamentos: dto.pagamentos })), criadoPorId: usuarioId },
    });
    return this.enviar(nota.id, dados);
  }

  /** Reenvia uma nota que não foi autorizada (rejeitada ou sem resposta), com o mesmo número, depois de corrigir a configuração. */
  async reenviar(id: string) {
    const nota = await this.obter(id);
    if (!['rejeitada', 'desconhecido', 'pendente'].includes(nota.status)) throw new BadRequestException('Só é possível reenviar nota rejeitada ou sem resposta.');
    const ctx = await this.contexto();
    if (nota.status === 'desconhecido' && nota.chave) {
      const r = await this.consultar(id);
      if (r.status === 'autorizada') return r;
    }
    const dto = nota.dados as unknown as EmitirNotaDto;
    const dados = await this.dadosNfe(ctx, dto, nota.nNF, nota.serie, new Date());
    return this.enviar(id, dados);
  }

  private async enviar(id: string, dados: DadosNfe) {
    const ctx = await this.contexto();
    let montada;
    try { montada = montarNfe(dados, ctx.cert); }
    catch (e: any) { return this.salvar(id, { status: 'rejeitada', cStat: null, motivo: String(e.message).slice(0, 500) }); }
    await this.salvar(id, { chave: montada.chave, xmlAssinado: montada.xml, qrCode: montada.qrCode, emitidaEm: dados.emissao, status: 'pendente', cStat: null, motivo: null });
    const url = urlSefaz(ctx.uf, dados.modelo, ctx.ambiente, 'autorizacao')!;
    const r = await this.ws.enviar(url, 'autorizacao', ctx.cert, montarEnviNfe(montada.xml, dados.numero));
    if (!r.alcancou) return this.salvar(id, { status: 'desconhecido', motivo: `Sem resposta da SEFAZ (${r.erro}). Confira a situação antes de reenviar.` });
    let ret: RetornoAutorizacao;
    try { ret = lerRetornoAutorizacao(r.corpo); }
    catch { return this.salvar(id, { status: 'desconhecido', motivo: `Resposta inesperada da SEFAZ (HTTP ${r.status}). Confira a situação antes de reenviar.` }); }
    return this.aplicarRetorno(id, montada.xml, ret);
  }

  private async aplicarRetorno(id: string, nfeXml: string, ret: RetornoAutorizacao) {
    if (ret.cStat === AUTORIZADA && ret.protNFe && ret.protocolo) {
      return this.salvar(id, { status: 'autorizada', cStat: ret.cStat, motivo: ret.motivo, protocolo: ret.protocolo, xmlAutorizado: montarNfeProc(nfeXml, ret.protNFe) });
    }
    if (DENEGADA.includes(ret.cStat)) return this.salvar(id, { status: 'denegada', cStat: ret.cStat, motivo: ret.motivo, protocolo: ret.protocolo });
    if (ret.emProcessamento || ret.cStat === JA_AUTORIZADA) return this.salvar(id, { status: 'desconhecido', cStat: ret.cStat, motivo: ret.motivo || 'Lote em processamento na SEFAZ: consulte a situação em instantes.' });
    return this.salvar(id, { status: 'rejeitada', cStat: ret.cStat, motivo: `${ret.motivo} (código ${ret.cStat})`.slice(0, 500) });
  }

  /** Pergunta à SEFAZ pela chave (para notas "sem resposta"/em processamento). */
  async consultar(id: string) {
    const nota = await this.obter(id);
    if (!nota.chave) throw new BadRequestException('Esta nota ainda não foi assinada.');
    if (['autorizada', 'cancelada'].includes(nota.status)) return nota;
    const ctx = await this.contexto();
    const url = urlSefaz(ctx.uf, nota.modelo as ModeloNfe, ctx.ambiente, 'consulta');
    if (!url) throw new BadRequestException('UF sem serviço de consulta mapeado.');
    const r = await this.ws.enviar(url, 'consulta', ctx.cert, montarConsulta(nota.chave, ctx.ambiente));
    if (!r.alcancou) throw new BadRequestException(`Não foi possível falar com a SEFAZ agora (${r.erro}).`);
    let ret: RetornoAutorizacao;
    try { ret = lerRetornoAutorizacao(r.corpo); } catch { throw new BadRequestException(`Resposta inesperada da SEFAZ (HTTP ${r.status}).`); }
    const completo = await this.prisma.notaFiscalProduto.findFirstOrThrow({ where: { id }, select: { xmlAssinado: true } });
    if (ret.cStat === '100' && ret.protNFe && completo.xmlAssinado) return this.aplicarRetorno(id, completo.xmlAssinado, { ...ret, cStat: '100', protocolo: ret.protocolo });
    if (ret.cStat === '217') return this.salvar(id, { status: 'rejeitada', cStat: '217', motivo: 'A SEFAZ não recebeu esta nota: pode reenviar.' });
    return this.salvar(id, { cStat: ret.cStat, motivo: ret.motivo });
  }

  async cancelar(id: string, dto: CancelarNfeDto) {
    const nota = await this.obter(id);
    if (nota.status !== 'autorizada' || !nota.protocolo) throw new BadRequestException('Só é possível cancelar nota autorizada.');
    const ctx = await this.contexto();
    const url = urlSefaz(ctx.uf, nota.modelo as ModeloNfe, ctx.ambiente, 'evento');
    if (!url) throw new BadRequestException('UF sem serviço de eventos mapeado.');
    let env: string;
    try { env = montarEventoCancelamento({ chave: nota.chave, cnpj: ctx.cnpj, uf: ctx.uf, ambiente: ctx.ambiente, protocolo: nota.protocolo, justificativa: dto.justificativa, quando: new Date(), chavePem: ctx.cert.chavePem, certB64: ctx.cert.certB64 }); }
    catch (e: any) { throw new BadRequestException(e.message); }
    const r = await this.ws.enviar(url, 'evento', ctx.cert, env);
    if (!r.alcancou) throw new BadRequestException(`Não foi possível falar com a SEFAZ agora (${r.erro}). Tente de novo.`);
    let ret;
    try { ret = lerRetornoEvento(r.corpo); } catch { throw new BadRequestException(`Resposta inesperada da SEFAZ (HTTP ${r.status}).`); }
    // 135 registrado · 155 registrado fora do prazo · 136 registrado sem vinculação
    if (!['135', '136', '155'].includes(ret.cStat)) throw new BadRequestException(`SEFAZ: ${ret.motivo || 'cancelamento recusado'} (código ${ret.cStat})`);
    return this.salvar(id, { status: 'cancelada', canceladaEm: new Date(), cStat: ret.cStat, motivo: ret.motivo });
  }

  /** Carta de Correção (só NF-e modelo 55 autorizada; até 20 por nota; não corrige valores, partes nem datas). */
  async corrigir(id: string, dto: CartaCorrecaoDto) {
    const nota = await this.obter(id);
    if (nota.modelo !== '55') throw new BadRequestException('Carta de correção existe só para NF-e (modelo 55).');
    if (nota.status !== 'autorizada') throw new BadRequestException('Só é possível corrigir nota autorizada.');
    const cartas = Array.isArray(nota.cartasCorrecao) ? (nota.cartasCorrecao as any[]) : [];
    const ctx = await this.contexto();
    const url = urlSefaz(ctx.uf, '55', ctx.ambiente, 'evento');
    if (!url) throw new BadRequestException('UF sem serviço de eventos mapeado.');
    let env: string;
    try { env = montarEventoCce({ chave: nota.chave, cnpj: ctx.cnpj, uf: ctx.uf, ambiente: ctx.ambiente, correcao: dto.correcao, sequencia: cartas.length + 1, quando: new Date(), chavePem: ctx.cert.chavePem, certB64: ctx.cert.certB64 }); }
    catch (e: any) { throw new BadRequestException(e.message); }
    const r = await this.ws.enviar(url, 'evento', ctx.cert, env);
    if (!r.alcancou) throw new BadRequestException(`Não foi possível falar com a SEFAZ agora (${r.erro}). Tente de novo.`);
    let ret;
    try { ret = lerRetornoEvento(r.corpo); } catch { throw new BadRequestException(`Resposta inesperada da SEFAZ (HTTP ${r.status}).`); }
    if (!ret.ok) throw new BadRequestException(`SEFAZ: ${ret.motivo || 'carta de correção recusada'} (código ${ret.cStat})`);
    const nova = [...cartas, { seq: cartas.length + 1, texto: dto.correcao.replace(/\s+/g, ' ').trim(), protocolo: ret.protocolo ?? null, em: new Date().toISOString() }];
    return this.salvar(id, { cartasCorrecao: nova as any });
  }

  /** Inutiliza uma faixa de numeração que não será usada. Recusa faixa que já tem nota emitida. */
  async inutilizar(dto: InutilizarDto) {
    if (dto.fim < dto.inicio) throw new BadRequestException('O número final não pode ser menor que o inicial.');
    if (dto.fim - dto.inicio > 999) throw new BadRequestException('Inutilize no máximo 1.000 números por vez.');
    const ctx = await this.contexto();
    const usadas = await this.prisma.notaFiscalProduto.count({ where: { modelo: dto.modelo, ambiente: ctx.ambiente, serie: dto.serie, nNF: { gte: dto.inicio, lte: dto.fim } } });
    if (usadas > 0) throw new BadRequestException(`Há ${usadas} nota(s) emitida(s) nessa faixa. Só números não usados podem ser inutilizados.`);
    const url = urlSefaz(ctx.uf, dto.modelo, ctx.ambiente, 'inutilizacao');
    if (!url) throw new BadRequestException('UF sem serviço de inutilização mapeado.');
    let env: string;
    try { env = montarInutilizacao({ cnpj: ctx.cnpj, uf: ctx.uf, ambiente: ctx.ambiente, ano: Number(new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 4)), modelo: dto.modelo, serie: dto.serie, inicio: dto.inicio, fim: dto.fim, justificativa: dto.justificativa, chavePem: ctx.cert.chavePem, certB64: ctx.cert.certB64 }); }
    catch (e: any) { throw new BadRequestException(e.message); }
    const r = await this.ws.enviar(url, 'inutilizacao', ctx.cert, env);
    if (!r.alcancou) throw new BadRequestException(`Não foi possível falar com a SEFAZ agora (${r.erro}). Tente de novo.`);
    const inf = r.corpo.match(/<(?:\w+:)?infInut[^>]*>([\s\S]*?)<\/(?:\w+:)?infInut>/)?.[1] ?? '';
    const campo = (t: string) => inf.match(new RegExp(`<(?:\\w+:)?${t}>([^<]*)<`))?.[1]?.trim() ?? '';
    const cStat = campo('cStat');
    if (!cStat) throw new BadRequestException(`Resposta inesperada da SEFAZ (HTTP ${r.status}).`);
    // 102 = inutilização homologada
    if (cStat !== '102') throw new BadRequestException(`SEFAZ: ${campo('xMotivo') || 'inutilização recusada'} (código ${cStat})`);
    const reg = await this.prisma.inutilizacaoNfe.create({ data: { modelo: dto.modelo, ambiente: ctx.ambiente, serie: dto.serie, inicio: dto.inicio, fim: dto.fim, justificativa: dto.justificativa.trim(), protocolo: campo('nProt') || null } as any });
    return reg;
  }
  listarInutilizacoes() { return this.prisma.inutilizacaoNfe.findMany({ orderBy: { criadoEm: 'desc' }, take: 200 }); }

  /** DANFE (PDF) a partir do XML autorizado da nota. */
  async danfe(id: string) {
    const n = await this.obter(id);
    const xml = n.xmlAutorizado;
    if (!xml) throw new NotFoundException('A nota ainda não tem XML autorizado.');
    return { nome: `${n.modelo === '65' ? 'DANFCE' : 'DANFE'}-${n.chave}.pdf`, pdf: await gerarDanfe(xml, { cancelada: n.status === 'cancelada', ambiente: n.ambiente }) };
  }

  // ───────────── consulta local ─────────────
  private async obter(id: string) {
    const n = await this.prisma.notaFiscalProduto.findFirst({ where: { id } });
    if (!n) throw new NotFoundException('Nota não encontrada');
    return n;
  }
  private async salvar(id: string, data: Prisma.NotaFiscalProdutoUncheckedUpdateInput) {
    const n = await this.prisma.notaFiscalProduto.update({ where: { id }, data, omit: SO_NOTA as any });
    return this.fmt(n);
  }
  private fmt<T extends { valorTotal: unknown }>(n: T) { return { ...n, valorTotal: num(n.valorTotal) }; }

  async listar(f: { q?: string; modelo?: string; status?: string; vendaId?: string }) {
    const termo = f.q?.trim();
    const notas = await this.prisma.notaFiscalProduto.findMany({
      where: {
        ...(f.modelo === '55' || f.modelo === '65' ? { modelo: f.modelo } : {}),
        ...(f.status ? { status: f.status } : {}),
        ...(f.vendaId ? { vendaId: f.vendaId } : {}),
        ...(termo ? { OR: [{ chave: { contains: termo.replace(/\D/g, '') || '§' } }, ...(/^\d+$/.test(termo) ? [{ nNF: Number(termo) }] : [])] } : {}),
      },
      orderBy: { criadoEm: 'desc' }, take: 300, omit: SO_NOTA as any,
    });
    return notas.map((n) => this.fmt(n));
  }
  async buscar(id: string) { const n = await this.prisma.notaFiscalProduto.findFirst({ where: { id }, omit: { xmlAssinado: true, xmlAutorizado: true } as any }); if (!n) throw new NotFoundException('Nota não encontrada'); return this.fmt(n); }
  async xml(id: string) {
    const n = await this.obter(id);
    const xml = n.xmlAutorizado ?? n.xmlAssinado;
    if (!xml) throw new NotFoundException('Nota sem XML');
    return { nome: `${n.modelo === '65' ? 'NFCe' : 'NFe'}-${n.chave}.xml`, xml };
  }
}
