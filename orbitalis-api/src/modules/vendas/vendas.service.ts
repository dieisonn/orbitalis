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
  /** Relatório de vendas do período (só vendas ativas, descontadas as devoluções). Só leitura. */
  async relatorio(de?: string, ate?: string) {
    const fim = new Date(`${ate ?? new Date().toISOString().slice(0, 10)}T23:59:59.999Z`);
    const ini = new Date(`${de ?? new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10)}T00:00:00.000Z`);
    if (Number.isNaN(ini.getTime()) || Number.isNaN(fim.getTime())) throw new BadRequestException('Período inválido');
    const vendas = await this.prisma.venda.findMany({
      where: { status: 'ativa', criadoEm: { gte: ini, lte: fim } },
      select: { id: true, total: true, criadoEm: true, cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } }, devolucoes: { select: { total: true } } },
      take: 20000,
    });
    const n = (v: unknown) => Number(v ?? 0);
    const liquido = (v: (typeof vendas)[number]) => n(v.total) - v.devolucoes.reduce((t, d) => t + n(d.total), 0);
    const porMes = new Map<string, { vendas: number; total: number }>();
    const porCliente = new Map<string, { id: string; nome: string; vendas: number; total: number }>();
    let total = 0;
    let devolvido = 0;
    for (const v of vendas) {
      const liq = liquido(v);
      total += liq;
      devolvido += v.devolucoes.reduce((t, d) => t + n(d.total), 0);
      const mes = v.criadoEm.toISOString().slice(0, 7);
      const m = porMes.get(mes) ?? { vendas: 0, total: 0 };
      m.vendas++; m.total += liq; porMes.set(mes, m);
      const c = porCliente.get(v.cliente.id) ?? { id: v.cliente.id, nome: v.cliente.nomeFantasia ?? v.cliente.razaoSocial, vendas: 0, total: 0 };
      c.vendas++; c.total += liq; porCliente.set(v.cliente.id, c);
    }
    const r2 = (x: number) => Math.round(x * 100) / 100;
    return {
      de: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10),
      quantidade: vendas.length, total: r2(total), devolvido: r2(devolvido), ticketMedio: vendas.length ? r2(total / vendas.length) : 0,
      porMes: [...porMes.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([mes, x]) => ({ mes, vendas: x.vendas, total: r2(x.total) })),
      topClientes: [...porCliente.values()].sort((a, b) => b.total - a.total).slice(0, 10).map((c) => ({ ...c, total: r2(c.total) })),
    };
  }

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
    // Na venda a data de pagamento é obrigatória (no orçamento pode ficar em aberto); confere antes de criar qualquer coisa
    if (dto.parcelas?.some((p) => !p.vencimento)) throw new BadRequestException('Informe a data de pagamento da venda.');
    const orc = await this.orcamentos.criar({ ...dto, geraOs: dto.geraOs ?? false }, usuarioId);
    const ap = await this.orcamentos.alterarStatus(orc.id, 'aprovado', usuarioId);
    const venda = await this.prisma.venda.findFirst({ where: { orcamentoId: orc.id }, select: { id: true } });
    if (!venda) throw new BadRequestException('A venda não foi criada');
    return { vendaId: venda.id, orcamentoId: orc.id, avisos: ap.avisos ?? [] };
  }
}
