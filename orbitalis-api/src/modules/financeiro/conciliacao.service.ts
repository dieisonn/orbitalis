import { BadRequestException, Injectable } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../prisma/prisma.service';
import { diaUtc, iso } from './datas';
import { lerOfx } from './ofx';
import { lerRetornoBancario } from './cnab';

export class AnalisarOfxDto {
  @IsUUID() contaId!: string;
  @IsString() @MaxLength(3_000_000) ofx!: string;
}
export class ItemConciliarDto {
  @IsUUID() lancamentoId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) data!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) valor!: number;
  @IsOptional() @IsString() @MaxLength(100) fitid?: string;
}
export class ConciliarDto {
  @IsUUID() contaId!: string;
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ItemConciliarDto) itens!: ItemConciliarDto[];
}

const JANELA_DIAS = 45;
const dias = (a: string, b: string) => Math.abs((diaUtc(a).getTime() - diaUtc(b).getTime()) / 86_400_000);

@Injectable()
export class ConciliacaoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lê o extrato e sugere, para cada linha, a conta a pagar/receber em aberto de mesmo valor e vencimento próximo. Não grava nada. */
  async analisar(dto: AnalisarOfxDto) {
    const conta = await this.prisma.contaFinanceira.findUnique({ where: { id: dto.contaId }, select: { id: true, nome: true } });
    if (!conta) throw new BadRequestException('Conta não encontrada');
    // Extrato OFX ou retorno de cobrança CNAB 240: o formato é reconhecido pelo conteúdo
    const retorno = lerRetornoBancario(dto.ofx);
    if (retorno && !retorno.suportado) throw new BadRequestException(`Retorno CNAB 400 do banco ${retorno.banco} ainda não é suportado. Hoje leio Bradesco, Itaú, Santander e Banco do Brasil; para outros, use o extrato OFX.`);
    const { transacoes, banco } = retorno ?? lerOfx(dto.ofx);
    if (!transacoes.length) throw new BadRequestException('Não encontrei lançamentos nesse arquivo. Confira se é um extrato OFX ou um retorno de cobrança CNAB (240 ou 400) com liquidações.');
    const abertos = await this.prisma.lancamento.findMany({
      where: { status: 'aberto' },
      select: { id: true, tipo: true, descricao: true, valor: true, vencimento: true, nossoNumero: true, contaCobrancaId: true, cliente: { select: { razaoSocial: true, nomeFantasia: true } }, fornecedor: { select: { razaoSocial: true, nomeFantasia: true } } },
      take: 5000,
    });
    // Nosso número só vale dentro do banco do arquivo: Itaú e Santander, por exemplo, podem repetir a mesma numeração
    const contasDoBanco = new Set(retorno?.codigoBanco ? (await this.prisma.contaCobranca.findMany({ where: { banco: retorno.codigoBanco }, select: { id: true } })).map((c) => c.id) : []);
    const usados = new Set<string>();
    const linhas = transacoes
      .slice()
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((t) => {
        const tipo = t.valor > 0 ? 'receber' : 'pagar';
        const v = Math.abs(t.valor);
        // Retorno de boleto emitido pelo Orbitalis: o nosso número identifica o título sem ambiguidade (mesmo com juros/multa)
        const mapear = (l: (typeof abertos)[number]) => ({
          id: l.id, descricao: l.descricao, valor: Number(l.valor), vencimento: iso(l.vencimento),
          parte: (tipo === 'receber' ? l.cliente : l.fornecedor)?.nomeFantasia ?? (tipo === 'receber' ? l.cliente : l.fornecedor)?.razaoSocial ?? null,
        });
        const exato = t.fitid ? abertos.find((l) => l.tipo === tipo && l.nossoNumero && l.nossoNumero === t.fitid && l.contaCobrancaId && contasDoBanco.has(l.contaCobrancaId) && !usados.has(l.id)) : undefined;
        const candidatos = exato
          ? [mapear(exato)]
          : abertos
              .filter((l) => l.tipo === tipo && (Math.abs(Number(l.valor) - v) < 0.005 || (t.valorTitulo != null && Math.abs(Number(l.valor) - t.valorTitulo) < 0.005)) && dias(iso(l.vencimento), t.data) <= JANELA_DIAS)
              .sort((a, b) => dias(iso(a.vencimento), t.data) - dias(iso(b.vencimento), t.data))
              .slice(0, 3)
              .map(mapear);
        const sugerido = candidatos.find((c) => !usados.has(c.id)) ?? null;
        if (sugerido) usados.add(sugerido.id);
        return { ...t, tipo, candidatos, sugeridoId: sugerido?.id ?? null };
      });
    return { conta, banco, total: linhas.length, comSugestao: linhas.filter((l) => l.sugeridoId).length, linhas };
  }

  /** Dá baixa nas contas confirmadas, na data e valor do extrato, na conta escolhida. Cada uma de forma atômica. */
  async conciliar(dto: ConciliarDto) {
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const conta = await this.prisma.contaFinanceira.findUnique({ where: { id: dto.contaId }, select: { id: true } });
    if (!conta) throw new BadRequestException('Conta não encontrada');
    const resultado: { lancamentoId: string; ok: boolean; erro?: string }[] = [];
    for (const it of dto.itens) {
      if (it.data > hoje) { resultado.push({ lancamentoId: it.lancamentoId, ok: false, erro: 'Data no futuro' }); continue; }
      const valor = Math.abs(it.valor);
      if (!(valor > 0)) { resultado.push({ lancamentoId: it.lancamentoId, ok: false, erro: 'Valor inválido' }); continue; }
      const { count } = await this.prisma.lancamento.updateMany({
        where: { id: it.lancamentoId, status: 'aberto' },
        data: { status: 'pago', pagoEm: diaUtc(it.data), valorPago: valor, contaId: dto.contaId },
      });
      resultado.push(count ? { lancamentoId: it.lancamentoId, ok: true } : { lancamentoId: it.lancamentoId, ok: false, erro: 'Já estava baixado ou não existe' });
    }
    return { baixados: resultado.filter((r) => r.ok).length, resultado };
  }
}
