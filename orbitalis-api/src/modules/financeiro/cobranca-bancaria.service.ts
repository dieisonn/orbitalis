import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ArrayMaxSize, ArrayMinSize, IsArray } from 'class-validator';
import PDFDocument = require('pdfkit');
import { PrismaService } from '../../prisma/prisma.service';
import { hojeBR, iso } from './datas';
import { BANCOS_COBRANCA, BancoCobranca, ContaBoleto, itf25, montarBoleto, nossoNumero, seqDeChave } from './boleto';
import { gerarRemessa400, TituloRemessa } from './remessa';
import { CobrancaService } from './cobranca.service';

const DV_BANCO: Record<BancoCobranca, string> = { '237': '2', '341': '7', '033': '7', '001': '9' };

export class ContaCobrancaDto {
  @IsIn(['237', '341', '033', '001']) banco!: BancoCobranca;
  @Matches(/^\d{1,5}$/, { message: 'Agência: só números' }) agencia!: string;
  @IsOptional() @IsString() @MaxLength(1) agenciaDv?: string;
  @Matches(/^\d{1,10}$/, { message: 'Conta: só números' }) conta!: string;
  @IsOptional() @IsString() @MaxLength(2) contaDv?: string;
  @Matches(/^\d{1,3}$/, { message: 'Carteira: só números' }) carteira!: string;
  @IsOptional() @IsString() @MaxLength(3) variacaoCarteira?: string;
  @IsOptional() @IsString() @MaxLength(20) convenio?: string;
  @IsOptional() @IsString() @MaxLength(10) codigoBeneficiario?: string;
  @IsOptional() @IsBoolean() ativo?: boolean;
}
export class GerarBoletoDto { @IsOptional() @IsUUID() contaCobrancaId?: string }
export class GerarRemessaDto {
  @IsUUID() contaCobrancaId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID(undefined, { each: true }) lancamentoIds!: string[];
}
export class ValidarContaDto { @IsBoolean() validada!: boolean }

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (d: string) => d.split('-').reverse().join('/');
const so = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

/** Exigências de cada banco no cadastro (mensagens em português para a tela). */
function validarConta(d: ContaCobrancaDto) {
  const erro = (m: string) => { throw new BadRequestException(m); };
  const c = so(d.carteira);
  if (d.banco === '237') {
    if (c.length !== 2) erro('Bradesco: a carteira tem 2 dígitos (ex.: 09).');
    if (!so(d.convenio)) erro('Bradesco: informe o código da empresa (fornecido pelo banco).');
    if (!so(d.contaDv)) erro('Bradesco: informe o dígito da conta.');
    if (so(d.conta).length > 7) erro('Bradesco: a conta tem até 7 dígitos (sem o dígito).');
  }
  if (d.banco === '341') {
    if (c.length !== 3) erro('Itaú: a carteira tem 3 dígitos (ex.: 109).');
    if (so(d.agencia).length > 4 || so(d.conta).length > 5) erro('Itaú: agência com 4 dígitos e conta com 5 (sem o dígito).');
  }
  if (d.banco === '033') {
    if (!['101', '104'].includes(c)) erro('Santander: a carteira é a modalidade 101 (Cobrança Rápida) ou 104 (Eletrônica).');
    if (!so(d.convenio)) erro('Santander: informe o código de transmissão (20 dígitos, fornecido pelo banco).');
    if (so(d.codigoBeneficiario).length !== 7) erro('Santander: o código do beneficiário tem 7 dígitos.');
  }
  if (d.banco === '001') {
    if (c.length !== 2) erro('Banco do Brasil: a carteira tem 2 dígitos (ex.: 17).');
    if (so(d.convenio).length !== 7) erro('Banco do Brasil: este módulo atende convênio de 7 dígitos.');
    if (!d.agenciaDv || !d.contaDv) erro('Banco do Brasil: informe o dígito da agência e da conta.');
  }
}

@Injectable()
export class CobrancaBancariaService {
  constructor(private readonly prisma: PrismaService, private readonly cobr: CobrancaService) {}

  private paraBoleto(c: { banco: string; agencia: string; agenciaDv: string | null; conta: string; contaDv: string | null; carteira: string; variacaoCarteira: string | null; convenio: string | null; codigoBeneficiario: string | null }) {
    return { banco: c.banco as BancoCobranca, agencia: c.agencia, agenciaDv: c.agenciaDv ?? undefined, conta: c.conta, contaDv: c.contaDv ?? undefined, carteira: c.carteira, variacaoCarteira: c.variacaoCarteira ?? undefined, convenio: c.convenio ?? undefined, codigoBeneficiario: c.codigoBeneficiario ?? undefined } as ContaBoleto & { variacaoCarteira?: string };
  }

  bancos() { return Object.entries(BANCOS_COBRANCA).map(([codigo, nome]) => ({ codigo, nome })); }

  async listarContas() {
    const lista = await this.prisma.contaCobranca.findMany({ orderBy: { criadoEm: 'asc' } });
    return lista.map((c) => ({ ...c, nomeBanco: BANCOS_COBRANCA[c.banco as BancoCobranca] ?? c.banco }));
  }

  async salvarConta(dto: ContaCobrancaDto) {
    validarConta(dto);
    const dados = {
      agencia: so(dto.agencia), agenciaDv: (dto.agenciaDv ?? '').trim() || null, conta: so(dto.conta), contaDv: (dto.contaDv ?? '').trim() || null,
      carteira: so(dto.carteira), variacaoCarteira: so(dto.variacaoCarteira) || null, convenio: so(dto.convenio) || null, codigoBeneficiario: so(dto.codigoBeneficiario) || null,
      ativo: dto.ativo ?? true,
    };
    const atual = await this.prisma.contaCobranca.findFirst({ where: { banco: dto.banco } });
    if (atual) {
      // Mudou a conta/carteira: o banco ainda não confirmou os novos dados
      const mudou = (['agencia', 'conta', 'contaDv', 'carteira', 'convenio', 'codigoBeneficiario'] as const).some((k) => (atual[k] ?? null) !== dados[k]);
      return this.prisma.contaCobranca.update({ where: { id: atual.id }, data: { ...dados, ...(mudou ? { validadoEm: null } : {}) } });
    }
    return this.prisma.contaCobranca.create({ data: { banco: dto.banco, ...dados } as any });
  }

  async marcarValidada(id: string, validada: boolean) {
    const c = await this.prisma.contaCobranca.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Conta de cobrança não encontrada');
    return this.prisma.contaCobranca.update({ where: { id }, data: { validadoEm: validada ? new Date() : null } });
  }

  private async escolherConta(id?: string) {
    const c = id
      ? await this.prisma.contaCobranca.findUnique({ where: { id } })
      : await this.prisma.contaCobranca.findFirst({ where: { ativo: true }, orderBy: { criadoEm: 'asc' } });
    if (!c) throw new BadRequestException('Cadastre uma conta de cobrança bancária na aba Cobrança antes de gerar boletos.');
    if (!c.ativo) throw new BadRequestException('Esta conta de cobrança está inativa.');
    return c;
  }

  /** Reserva o nosso número (uma vez por título) e devolve o boleto em PDF. Reimprimir devolve o mesmo boleto. */
  async boleto(lancamentoId: string, contaCobrancaId?: string): Promise<{ nome: string; pdf: Buffer }> {
    const l = await this.prisma.lancamento.findUnique({ where: { id: lancamentoId }, include: { cliente: { select: { razaoSocial: true, nomeFantasia: true, documento: true, endereco: true, cidade: true, uf: true, cep: true } } } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.tipo !== 'receber') throw new BadRequestException('Boleto só existe para contas a receber.');
    if (l.status !== 'aberto') throw new BadRequestException('Esta conta não está em aberto.');
    const conta = await this.escolherConta(l.contaCobrancaId ?? contaCobrancaId);
    const cb = this.paraBoleto(conta);
    let chave = l.nossoNumero;
    if (!chave) {
      const novo = await this.prisma.contaCobranca.update({ where: { id: conta.id }, data: { proximoNossoNumero: { increment: 1 } }, select: { proximoNossoNumero: true } });
      const seq = novo.proximoNossoNumero - 1;
      chave = nossoNumero(cb, seq).chaveRetorno;
      const { count } = await this.prisma.lancamento.updateMany({ where: { id: l.id, nossoNumero: null }, data: { nossoNumero: chave, contaCobrancaId: conta.id } });
      if (!count) { const de = await this.prisma.lancamento.findUnique({ where: { id: l.id }, select: { nossoNumero: true } }); chave = de?.nossoNumero ?? chave; }
    }
    const venc = iso(l.vencimento);
    const valor = Number(l.valor);
    const b = montarBoleto(cb, seqDeChave(cb.banco, chave), valor, venc);
    const [cfg, emp] = await Promise.all([this.cobr.obterConfig(), this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, cnpj: true, cidade: true } })]);
    const nomeEmp = emp?.nomeEmpresa || emp?.nomeFantasia || 'Empresa';
    const enviado = !!(await this.prisma.lancamento.findUnique({ where: { id: l.id }, select: { boletoRemessaEm: true } }))?.boletoRemessaEm;

    const pdf = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Boleto ${l.numero}` } });
    const partes: Buffer[] = [];
    pdf.on('data', (x: Buffer) => partes.push(x));
    const fim = new Promise<Buffer>((res) => pdf.on('end', () => res(Buffer.concat(partes))));
    const nomeBanco = BANCOS_COBRANCA[cb.banco];
    if (!enviado) {
      pdf.rect(40, 40, 515, 22).fill('#fff3cd');
      pdf.fillColor('#7a5b00').font('Helvetica-Bold').fontSize(9).text('AINDA NÃO ENVIADO AO BANCO: gere e envie a remessa antes de entregar este boleto ao cliente.', 46, 47, { width: 505 });
      pdf.fillColor('#000'); pdf.y = 70;
    }
    const y0 = pdf.y;
    pdf.font('Helvetica-Bold').fontSize(13).text(`${nomeBanco}  |  ${cb.banco}-${DV_BANCO[cb.banco]}  |`, 40, y0, { lineBreak: false });
    pdf.font('Helvetica-Bold').fontSize(9.5).text(b.linhaDigitavel, 230, y0 + 3, { width: 325, align: 'right', lineBreak: false });
    pdf.moveTo(40, y0 + 22).lineTo(555, y0 + 22).strokeColor('#000').lineWidth(1).stroke();
    const linha = (rot: string, val: string, x: number, y: number, w: number) => {
      pdf.font('Helvetica').fontSize(6.5).fillColor('#555').text(rot, x, y, { width: w });
      pdf.font('Helvetica-Bold').fontSize(9).fillColor('#000').text(val, x, y + 8, { width: w });
    };
    let y = y0 + 30;
    linha('Local de pagamento', 'Pagável em qualquer banco, casa lotérica ou aplicativo, até o vencimento.', 40, y, 340);
    linha('Vencimento', dataBr(venc), 400, y, 155);
    y += 28;
    linha('Beneficiário', `${nomeEmp}${emp?.cnpj ? `  -  CNPJ ${emp.cnpj}` : ''}`, 40, y, 340);
    linha('Agência / Código do beneficiário', `${cb.agencia}${cb.agenciaDv ? `-${cb.agenciaDv}` : ''} / ${cb.conta}${cb.contaDv ? `-${cb.contaDv}` : ''}`, 400, y, 155);
    y += 28;
    linha('Data do documento', dataBr(hojeBR()), 40, y, 100);
    linha('Nº do documento', `L${l.numero}`, 150, y, 100);
    linha('Carteira', cb.carteira, 260, y, 60);
    linha('Nosso número', nossoNumero(cb, seqDeChave(cb.banco, chave)).impresso, 400, y, 155);
    y += 28;
    linha('Valor do documento', brl(valor), 400, y, 155);
    const mora = cfg.jurosMensalPercentual || cfg.multaPercentual
      ? `Após o vencimento: multa de ${cfg.multaPercentual}% e juros de ${cfg.jurosMensalPercentual}% ao mês.` : '';
    linha('Instruções', [l.descricao, mora, cfg.instrucoes ?? ''].filter(Boolean).join('\n'), 40, y, 340);
    y += 60;
    const cli = l.cliente;
    linha('Pagador', `${cli?.nomeFantasia || cli?.razaoSocial || '-'}${cli?.documento ? `  -  ${cli.documento}` : ''}\n${[cli?.endereco, cli?.cep ? `CEP ${cli.cep.replace(/^(\d{5})(\d{3})$/, '$1-$2')}` : '', cli?.cidade, cli?.uf].filter(Boolean).join(' - ')}`, 40, y, 515);
    y += 44;
    pdf.moveTo(40, y).lineTo(555, y).strokeColor('#999').dash(3, { space: 2 }).stroke().undash();
    // código de barras ITF-25 (103 mm x 13 mm no padrão; aqui na largura da página)
    const { barras } = itf25(b.codigoBarras);
    const total = barras.reduce((a, n) => a + n, 0);
    const unidade = 400 / total;
    let x = 40;
    barras.forEach((w, i) => { if (i % 2 === 0) pdf.rect(x, y + 14, w * unidade, 46).fillColor('#000').fill(); x += w * unidade; });
    pdf.font('Courier').fontSize(8).fillColor('#333').text(b.codigoBarras, 40, y + 66);
    pdf.end();
    return { nome: `boleto-${String(l.numero).padStart(4, '0')}.pdf`, pdf: await fim };
  }

  /** Títulos com boleto emitido e ainda não enviados ao banco. */
  async pendentesRemessa(contaCobrancaId?: string) {
    const lista = await this.prisma.lancamento.findMany({
      where: { tipo: 'receber', status: 'aberto', nossoNumero: { not: null }, boletoRemessaEm: null, ...(contaCobrancaId ? { contaCobrancaId } : {}) },
      orderBy: { vencimento: 'asc' }, take: 500,
      select: { id: true, numero: true, descricao: true, valor: true, vencimento: true, nossoNumero: true, contaCobrancaId: true, cliente: { select: { razaoSocial: true, nomeFantasia: true } } },
    });
    return lista.map((l) => ({ id: l.id, numero: l.numero, descricao: l.descricao, valor: Number(l.valor), vencimento: iso(l.vencimento), nossoNumero: l.nossoNumero, contaCobrancaId: l.contaCobrancaId, cliente: l.cliente?.nomeFantasia || l.cliente?.razaoSocial || null }));
  }

  /** Gera o arquivo de remessa CNAB 400 dos títulos escolhidos e marca-os como enviados. */
  async remessa(dto: GerarRemessaDto): Promise<{ nome: string; conteudo: string; titulos: number }> {
    const conta = await this.escolherConta(dto.contaCobrancaId);
    const cb = this.paraBoleto(conta);
    const [cfg, emp] = await Promise.all([this.cobr.obterConfig(), this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, cnpj: true } })]);
    const doc = so(emp?.cnpj);
    if (doc.length !== 14 && doc.length !== 11) throw new BadRequestException('Cadastre o CNPJ da empresa em Configurações antes de gerar a remessa.');
    const ls = await this.prisma.lancamento.findMany({
      where: { id: { in: dto.lancamentoIds }, tipo: 'receber', status: 'aberto', nossoNumero: { not: null }, contaCobrancaId: conta.id },
      orderBy: { vencimento: 'asc' },
      include: { cliente: { select: { razaoSocial: true, nomeFantasia: true, documento: true, endereco: true, cidade: true, uf: true, cep: true } } },
    });
    if (!ls.length) throw new BadRequestException('Nenhum dos títulos escolhidos tem boleto desta conta em aberto.');
    const hoje = hojeBR();
    const titulos: TituloRemessa[] = ls.map((l) => {
      const seq = seqDeChave(cb.banco, l.nossoNumero!);
      const n = nossoNumero(cb, seq);
      const valor = Number(l.valor);
      return {
        seuNumero: `L${l.numero}`, nossoCampo: n.campo, nossoDv: n.dv, vencimento: iso(l.vencimento), emissao: hoje, valor,
        jurosDia: Math.round(((valor * cfg.jurosMensalPercentual) / 100 / 30) * 100) / 100, multaPct: cfg.multaPercentual,
        pagador: { nome: l.cliente?.razaoSocial || l.cliente?.nomeFantasia || 'CLIENTE', documento: l.cliente?.documento ?? null, endereco: l.cliente?.endereco ?? '', cidade: l.cliente?.cidade ?? null, uf: l.cliente?.uf ?? null, cep: l.cliente?.cep ?? null },
      };
    });
    const novo = await this.prisma.contaCobranca.update({ where: { id: conta.id }, data: { proximaRemessa: { increment: 1 } }, select: { proximaRemessa: true } });
    const seqArquivo = novo.proximaRemessa - 1;
    const conteudo = gerarRemessa400(cb, { nome: emp?.nomeEmpresa || emp?.nomeFantasia || 'EMPRESA', documento: doc }, titulos, seqArquivo, hoje);
    await this.prisma.lancamento.updateMany({ where: { id: { in: ls.map((l) => l.id) }, boletoRemessaEm: null }, data: { boletoRemessaEm: new Date() } });
    return { nome: `CB${hoje.slice(8, 10)}${hoje.slice(5, 7)}${String(seqArquivo).padStart(2, '0')}.REM`, conteudo, titulos: titulos.length };
  }
}
