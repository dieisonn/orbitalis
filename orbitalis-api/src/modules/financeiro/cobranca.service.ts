import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import PDFDocument = require('pdfkit');
import QRCode = require('qrcode');
import { PrismaService } from '../../prisma/prisma.service';
import { hojeBR, iso, r2 } from './datas';
import { brCodePix, normalizarChavePix } from './pix';

export class ConfigCobrancaDto {
  @IsOptional() @IsString() @MaxLength(77) pixChave?: string | null;
  @IsOptional() @IsString() @MaxLength(25) pixBeneficiario?: string | null;
  @IsOptional() @IsString() @MaxLength(15) pixCidade?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) instrucoes?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(20) multaPercentual?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(20) jurosMensalPercentual?: number;
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (d: string) => d.split('-').reverse().join('/');
const dias = (a: string, b: string) => Math.floor((new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86_400_000);

/** Multa única + juros simples proporcionais ao atraso (padrão de mercado: juros ao mês / 30 por dia). */
export function encargosAtraso(valor: number, vencimento: string, hoje: string, multaPct: number, jurosMesPct: number) {
  const atraso = Math.max(0, dias(hoje, vencimento));
  if (!atraso) return { diasAtraso: 0, multa: 0, juros: 0, total: r2(valor) };
  const multa = r2((valor * multaPct) / 100);
  const juros = r2((valor * jurosMesPct * atraso) / 100 / 30);
  return { diasAtraso: atraso, multa, juros, total: r2(valor + multa + juros) };
}

@Injectable()
export class CobrancaService {
  constructor(private readonly prisma: PrismaService) {}

  async obterConfig() {
    const c = await this.prisma.configCobranca.findFirst();
    return { pixChave: c?.pixChave ?? null, pixBeneficiario: c?.pixBeneficiario ?? null, pixCidade: c?.pixCidade ?? null, instrucoes: c?.instrucoes ?? null, multaPercentual: Number(c?.multaPercentual ?? 0), jurosMensalPercentual: Number(c?.jurosMensalPercentual ?? 0) };
  }

  async salvarConfig(dto: ConfigCobrancaDto) {
    const dados: Record<string, unknown> = {};
    if (dto.pixChave !== undefined) {
      const k = (dto.pixChave ?? '').trim();
      if (k) { try { dados.pixChave = normalizarChavePix(k); } catch (e) { throw new BadRequestException((e as Error).message); } } else dados.pixChave = null;
    }
    for (const k of ['pixBeneficiario', 'pixCidade', 'instrucoes'] as const) if (dto[k] !== undefined) dados[k] = (dto[k] ?? '').trim() || null;
    if (dto.multaPercentual !== undefined) dados.multaPercentual = dto.multaPercentual;
    if (dto.jurosMensalPercentual !== undefined) dados.jurosMensalPercentual = dto.jurosMensalPercentual;
    const atual = await this.prisma.configCobranca.findFirst({ select: { id: true } });
    if (atual) await this.prisma.configCobranca.update({ where: { id: atual.id }, data: dados });
    else await this.prisma.configCobranca.create({ data: dados as any });
    return this.obterConfig();
  }

  /** Mensagem pronta para o cliente (WhatsApp/e-mail) com valor, vencimento e PIX copia-e-cola. */
  async mensagem(lancamentoId: string): Promise<{ texto: string; pix: string | null; valor: number }> {
    const l = await this.prisma.lancamento.findFirst({ where: { id: lancamentoId, tipo: 'receber' }, include: { cliente: { select: { nomeFantasia: true, razaoSocial: true } } } });
    if (!l) throw new NotFoundException('Conta a receber não encontrada.');
    if (l.status !== 'aberto') throw new BadRequestException('Esta conta não está em aberto.');
    const [cfg, emp] = await Promise.all([this.obterConfig(), this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, cidade: true } })]);
    const venc = iso(l.vencimento);
    const enc = encargosAtraso(Number(l.valor), venc, hojeBR(), cfg.multaPercentual, cfg.jurosMensalPercentual);
    const nomeEmp = emp?.nomeFantasia || emp?.nomeEmpresa || 'Empresa';
    const pix = cfg.pixChave ? brCodePix({ chave: cfg.pixChave, beneficiario: cfg.pixBeneficiario || nomeEmp, cidade: cfg.pixCidade || emp?.cidade || 'BRASIL', valor: enc.total, txid: `L${l.numero}` }) : null;
    const cli = l.cliente?.nomeFantasia || l.cliente?.razaoSocial;
    const linhas = [
      `Olá${cli ? `, ${cli}` : ''}! Segue a cobrança referente a: ${l.descricao}.`,
      `Valor: ${brl(enc.total)}${enc.diasAtraso > 0 ? ` (atualizado, vencido em ${dataBr(venc)})` : ` · Vencimento: ${dataBr(venc)}`}`,
      pix ? `\nPIX copia e cola:\n${pix}` : cfg.pixChave ? '' : '\n(Cadastre a chave PIX em Financeiro → Cobrança para incluir o PIX aqui.)',
      cfg.instrucoes ? `\n${cfg.instrucoes}` : '',
      `\n${nomeEmp}`,
    ];
    return { texto: linhas.filter((x) => x !== '').join('\n'), pix, valor: enc.total };
  }

  async marcarEnviada(lancamentoId: string, enviada = true) {
    const { count } = await this.prisma.lancamento.updateMany({ where: { id: lancamentoId, tipo: 'receber' }, data: { cobrancaEnviadaEm: enviada ? new Date() : null } });
    if (!count) throw new NotFoundException('Conta a receber não encontrada.');
    return { ok: true };
  }

  /** Fatura em PDF de uma conta a receber em aberto: valor atualizado (se vencida), PIX copia-e-cola com QR e instruções. */
  async fatura(lancamentoId: string): Promise<{ nome: string; pdf: Buffer }> {
    const l = await this.prisma.lancamento.findUnique({ where: { id: lancamentoId }, include: { cliente: { select: { razaoSocial: true, nomeFantasia: true, documento: true } } } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.tipo !== 'receber') throw new BadRequestException('Fatura só existe para contas a receber.');
    if (l.status !== 'aberto') throw new BadRequestException('Esta conta não está em aberto.');
    const [cfg, emp] = await Promise.all([this.obterConfig(), this.prisma.configuracaoEmpresa.findFirst({ select: { nomeEmpresa: true, nomeFantasia: true, cnpj: true, telefone: true, email: true, cidade: true } })]);
    const venc = iso(l.vencimento);
    const valor = Number(l.valor);
    const enc = encargosAtraso(valor, venc, hojeBR(), cfg.multaPercentual, cfg.jurosMensalPercentual);
    const nomeEmp = emp?.nomeFantasia || emp?.nomeEmpresa || 'Empresa';
    let pix: string | null = null;
    if (cfg.pixChave) {
      pix = brCodePix({ chave: cfg.pixChave, beneficiario: cfg.pixBeneficiario || nomeEmp, cidade: cfg.pixCidade || emp?.cidade || 'BRASIL', valor: enc.total, txid: `L${l.numero}` });
    }
    const png = pix ? await QRCode.toBuffer(pix, { margin: 1, width: 180 }) : null;

    const pdf = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Fatura ${l.numero}` } });
    const partes: Buffer[] = [];
    pdf.on('data', (c: Buffer) => partes.push(c));
    const fim = new Promise<Buffer>((res) => pdf.on('end', () => res(Buffer.concat(partes))));
    pdf.font('Helvetica-Bold').fontSize(16).text(nomeEmp);
    pdf.font('Helvetica').fontSize(9).fillColor('#555').text([emp?.cnpj && `CNPJ ${emp.cnpj}`, emp?.telefone, emp?.email].filter(Boolean).join('  ·  '));
    pdf.moveDown(1.2).fillColor('#000').font('Helvetica-Bold').fontSize(14).text(`Fatura nº ${String(l.numero).padStart(4, '0')}`);
    pdf.moveDown(0.6).font('Helvetica').fontSize(10);
    const cli = l.cliente?.nomeFantasia || l.cliente?.razaoSocial;
    if (cli) pdf.text(`Cliente: ${cli}${l.cliente?.documento ? `  ·  ${l.cliente.documento}` : ''}`);
    pdf.text(`Referente a: ${l.descricao}`);
    pdf.text(`Vencimento: ${dataBr(venc)}`);
    pdf.moveDown(0.8).font('Helvetica-Bold').fontSize(12).text(`Valor: ${brl(valor)}`);
    if (enc.diasAtraso > 0) {
      pdf.font('Helvetica').fontSize(10).fillColor('#b00020').text(`Vencida há ${enc.diasAtraso} dia(s). Multa ${brl(enc.multa)} + juros ${brl(enc.juros)}`);
      pdf.font('Helvetica-Bold').fontSize(12).fillColor('#000').text(`Valor atualizado hoje: ${brl(enc.total)}`);
    } else if (cfg.multaPercentual || cfg.jurosMensalPercentual) {
      pdf.font('Helvetica').fontSize(9).fillColor('#555').text(`Após o vencimento: multa de ${cfg.multaPercentual}% e juros de ${cfg.jurosMensalPercentual}% ao mês.`);
    }
    pdf.fillColor('#000');
    if (png && pix) {
      pdf.moveDown(1).font('Helvetica-Bold').fontSize(11).text('Pague com PIX');
      const y = pdf.y + 6;
      pdf.image(png, 40, y, { width: 150 });
      pdf.font('Helvetica').fontSize(8).fillColor('#333').text('PIX copia e cola:', 205, y + 4);
      pdf.font('Courier').fontSize(7).text(pix, 205, y + 16, { width: 340 });
      pdf.y = y + 160;
    }
    if (cfg.instrucoes) pdf.moveDown(0.8).font('Helvetica').fontSize(9).fillColor('#000').text(cfg.instrucoes, 40, pdf.y, { width: 515 });
    pdf.end();
    return { nome: `fatura-${String(l.numero).padStart(4, '0')}.pdf`, pdf: await fim };
  }
}
