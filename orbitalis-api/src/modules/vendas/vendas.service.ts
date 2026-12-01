import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getTenantId } from '../../common/tenant.context';
import { PrismaService } from '../../prisma/prisma.service';
import { OrcamentosService } from '../orcamentos/orcamentos.service';
import { CreateOrcamentoDto } from '../orcamentos/dto/create-orcamento.dto';

@Injectable()
export class VendasService {
  constructor(private readonly prisma: PrismaService, private readonly orcamentos: OrcamentosService) {}

  /** Lista as vendas (mais recentes primeiro) com cliente, orçamento de origem e quantas notas já saíram. */
  async listar(q?: string, status?: string) {
    const termo = q?.trim();
    const vendas = await this.prisma.venda.findMany({
      where: {
        ...(status === 'ativa' || status === 'cancelada' ? { status } : {}),
        ...(termo ? {
          OR: [
            { titulo: { contains: termo, mode: 'insensitive' } },
            { cliente: { razaoSocial: { contains: termo, mode: 'insensitive' } } },
            { cliente: { nomeFantasia: { contains: termo, mode: 'insensitive' } } },
            ...(/^\d+$/.test(termo) ? [{ numero: Number(termo) }] : []),
          ],
        } : {}),
      },
      orderBy: { criadoEm: 'desc' },
      take: 500,
      include: {
        cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
        orcamento: { select: { id: true, numero: true } },
      },
    });
    const orcIds = vendas.map((v) => v.orcamentoId).filter((x): x is string => !!x);
    const notas = orcIds.length
      ? await this.prisma.notaFiscalServico.groupBy({ by: ['orcamentoId', 'status'], where: { orcamentoId: { in: orcIds } }, _count: { _all: true } })
      : [];
    return vendas.map((v) => {
      const dela = notas.filter((n) => n.orcamentoId === v.orcamentoId);
      return {
        id: v.id, numero: v.numero, status: v.status, titulo: v.titulo, total: Number(v.total), criadoEm: v.criadoEm,
        cliente: v.cliente, orcamento: v.orcamento,
        notasAutorizadas: dela.filter((n) => n.status === 'autorizada').reduce((t, n) => t + n._count._all, 0),
        notasTotal: dela.reduce((t, n) => t + n._count._all, 0),
      };
    });
  }

  async buscar(id: string) {
    const v = await this.prisma.venda.findUnique({
      where: { id },
      include: {
        cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
        orcamento: { select: { id: true, numero: true, tokenPublico: true } },
      },
    });
    if (!v) throw new NotFoundException('Venda não encontrada');
    return { ...v, total: Number(v.total) };
  }

  /** Altera o número da venda (ex.: vindo de outro sistema). Não pode repetir; a contagem passa a seguir dele. */
  async alterarNumero(id: string, numero: number) {
    const v = await this.prisma.venda.findUnique({ where: { id }, select: { id: true } });
    if (!v) throw new NotFoundException('Venda não encontrada');
    const dup = await this.prisma.venda.findFirst({ where: { numero, NOT: { id } }, select: { id: true } });
    if (dup) throw new ConflictException(`Já existe a venda nº ${numero}`);
    const empresaId = getTenantId();
    if (!empresaId) throw new BadRequestException('Empresa não identificada');
    await this.prisma.venda.update({ where: { id }, data: { numero } });
    // o próximo número nunca pode cair em um já usado
    await this.prisma.$executeRaw(Prisma.sql`
      INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${empresaId}::uuid, 'venda', ${numero})
      ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = GREATEST(contadores_empresa.valor, ${numero})`);
    return this.buscar(id);
  }

  /**
   * Venda direta (balcão): cria o orçamento já aprovado, sem O.S. (a menos que peça). A venda, a baixa de estoque e o
   * financeiro seguem exatamente o mesmo caminho de um orçamento aprovado, então nada do fluxo atual muda.
   */
  async criarDireta(dto: CreateOrcamentoDto, usuarioId: string) {
    const orc = await this.orcamentos.criar({ ...dto, geraOs: dto.geraOs ?? false }, usuarioId);
    const ap = await this.orcamentos.alterarStatus(orc.id, 'aprovado', usuarioId);
    const venda = await this.prisma.venda.findFirst({ where: { orcamentoId: orc.id }, select: { id: true } });
    if (!venda) throw new BadRequestException('A venda não foi criada');
    return { vendaId: venda.id, orcamentoId: orc.id, avisos: ap.avisos ?? [] };
  }
}
