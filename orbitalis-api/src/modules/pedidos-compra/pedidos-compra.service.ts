import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ProdutosService } from '../produtos/produtos.service';
import { diaUtc, dividirValor, hojeBR, iso, r2, vencimentos } from '../financeiro/datas';

const vazioParaNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

export class ItemPedidoDto {
  @IsOptional() @Transform(vazioParaNull) @IsUUID() produtoId?: string | null;
  @IsString() @MaxLength(255) descricao!: string;
  @IsOptional() @IsString() @MaxLength(20) unidade?: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(99_999_999) quantidade!: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999) custoUnitario!: number;
}

export class SalvarPedidoDto {
  @IsOptional() @Transform(vazioParaNull) @IsUUID() fornecedorId?: string | null;
  @IsOptional() @IsIn(['cotacao', 'pedido']) status?: 'cotacao' | 'pedido';
  @IsOptional() @Transform(vazioParaNull) @IsDateString() previsaoEntrega?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) frete?: number;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ItemPedidoDto) itens?: ItemPedidoDto[];
}

export class MudarStatusPedidoDto { @IsIn(['cotacao', 'pedido', 'cancelado']) status!: 'cotacao' | 'pedido' | 'cancelado'; }

class ReceberItemDto {
  @IsUUID() itemId!: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) quantidade!: number;
  /** Custo real da nota (se diferente do combinado) */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) custoUnitario?: number;
}
class ContaPagarPedidoDto {
  @IsDateString() vencimento!: string;
  @IsOptional() @IsInt() @Min(1) @Max(60) parcelas?: number;
  @IsOptional() @IsIn(['mensal', 'quinzenal', 'semanal']) intervalo?: 'mensal' | 'quinzenal' | 'semanal';
}
export class ReceberPedidoDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ReceberItemDto) itens!: ReceberItemDto[];
  @IsOptional() @IsString() @MaxLength(60) documento?: string;
  @IsOptional() @ValidateNested() @Type(() => ContaPagarPedidoDto) contaPagar?: ContaPagarPedidoDto;
}

const INCLUDE = { fornecedor: { select: { id: true, razaoSocial: true, nomeFantasia: true } }, itens: { orderBy: { ordem: 'asc' as const } } };

@Injectable()
export class PedidosCompraService {
  constructor(private readonly prisma: PrismaService, private readonly produtos: ProdutosService) {}

  private fmt(p: Prisma.PedidoCompraGetPayload<{ include: typeof INCLUDE }>) {
    const itens = p.itens.map((i) => ({
      id: i.id, produtoId: i.produtoId, descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade),
      custoUnitario: Number(i.custoUnitario), quantidadeRecebida: Number(i.quantidadeRecebida),
    }));
    const subtotal = r2(itens.reduce((s, i) => s + i.quantidade * i.custoUnitario, 0));
    return {
      id: p.id, numero: p.numero, status: p.status, fornecedor: p.fornecedor, previsaoEntrega: p.previsaoEntrega ? iso(p.previsaoEntrega) : null,
      frete: Number(p.frete), observacoes: p.observacoes, recebidoEm: p.recebidoEm, criadoEm: p.criadoEm, itens, subtotal, total: r2(subtotal + Number(p.frete)),
    };
  }

  async listar(status?: string, q?: string) {
    const termo = q?.trim();
    const rows = await this.prisma.pedidoCompra.findMany({
      where: {
        ...(status && status !== 'todos' ? { status } : {}),
        ...(termo ? { OR: [{ fornecedor: { razaoSocial: { contains: termo, mode: 'insensitive' } } }, { fornecedor: { nomeFantasia: { contains: termo, mode: 'insensitive' } } }, ...(/^#?\d+$/.test(termo) ? [{ numero: Number(termo.replace('#', '')) }] : [])] } : {}),
      },
      orderBy: { criadoEm: 'desc' }, take: 300, include: INCLUDE,
    });
    return rows.map((p) => this.fmt(p));
  }

  async buscar(id: string) {
    const p = await this.prisma.pedidoCompra.findUnique({ where: { id }, include: INCLUDE });
    if (!p) throw new NotFoundException('Pedido não encontrado');
    return this.fmt(p);
  }

  private async validarItens(itens: ItemPedidoDto[]) {
    const ids = [...new Set(itens.map((i) => i.produtoId).filter((x): x is string => !!x))];
    if (ids.length && (await this.prisma.produto.count({ where: { id: { in: ids }, deletedAt: null } })) !== ids.length) throw new NotFoundException('Produto não encontrado');
  }

  private itensData(itens: ItemPedidoDto[]) {
    return itens.map((i, ordem) => ({ produtoId: i.produtoId ?? null, descricao: i.descricao.trim(), unidade: i.unidade?.trim() || 'un', quantidade: i.quantidade, custoUnitario: i.custoUnitario, ordem }));
  }

  async criar(dto: SalvarPedidoDto, usuarioId: string | null) {
    if (!dto.itens?.length) throw new BadRequestException('Adicione ao menos um item');
    await this.validarItens(dto.itens);
    if (dto.status === 'pedido' && !dto.fornecedorId) throw new BadRequestException('Escolha o fornecedor para fazer o pedido');
    const p = await this.prisma.pedidoCompra.create({
      data: {
        fornecedorId: dto.fornecedorId ?? null, status: dto.status ?? 'cotacao', previsaoEntrega: dto.previsaoEntrega ? diaUtc(dto.previsaoEntrega) : null,
        frete: dto.frete ?? 0, observacoes: dto.observacoes?.trim() || null, criadoPorId: usuarioId, itens: { create: this.itensData(dto.itens) },
      },
      include: INCLUDE,
    });
    return this.fmt(p);
  }

  async atualizar(id: string, dto: SalvarPedidoDto) {
    const atual = await this.prisma.pedidoCompra.findUnique({ where: { id } });
    if (!atual) throw new NotFoundException('Pedido não encontrado');
    if (!['cotacao', 'pedido'].includes(atual.status)) throw new BadRequestException('Pedido já recebido ou cancelado não pode ser editado');
    if (dto.itens) {
      if (atual.status === 'pedido' && (await this.prisma.pedidoCompraItem.count({ where: { pedidoId: id, quantidadeRecebida: { gt: 0 } } })) > 0) throw new BadRequestException('Já houve recebimento: os itens não podem ser trocados');
      await this.validarItens(dto.itens);
    }
    const p = await this.prisma.pedidoCompra.update({
      where: { id },
      data: {
        ...(dto.fornecedorId !== undefined ? { fornecedorId: dto.fornecedorId } : {}),
        ...(dto.previsaoEntrega !== undefined ? { previsaoEntrega: dto.previsaoEntrega ? diaUtc(dto.previsaoEntrega) : null } : {}),
        ...(dto.frete !== undefined ? { frete: dto.frete } : {}),
        ...(dto.observacoes !== undefined ? { observacoes: dto.observacoes.trim() || null } : {}),
        ...(dto.itens ? { itens: { deleteMany: {}, create: this.itensData(dto.itens) } } : {}),
      },
      include: INCLUDE,
    });
    return this.fmt(p);
  }

  async mudarStatus(id: string, status: 'cotacao' | 'pedido' | 'cancelado') {
    const p = await this.prisma.pedidoCompra.findUnique({ where: { id }, include: { itens: true } });
    if (!p) throw new NotFoundException('Pedido não encontrado');
    if (['recebido'].includes(p.status)) throw new BadRequestException('Pedido já recebido');
    if (status === 'pedido' && !p.fornecedorId) throw new BadRequestException('Escolha o fornecedor para fazer o pedido');
    if (status !== 'cancelado' && p.status === 'cancelado') { /* reabrir */ }
    if (status === 'cotacao' && p.itens.some((i) => Number(i.quantidadeRecebida) > 0)) throw new BadRequestException('Já houve recebimento: não dá para voltar para cotação');
    if (status === 'cancelado' && p.itens.some((i) => Number(i.quantidadeRecebida) > 0)) throw new BadRequestException('Já houve recebimento parcial: o que entrou no estoque continua. Receba o restante ou ajuste o estoque.');
    await this.prisma.pedidoCompra.update({ where: { id }, data: { status } });
    return this.buscar(id);
  }

  async excluir(id: string) {
    const p = await this.prisma.pedidoCompra.findUnique({ where: { id }, include: { itens: true } });
    if (!p) throw new NotFoundException('Pedido não encontrado');
    if (p.itens.some((i) => Number(i.quantidadeRecebida) > 0)) throw new BadRequestException('Pedido com recebimento não pode ser excluído');
    await this.prisma.pedidoCompra.delete({ where: { id } });
    return { ok: true };
  }

  /** Cópia como cotação (para pedir o mesmo a outro fornecedor). */
  async duplicar(id: string, usuarioId: string | null) {
    const p = await this.prisma.pedidoCompra.findUnique({ where: { id }, include: { itens: true } });
    if (!p) throw new NotFoundException('Pedido não encontrado');
    const novo = await this.prisma.pedidoCompra.create({
      data: {
        status: 'cotacao', frete: p.frete, observacoes: p.observacoes, criadoPorId: usuarioId,
        itens: { create: p.itens.map((i, ordem) => ({ produtoId: i.produtoId, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, custoUnitario: i.custoUnitario, ordem })) },
      },
      include: INCLUDE,
    });
    return this.fmt(novo);
  }

  /** Recebimento total ou parcial: entra no estoque (custo médio atualizado) e, se pedido, gera a conta a pagar do que chegou. */
  async receber(id: string, dto: ReceberPedidoDto, usuarioId: string | null) {
    const pre = await this.prisma.pedidoCompra.findUnique({ where: { id }, include: { itens: true } });
    if (!pre) throw new NotFoundException('Pedido não encontrado');
    if (!['pedido', 'parcial'].includes(pre.status)) throw new BadRequestException(pre.status === 'cotacao' ? 'Transforme a cotação em pedido antes de receber' : 'Este pedido não está aguardando recebimento');

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'pc:' + id}))`;
      const p = await tx.pedidoCompra.findUniqueOrThrow({ where: { id }, include: { itens: true } });
      if (!['pedido', 'parcial'].includes(p.status)) throw new BadRequestException('Este pedido já foi recebido ou alterado por outra pessoa. Atualize a tela.');
      const rotulo = `Pedido #${String(p.numero).padStart(4, '0')}`;
      const documento = dto.documento?.trim() || rotulo;
      const visto = new Set<string>();
      let valorRecebido = 0;
      for (const r of dto.itens) {
        if (visto.has(r.itemId)) throw new BadRequestException('Item repetido');
        visto.add(r.itemId);
        const item = p.itens.find((i) => i.id === r.itemId);
        if (!item) throw new BadRequestException('Item não pertence a este pedido');
        const pendente = Number(item.quantidade) - Number(item.quantidadeRecebida);
        if (r.quantidade > pendente + 0.0005) throw new BadRequestException(`"${item.descricao}": faltam receber só ${Math.round(pendente * 1000) / 1000} ${item.unidade}`);
        const custo = r.custoUnitario ?? Number(item.custoUnitario);
        valorRecebido += r.quantidade * custo;
        if (item.produtoId) {
          const prod = await tx.produto.findFirst({ where: { id: item.produtoId, deletedAt: null }, select: { controlaEstoque: true } });
          if (prod?.controlaEstoque) {
            await this.produtos.aplicarMovimentoTx(tx, item.produtoId, { tipo: 'entrada', quantidade: r.quantidade, custoUnitario: custo, fornecedorId: p.fornecedorId ?? undefined, documento, observacao: `Recebimento do ${rotulo}` }, 'compra', usuarioId);
          }
        }
        await tx.pedidoCompraItem.update({ where: { id: item.id }, data: { quantidadeRecebida: { increment: r.quantidade }, ...(r.custoUnitario !== undefined ? { custoUnitario: r.custoUnitario } : {}) } });
      }
      const depois = await tx.pedidoCompraItem.findMany({ where: { pedidoId: id } });
      const completo = depois.every((i) => Number(i.quantidadeRecebida) >= Number(i.quantidade) - 0.0005);
      await tx.pedidoCompra.update({ where: { id }, data: { status: completo ? 'recebido' : 'parcial', recebidoEm: completo ? new Date() : null } });

      if (dto.contaPagar) {
        const valorPedido = p.itens.reduce((s, i) => s + Number(i.quantidade) * Number(i.custoUnitario), 0);
        const freteParte = valorPedido > 0 ? Number(p.frete) * Math.min(1, valorRecebido / valorPedido) : 0;
        const total = r2(valorRecebido + freteParte);
        if (!(total > 0)) throw new BadRequestException('Valor recebido é zero: não há o que lançar a pagar');
        const n = dto.contaPagar.parcelas ?? 1;
        const valores = dividirValor(total, n);
        const datas = vencimentos(dto.contaPagar.vencimento.slice(0, 10), n, dto.contaPagar.intervalo);
        const cat = await tx.categoriaFinanceira.findFirst({ where: { tipo: 'despesa', nome: 'Compra de materiais' }, select: { id: true } });
        const grupoId = n > 1 ? randomUUID() : null;
        const base = `Compra — ${rotulo}${documento !== rotulo ? ` (NF ${documento})` : ''}`;
        for (let i = 0; i < n; i++) {
          await tx.lancamento.create({
            data: {
              tipo: 'pagar', descricao: n > 1 ? `${base} (${i + 1}/${n})` : base, valor: valores[i], vencimento: diaUtc(datas[i]), fornecedorId: p.fornecedorId, documento,
              categoriaId: cat?.id ?? null, grupoId, parcela: n > 1 ? i + 1 : null, totalParcelas: n > 1 ? n : null, criadoPorId: usuarioId,
            },
          });
        }
      }
    });
    return this.buscar(id);
  }
}
