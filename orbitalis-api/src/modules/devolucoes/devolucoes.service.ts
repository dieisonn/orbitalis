import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsArray, IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested, ArrayMinSize } from 'class-validator';
import { Type } from 'class-transformer';
import { PrismaService } from '../../prisma/prisma.service';
import { ProdutosService } from '../produtos/produtos.service';
import { calcularTotais } from '../orcamentos/orcamento-totais';
import { diaUtc, hojeBR, iso, r2 } from '../financeiro/datas';

export class ItemDevolucaoDto {
  @IsUUID() orcamentoItemId!: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) quantidade!: number;
  /** Devolver ao estoque (produto em bom estado)? */
  @IsBoolean() voltaEstoque!: boolean;
}

export class CreateDevolucaoDto {
  @IsUUID() vendaId!: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ItemDevolucaoDto) itens!: ItemDevolucaoDto[];
  @IsOptional() @IsDateString() data?: string;
  @IsOptional() @IsString() @MaxLength(255) motivo?: string;
  @IsOptional() @IsIn(['nenhuma', 'reembolso']) acaoFinanceira?: 'nenhuma' | 'reembolso';
  /** Vencimento do reembolso (padrão: hoje) */
  @IsOptional() @IsDateString() vencimentoReembolso?: string;
}

@Injectable()
export class DevolucoesService {
  constructor(private readonly prisma: PrismaService, private readonly produtos: ProdutosService) {}

  /** Itens da venda com quanto já foi devolvido e quanto ainda pode ser. Valor já com o desconto proporcional do orçamento. */
  async itensDaVenda(vendaId: string) {
    const venda = await this.prisma.venda.findUnique({
      where: { id: vendaId },
      include: { orcamento: { include: { itens: { orderBy: { ordem: 'asc' } } } }, cliente: { select: { razaoSocial: true, nomeFantasia: true } } },
    });
    if (!venda) throw new NotFoundException('Venda não encontrada');
    const orc = venda.orcamento;
    if (!orc) return { venda: this.resumoVenda(venda), itens: [] };
    const t = calcularTotais(orc.itens, orc.descontoTipo, orc.desconto, orc.frete);
    const fator = t.subtotal > 0 ? (t.subtotal - t.descontoValor) / t.subtotal : 1;
    const devolvidos = await this.prisma.devolucaoItem.groupBy({
      by: ['orcamentoItemId'], where: { orcamentoItemId: { in: orc.itens.map((i) => i.id) } }, _sum: { quantidade: true },
    });
    const produtoIds = orc.itens.map((i) => i.produtoId).filter((x): x is string => !!x);
    const controla = new Set((await this.prisma.produto.findMany({ where: { id: { in: produtoIds }, controlaEstoque: true }, select: { id: true } })).map((p) => p.id));
    const itens = orc.itens.map((i) => {
      const dev = Number(devolvidos.find((d) => d.orcamentoItemId === i.id)?._sum.quantidade ?? 0);
      const qtd = Number(i.quantidade);
      return {
        id: i.id, descricao: i.descricao, unidade: i.unidade, categoria: i.categoria, produtoId: i.produtoId,
        quantidade: qtd, devolvido: dev, disponivel: Math.max(0, Math.round((qtd - dev) * 1000) / 1000),
        valorUnitario: r2(Number(i.precoUnitario) * fator),
        controlaEstoque: !!i.produtoId && controla.has(i.produtoId), estoqueBaixado: Number(i.estoqueBaixado),
      };
    });
    return { venda: this.resumoVenda(venda), itens };
  }

  private resumoVenda(v: { id: string; numero: number; status: string; titulo: string; total: unknown; cliente: { razaoSocial: string; nomeFantasia: string | null } }) {
    return { id: v.id, numero: v.numero, status: v.status, titulo: v.titulo, total: Number(v.total), cliente: v.cliente.nomeFantasia ?? v.cliente.razaoSocial };
  }

  async criar(dto: CreateDevolucaoDto, usuarioId: string | null) {
    const data = dto.data?.slice(0, 10) ?? hojeBR();
    if (data > hojeBR()) throw new BadRequestException('A data da devolução não pode ser no futuro');
    const { venda, itens: disponiveis } = await this.itensDaVenda(dto.vendaId);
    if (venda.status !== 'ativa') throw new BadRequestException('Só é possível devolver itens de uma venda ativa');
    const vistos = new Set<string>();
    const linhas = dto.itens.map((it) => {
      if (vistos.has(it.orcamentoItemId)) throw new BadRequestException('Item repetido na devolução');
      vistos.add(it.orcamentoItemId);
      const base = disponiveis.find((d) => d.id === it.orcamentoItemId);
      if (!base) throw new BadRequestException('Item não pertence a esta venda');
      if (it.quantidade > base.disponivel + 0.0005) throw new BadRequestException(`"${base.descricao}": só dá para devolver ${base.disponivel} ${base.unidade}`);
      return { ...it, base };
    });
    const total = r2(linhas.reduce((s, l) => s + l.quantidade * l.base.valorUnitario, 0));
    const reembolso = dto.acaoFinanceira === 'reembolso';
    if (reembolso && !(total > 0)) throw new BadRequestException('Devolução sem valor: não há o que reembolsar');
    const orcamentoId = (await this.prisma.venda.findUniqueOrThrow({ where: { id: dto.vendaId }, select: { orcamentoId: true } })).orcamentoId;

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'devolucao:' + dto.vendaId}))`;
      const dev = await tx.devolucaoVenda.create({
        data: {
          vendaId: dto.vendaId, data: diaUtc(data), motivo: dto.motivo?.trim() || null, total, acaoFinanceira: reembolso ? 'reembolso' : 'nenhuma', criadoPorId: usuarioId,
          itens: {
            create: linhas.map((l) => ({
              orcamentoItemId: l.orcamentoItemId, produtoId: l.base.produtoId, descricao: l.base.descricao, unidade: l.base.unidade,
              quantidade: l.quantidade, valorUnitario: l.base.valorUnitario, voltaEstoque: l.voltaEstoque,
            })),
          },
        },
      });
      const rotulo = `Devolução #${String(dev.numero).padStart(4, '0')}`;
      for (const l of linhas) {
        // volta ao estoque só o que de fato saiu (a baixa pode ter faltado saldo na aprovação)
        const q = Math.min(l.quantidade, l.base.estoqueBaixado);
        if (!l.voltaEstoque || !l.base.produtoId || !l.base.controlaEstoque || !(q > 0)) continue;
        await this.produtos.aplicarMovimentoTx(
          tx, l.base.produtoId, { tipo: 'entrada', quantidade: q, documento: rotulo, observacao: `${rotulo} — venda #${String(venda.numero).padStart(4, '0')}` },
          'devolucao', usuarioId, orcamentoId ? { orcamentoId } : undefined,
        );
        await tx.orcamentoItem.update({ where: { id: l.orcamentoItemId }, data: { estoqueBaixado: { decrement: q }, estoqueDevolvido: { increment: q } } });
      }
      let lancamentoId: string | null = null;
      if (reembolso) {
        const cat = await tx.categoriaFinanceira.findFirst({ where: { tipo: 'despesa', nome: 'Outras despesas' }, select: { id: true } });
        const lanc = await tx.lancamento.create({
          data: {
            tipo: 'pagar', descricao: `Reembolso — ${rotulo} (venda #${String(venda.numero).padStart(4, '0')}, ${venda.cliente})`.slice(0, 250), valor: total,
            vencimento: diaUtc((dto.vencimentoReembolso ?? data).slice(0, 10)), categoriaId: cat?.id ?? null, documento: rotulo, criadoPorId: usuarioId,
          },
        });
        lancamentoId = lanc.id;
        await tx.devolucaoVenda.update({ where: { id: dev.id }, data: { lancamentoId } });
      }
      return { id: dev.id, numero: dev.numero, total, lancamentoId };
    });
  }

  async listar(vendaId?: string) {
    const itens = await this.prisma.devolucaoVenda.findMany({
      where: vendaId ? { vendaId } : {}, orderBy: { criadoEm: 'desc' }, take: 300,
      include: { itens: true, venda: { select: { id: true, numero: true, titulo: true, cliente: { select: { razaoSocial: true, nomeFantasia: true } } } } },
    });
    return itens.map((d) => ({
      id: d.id, numero: d.numero, data: iso(d.data), motivo: d.motivo, total: Number(d.total), acaoFinanceira: d.acaoFinanceira, lancamentoId: d.lancamentoId,
      venda: { id: d.venda.id, numero: d.venda.numero, titulo: d.venda.titulo, cliente: d.venda.cliente.nomeFantasia ?? d.venda.cliente.razaoSocial },
      itens: d.itens.map((i) => ({ id: i.id, descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), voltaEstoque: i.voltaEstoque })),
    }));
  }
}
