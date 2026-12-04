import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { montarOrdem } from '../../common/ordenacao';
import { calcularTotais } from '../orcamentos/orcamento-totais';
import { diaUtc, dividirValor, hojeBR, iso, r2, somarMeses, vencimentos } from './datas';
import {
  BaixaDto, CategoriaDto, CentroCustoDto, ContaDto, CreateLancamentoDto, GerarReceberDto, TransferenciaDto, UpdateLancamentoDto,
} from './dto/financeiro.dto';

const CATEGORIAS_PADRAO: { nome: string; tipo: 'receita' | 'despesa'; grupoDre: string }[] = [
  { nome: 'Serviços', tipo: 'receita', grupoDre: 'receita_bruta' }, { nome: 'Peças e produtos', tipo: 'receita', grupoDre: 'receita_bruta' },
  { nome: 'Contratos e manutenção preventiva', tipo: 'receita', grupoDre: 'receita_bruta' }, { nome: 'Outras receitas', tipo: 'receita', grupoDre: 'outras_receitas' },
  { nome: 'Compra de materiais', tipo: 'despesa', grupoDre: 'custo' }, { nome: 'Combustível', tipo: 'despesa', grupoDre: 'despesa_operacional' },
  { nome: 'Salários e encargos', tipo: 'despesa', grupoDre: 'despesa_operacional' }, { nome: 'Impostos', tipo: 'despesa', grupoDre: 'deducoes' },
  { nome: 'Aluguel e contas fixas', tipo: 'despesa', grupoDre: 'despesa_operacional' }, { nome: 'Ferramentas e equipamentos', tipo: 'despesa', grupoDre: 'despesa_operacional' },
  { nome: 'Terceirizados', tipo: 'despesa', grupoDre: 'custo' }, { nome: 'Outras despesas', tipo: 'despesa', grupoDre: 'despesa_operacional' },
];

const INCLUDE_LANC = {
  conta: { select: { id: true, nome: true } },
  categoria: { select: { id: true, nome: true } },
  centroCusto: { select: { id: true, nome: true } },
  cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
  fornecedor: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
  orcamento: { select: { id: true, numero: true, titulo: true } },
} as const;

type FiltroLancamentos = {
  tipo?: string; status?: string; q?: string; de?: string; ate?: string; contaId?: string; categoriaId?: string; centroCustoId?: string; filialId?: string; formaPagamento?: string
  clienteId?: string; fornecedorId?: string; orcamentoId?: string; pagina?: number; limite?: number; ordem?: string; dir?: string
};

const ORDENS = {
  vencimento: (d: 'asc' | 'desc') => ({ vencimento: d }),
  descricao: (d: 'asc' | 'desc') => ({ descricao: d }),
  valor: (d: 'asc' | 'desc') => ({ valor: d }),
  numero: (d: 'asc' | 'desc') => ({ numero: d }),
  status: (d: 'asc' | 'desc') => ({ status: d }),
  pagoEm: (d: 'asc' | 'desc') => ({ pagoEm: d }),
  pessoa: (d: 'asc' | 'desc') => ({ cliente: { razaoSocial: d } }),
};

@Injectable()
export class FinanceiroService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Formatação ───────────────────────────────────────────────────────────
  private fmt<T extends { valor: Prisma.Decimal; valorPago: Prisma.Decimal | null; vencimento: Date; pagoEm: Date | null; status: string }>(l: T) {
    const vencimento = iso(l.vencimento);
    return {
      ...l,
      valor: Number(l.valor),
      valorPago: l.valorPago == null ? null : Number(l.valorPago),
      vencimento,
      pagoEm: l.pagoEm ? iso(l.pagoEm) : null,
      situacao: l.status === 'aberto' && vencimento < hojeBR() ? 'atrasado' : l.status,
    };
  }

  // ─── Contas ───────────────────────────────────────────────────────────────
  /** Conta usada quando a baixa não informa uma: a primeira ativa (cria "Caixa" se a empresa ainda não tem nenhuma). */
  async contaPadrao() {
    const existente = await this.prisma.contaFinanceira.findFirst({ where: { ativa: true }, orderBy: { criadoEm: 'asc' } });
    if (existente) return existente;
    return this.prisma.contaFinanceira.create({ data: { nome: 'Caixa', tipo: 'caixa' } });
  }

  async listarContas() {
    await this.contaPadrao();
    const [contas, pagos, saidas, entradas] = await Promise.all([
      this.prisma.contaFinanceira.findMany({ orderBy: [{ ativa: 'desc' }, { criadoEm: 'asc' }] }),
      this.prisma.lancamento.groupBy({ by: ['contaId', 'tipo'], where: { status: 'pago' }, _sum: { valorPago: true } }),
      this.prisma.transferenciaConta.groupBy({ by: ['contaOrigemId'], _sum: { valor: true } }),
      this.prisma.transferenciaConta.groupBy({ by: ['contaDestinoId'], _sum: { valor: true } }),
    ]);
    return contas.map((c) => {
      const mov = (tipo: string) => Number(pagos.find((p) => p.contaId === c.id && p.tipo === tipo)?._sum.valorPago ?? 0);
      const saiu = Number(saidas.find((t) => t.contaOrigemId === c.id)?._sum.valor ?? 0);
      const entrou = Number(entradas.find((t) => t.contaDestinoId === c.id)?._sum.valor ?? 0);
      return { ...c, saldoInicial: Number(c.saldoInicial), saldoAtual: r2(Number(c.saldoInicial) + mov('receber') - mov('pagar') + entrou - saiu) };
    });
  }

  async criarConta(dto: ContaDto) {
    if (!dto.nome?.trim()) throw new BadRequestException('Informe o nome da conta');
    return this.prisma.contaFinanceira.create({ data: { nome: dto.nome.trim(), tipo: dto.tipo ?? 'banco', saldoInicial: dto.saldoInicial ?? 0 } });
  }

  async atualizarConta(id: string, dto: ContaDto) {
    const c = await this.prisma.contaFinanceira.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Conta não encontrada');
    if (dto.ativa === false) {
      const outras = await this.prisma.contaFinanceira.count({ where: { ativa: true, id: { not: id } } });
      if (outras === 0) throw new BadRequestException('A empresa precisa ter ao menos uma conta ativa');
    }
    return this.prisma.contaFinanceira.update({
      where: { id },
      data: { ...(dto.nome ? { nome: dto.nome.trim() } : {}), ...(dto.tipo ? { tipo: dto.tipo } : {}), ...(dto.saldoInicial !== undefined ? { saldoInicial: dto.saldoInicial } : {}), ...(dto.ativa !== undefined ? { ativa: dto.ativa } : {}) },
    });
  }

  // ─── Categorias ───────────────────────────────────────────────────────────
  async listarCategorias(tipo?: string) {
    if ((await this.prisma.categoriaFinanceira.count()) === 0) {
      await this.prisma.categoriaFinanceira.createMany({ data: CATEGORIAS_PADRAO.map((c) => ({ ...c, empresaId: undefined })), skipDuplicates: true }).catch(() => null);
    }
    return this.prisma.categoriaFinanceira.findMany({
      where: tipo === 'receita' || tipo === 'despesa' ? { tipo } : {},
      orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
    });
  }

  async criarCategoria(dto: CategoriaDto) {
    if (!dto.nome?.trim() || !dto.tipo) throw new BadRequestException('Informe nome e tipo (receita ou despesa)');
    const ja = await this.prisma.categoriaFinanceira.findFirst({ where: { tipo: dto.tipo, nome: { equals: dto.nome.trim(), mode: 'insensitive' } } });
    if (ja) throw new BadRequestException('Já existe uma categoria com esse nome');
    await this.validarPai(dto.parentId, dto.tipo);
    return this.prisma.categoriaFinanceira.create({ data: { nome: dto.nome.trim(), tipo: dto.tipo, parentId: dto.parentId ?? null, grupoDre: dto.grupoDre ?? null } });
  }

  /** Plano de contas em 2 níveis: a mãe é do mesmo tipo e não tem mãe. */
  private async validarPai(parentId: string | null | undefined, tipo: string, selfId?: string) {
    if (!parentId) return;
    if (parentId === selfId) throw new BadRequestException('Uma categoria não pode ser mãe dela mesma');
    const pai = await this.prisma.categoriaFinanceira.findUnique({ where: { id: parentId } });
    if (!pai) throw new NotFoundException('Categoria-mãe não encontrada');
    if (pai.tipo !== tipo) throw new BadRequestException('A categoria-mãe precisa ser do mesmo tipo (receita ou despesa)');
    if (pai.parentId) throw new BadRequestException('O plano de contas tem 2 níveis: escolha uma categoria de topo como mãe');
    if (selfId && (await this.prisma.categoriaFinanceira.count({ where: { parentId: selfId } })) > 0)
      throw new BadRequestException('Esta categoria já tem subcategorias: não pode virar subcategoria');
  }

  async atualizarCategoria(id: string, dto: CategoriaDto) {
    const c = await this.prisma.categoriaFinanceira.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Categoria não encontrada');
    if (dto.parentId !== undefined) await this.validarPai(dto.parentId, c.tipo, id);
    return this.prisma.categoriaFinanceira.update({
      where: { id },
      data: {
        ...(dto.nome ? { nome: dto.nome.trim() } : {}), ...(dto.ativa !== undefined ? { ativa: dto.ativa } : {}),
        ...(dto.parentId !== undefined ? { parentId: dto.parentId } : {}), ...(dto.grupoDre !== undefined ? { grupoDre: dto.grupoDre } : {}),
      },
    });
  }

  // ─── Lançamentos ──────────────────────────────────────────────────────────
  private where(f: FiltroLancamentos): Prisma.LancamentoWhereInput {
    const hoje = diaUtc(hojeBR());
    const and: Prisma.LancamentoWhereInput[] = [];
    if (f.tipo === 'receber' || f.tipo === 'pagar') and.push({ tipo: f.tipo });
    if (f.status === 'atrasado') and.push({ status: 'aberto', vencimento: { lt: hoje } });
    else if (f.status === 'aberto') and.push({ status: 'aberto' });
    else if (f.status === 'pago' || f.status === 'cancelado') and.push({ status: f.status });
    else if (f.status !== 'todos') and.push({ status: { not: 'cancelado' } });
    // período: pelo vencimento (pelo pagamento para lançamentos pagos)
    if (f.de || f.ate) {
      const faixa = { ...(f.de ? { gte: diaUtc(f.de) } : {}), ...(f.ate ? { lte: diaUtc(f.ate) } : {}) };
      and.push(f.status === 'pago' ? { pagoEm: faixa } : { vencimento: faixa });
    }
    if (f.contaId) and.push({ contaId: f.contaId });
    if (f.categoriaId) and.push({ categoriaId: f.categoriaId });
    if (f.centroCustoId) and.push({ centroCustoId: f.centroCustoId });
    if (f.filialId) and.push({ filialId: f.filialId });
    if (f.formaPagamento) and.push({ formaPagamento: f.formaPagamento });
    if (f.clienteId) and.push({ clienteId: f.clienteId });
    if (f.fornecedorId) and.push({ fornecedorId: f.fornecedorId });
    if (f.orcamentoId) and.push({ orcamentoId: f.orcamentoId });
    const q = f.q?.trim();
    if (q) {
      const num = /^#?\d+$/.test(q) ? Number(q.replace('#', '')) : null;
      and.push({
        OR: [
          { descricao: { contains: q, mode: 'insensitive' } }, { documento: { contains: q, mode: 'insensitive' } },
          { cliente: { razaoSocial: { contains: q, mode: 'insensitive' } } }, { cliente: { nomeFantasia: { contains: q, mode: 'insensitive' } } },
          { fornecedor: { razaoSocial: { contains: q, mode: 'insensitive' } } }, { fornecedor: { nomeFantasia: { contains: q, mode: 'insensitive' } } },
          ...(num != null ? [{ numero: num }] : []),
        ],
      });
    }
    return { AND: and };
  }

  async listar(f: FiltroLancamentos) {
    const limite = Math.min(Math.max(Math.floor(f.limite ?? 50) || 50, 10), 200);
    const pagina = Math.max(Math.floor(f.pagina ?? 1) || 1, 1);
    const where = this.where(f);
    const orderBy = montarOrdem(ORDENS, { ordem: f.status === 'pago' ? 'pagoEm' : 'vencimento', dir: f.status === 'pago' ? 'desc' : 'asc' }, f.ordem, f.dir) as Prisma.LancamentoOrderByWithRelationInput[];
    const [total, soma, itens] = await Promise.all([
      this.prisma.lancamento.count({ where }),
      this.prisma.lancamento.aggregate({ where, _sum: { valor: true } }),
      this.prisma.lancamento.findMany({ where, orderBy, skip: (pagina - 1) * limite, take: limite, include: INCLUDE_LANC }),
    ]);
    return { itens: itens.map((l) => this.fmt(l)), total, somaValor: Number(soma._sum.valor ?? 0), pagina, limite };
  }

  async buscar(id: string) {
    const l = await this.prisma.lancamento.findUnique({ where: { id }, include: INCLUDE_LANC });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    return this.fmt(l);
  }

  async criar(dto: CreateLancamentoDto, usuarioId: string | null) {
    const n = dto.parcelas ?? 1;
    if (dto.baixa && n > 1) throw new BadRequestException('Lançamento já baixado não pode ser parcelado');
    if (dto.tipo === 'receber' && dto.fornecedorId) throw new BadRequestException('Conta a receber não tem fornecedor');
    if (dto.tipo === 'pagar' && dto.clienteId) throw new BadRequestException('Conta a pagar não tem cliente: use fornecedor');
    const valores = dividirValor(dto.valor, n);
    const datas = vencimentos(dto.vencimento.slice(0, 10), n, dto.intervalo);
    const grupoId = n > 1 ? randomUUID() : null;
    const contaBaixa = dto.baixa ? (dto.baixa.contaId ?? dto.contaId ?? (await this.contaPadrao()).id) : null;

    const criados = await this.prisma.$transaction(async (tx) => {
      const out: Prisma.LancamentoGetPayload<{ include: typeof INCLUDE_LANC }>[] = [];
      for (let i = 0; i < n; i++) {
        out.push(await tx.lancamento.create({
          data: {
            tipo: dto.tipo, descricao: n > 1 ? `${dto.descricao.trim()} (${i + 1}/${n})` : dto.descricao.trim(),
            valor: valores[i], vencimento: diaUtc(datas[i]), documento: dto.documento || null, observacoes: dto.observacoes || null,
            categoriaId: dto.categoriaId ?? null, clienteId: dto.clienteId ?? null, fornecedorId: dto.fornecedorId ?? null,
            contaId: dto.contaId ?? null, formaPagamento: dto.formaPagamento ?? dto.baixa?.formaPagamento ?? null, centroCustoId: dto.centroCustoId ?? null, filialId: dto.filialId ?? null, grupoId, parcela: n > 1 ? i + 1 : null, totalParcelas: n > 1 ? n : null, criadoPorId: usuarioId,
            ...(dto.baixa ? { status: 'pago', pagoEm: diaUtc(dto.baixa.pagoEm ?? hojeBR()), valorPago: dto.baixa.valorPago ?? valores[i], contaId: contaBaixa } : {}),
          },
          include: INCLUDE_LANC,
        }));
      }
      return out;
    });
    return { lancamentos: criados.map((l) => this.fmt(l)) };
  }

  async atualizar(id: string, dto: UpdateLancamentoDto) {
    const l = await this.prisma.lancamento.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.status === 'cancelado') throw new BadRequestException('Lançamento cancelado não pode ser editado');
    if (l.status === 'pago' && (dto.valor !== undefined || dto.vencimento !== undefined))
      throw new BadRequestException('Lançamento já baixado: estorne a baixa para alterar valor ou vencimento');
    if (l.tipo === 'receber' && dto.fornecedorId) throw new BadRequestException('Conta a receber não tem fornecedor');
    if (l.tipo === 'pagar' && dto.clienteId) throw new BadRequestException('Conta a pagar não tem cliente: use fornecedor');
    const atualizado = await this.prisma.lancamento.update({
      where: { id },
      data: {
        ...(dto.descricao !== undefined ? { descricao: dto.descricao.trim() } : {}),
        ...(dto.valor !== undefined ? { valor: dto.valor } : {}),
        ...(dto.vencimento !== undefined ? { vencimento: diaUtc(dto.vencimento) } : {}),
        ...(dto.categoriaId !== undefined ? { categoriaId: dto.categoriaId } : {}),
        ...(dto.clienteId !== undefined ? { clienteId: dto.clienteId } : {}),
        ...(dto.fornecedorId !== undefined ? { fornecedorId: dto.fornecedorId } : {}),
        ...(dto.contaId !== undefined ? { contaId: dto.contaId } : {}),
        ...(dto.formaPagamento !== undefined ? { formaPagamento: dto.formaPagamento } : {}),
        ...(dto.centroCustoId !== undefined ? { centroCustoId: dto.centroCustoId } : {}),
        ...(dto.filialId !== undefined ? { filialId: dto.filialId } : {}),
        ...(dto.documento !== undefined ? { documento: dto.documento || null } : {}),
        ...(dto.observacoes !== undefined ? { observacoes: dto.observacoes || null } : {}),
      },
      include: INCLUDE_LANC,
    });
    return this.fmt(atualizado);
  }

  async baixar(id: string, dto: BaixaDto) {
    const l = await this.prisma.lancamento.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.status !== 'aberto') throw new BadRequestException(l.status === 'pago' ? 'Este lançamento já foi baixado' : 'Lançamento cancelado não pode ser baixado');
    const pagoEm = dto.pagoEm?.slice(0, 10) ?? hojeBR();
    if (pagoEm > hojeBR()) throw new BadRequestException('A data da baixa não pode ser no futuro');
    const contaId = dto.contaId ?? l.contaId ?? (await this.contaPadrao()).id;
    // Baixa atômica: só quem encontra o título ainda aberto consegue baixar (dois cliques/abas não baixam duas vezes)
    const { count } = await this.prisma.lancamento.updateMany({
      where: { id, status: 'aberto' },
      data: { status: 'pago', pagoEm: diaUtc(pagoEm), valorPago: dto.valorPago ?? l.valor, contaId, ...(dto.formaPagamento ? { formaPagamento: dto.formaPagamento } : {}) },
    });
    if (count === 0) throw new BadRequestException('Este lançamento já foi baixado ou alterado por outra pessoa. Atualize a tela.');
    return this.fmt(await this.prisma.lancamento.findUniqueOrThrow({ where: { id }, include: INCLUDE_LANC }));
  }

  async estornar(id: string) {
    const l = await this.prisma.lancamento.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.status !== 'pago') throw new BadRequestException('Só é possível estornar lançamento baixado');
    const { count } = await this.prisma.lancamento.updateMany({ where: { id, status: 'pago' }, data: { status: 'aberto', pagoEm: null, valorPago: null } });
    if (count === 0) throw new BadRequestException('Este lançamento já foi alterado por outra pessoa. Atualize a tela.');
    return this.fmt(await this.prisma.lancamento.findUniqueOrThrow({ where: { id }, include: INCLUDE_LANC }));
  }

  async cancelar(id: string) {
    const l = await this.prisma.lancamento.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.status === 'pago') throw new BadRequestException('Lançamento baixado: estorne a baixa antes de cancelar');
    const { count } = await this.prisma.lancamento.updateMany({ where: { id, status: l.status }, data: { status: l.status === 'cancelado' ? 'aberto' : 'cancelado' } });
    if (count === 0) throw new BadRequestException('Este lançamento já foi alterado por outra pessoa. Atualize a tela.');
    return this.fmt(await this.prisma.lancamento.findUniqueOrThrow({ where: { id }, include: INCLUDE_LANC }));
  }

  async excluir(id: string) {
    const l = await this.prisma.lancamento.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Lançamento não encontrado');
    if (l.status === 'pago') throw new BadRequestException('Lançamento baixado: estorne a baixa antes de excluir');
    await this.prisma.lancamento.delete({ where: { id } });
    return { ok: true };
  }

  // ─── Centros de custo ─────────────────────────────────────────────────────
  listarCentros() { return this.prisma.centroCusto.findMany({ orderBy: [{ ativo: 'desc' }, { nome: 'asc' }] }); }

  async criarCentro(dto: CentroCustoDto) {
    const nome = dto.nome?.trim();
    if (!nome) throw new BadRequestException('Informe o nome do centro de custo');
    if (await this.prisma.centroCusto.findFirst({ where: { nome: { equals: nome, mode: 'insensitive' } } })) throw new BadRequestException('Já existe um centro de custo com esse nome');
    return this.prisma.centroCusto.create({ data: { nome } });
  }

  async atualizarCentro(id: string, dto: CentroCustoDto) {
    if (!(await this.prisma.centroCusto.findUnique({ where: { id } }))) throw new NotFoundException('Centro de custo não encontrado');
    return this.prisma.centroCusto.update({ where: { id }, data: { ...(dto.nome?.trim() ? { nome: dto.nome.trim() } : {}), ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}) } });
  }

  // ─── Transferência entre contas ───────────────────────────────────────────
  async transferir(dto: TransferenciaDto, usuarioId: string | null) {
    if (dto.contaOrigemId === dto.contaDestinoId) throw new BadRequestException('Escolha duas contas diferentes');
    const data = dto.data?.slice(0, 10) ?? hojeBR();
    if (data > hojeBR()) throw new BadRequestException('A data da transferência não pode ser no futuro');
    const contas = await this.prisma.contaFinanceira.findMany({ where: { id: { in: [dto.contaOrigemId, dto.contaDestinoId] } } });
    if (contas.length !== 2) throw new NotFoundException('Conta não encontrada');
    if (contas.some((c) => !c.ativa)) throw new BadRequestException('Conta inativa: reative-a antes de transferir');
    return this.prisma.transferenciaConta.create({
      data: { contaOrigemId: dto.contaOrigemId, contaDestinoId: dto.contaDestinoId, valor: dto.valor, data: diaUtc(data), descricao: dto.descricao?.trim() || null, criadoPorId: usuarioId },
    });
  }

  async listarTransferencias() {
    const itens = await this.prisma.transferenciaConta.findMany({ orderBy: [{ data: 'desc' }, { criadoEm: 'desc' }], take: 200, include: { origem: { select: { id: true, nome: true } }, destino: { select: { id: true, nome: true } } } });
    return itens.map((t) => ({ ...t, valor: Number(t.valor), data: iso(t.data) }));
  }

  async excluirTransferencia(id: string) {
    if (!(await this.prisma.transferenciaConta.findUnique({ where: { id } }))) throw new NotFoundException('Transferência não encontrada');
    await this.prisma.transferenciaConta.delete({ where: { id } });
    return { ok: true };
  }

  // ─── Resumo de uma lista (topo de Contas a pagar/receber) ─────────────────
  async resumoLista(tipo: 'receber' | 'pagar') {
    const hoje = diaUtc(hojeBR());
    const em7 = diaUtc(iso(new Date(hoje.getTime() + 7 * 86_400_000)));
    const inicioMes = diaUtc(`${hojeBR().slice(0, 8)}01`);
    const fimMes = diaUtc(somarMeses(`${hojeBR().slice(0, 8)}01`, 1));
    const soma = async (where: Prisma.LancamentoWhereInput, campo: 'valor' | 'valorPago' = 'valor') => {
      const r = await this.prisma.lancamento.aggregate({ where: { tipo, ...where }, _sum: { [campo]: true }, _count: true });
      return { total: r2(Number((r._sum as Record<string, Prisma.Decimal | null>)[campo] ?? 0)), qtd: r._count };
    };
    const [aberto, vencido, proximos7, pagoMes] = await Promise.all([
      soma({ status: 'aberto' }), soma({ status: 'aberto', vencimento: { lt: hoje } }),
      soma({ status: 'aberto', vencimento: { gte: hoje, lte: em7 } }),
      soma({ status: 'pago', pagoEm: { gte: inicioMes, lt: fimMes } }, 'valorPago'),
    ]);
    return { aberto, vencido, proximos7, pagoMes };
  }

  // ─── DRE ──────────────────────────────────────────────────────────────────
  /**
   * Demonstrativo de resultado. regime 'caixa' = pelo pagamento (lançamentos baixados);
   * 'competencia' = pelo vencimento (tudo que não foi cancelado). Transferências entre contas não entram.
   */
  async dre(de: string, ate: string, regime: 'caixa' | 'competencia' = 'caixa', centroCustoId?: string, filialId?: string) {
    if (!de || !ate || de > ate) throw new BadRequestException('Período inválido');
    const faixa = { gte: diaUtc(de), lte: diaUtc(ate) };
    const where: Prisma.LancamentoWhereInput = {
      ...(regime === 'caixa' ? { status: 'pago', pagoEm: faixa } : { status: { not: 'cancelado' }, vencimento: faixa }),
      ...(centroCustoId ? { centroCustoId } : {}),
      ...(filialId ? { filialId } : {}),
    };
    const [rows, cats] = await Promise.all([
      this.prisma.lancamento.groupBy({ by: ['tipo', 'categoriaId'], where, _sum: { valor: true, valorPago: true } }),
      this.prisma.categoriaFinanceira.findMany(),
    ]);
    const catPorId = new Map(cats.map((c) => [c.id, c]));
    const grupoDe = (tipo: string, c?: { grupoDre: string | null; parentId: string | null }) => {
      const pai = c?.parentId ? catPorId.get(c.parentId) : undefined;
      return c?.grupoDre ?? pai?.grupoDre ?? (tipo === 'receber' ? 'receita_bruta' : 'despesa_operacional');
    };
    const grupos = new Map<string, { grupo: string; total: number; linhas: { categoriaId: string | null; nome: string; valor: number }[] }>();
    for (const r of rows) {
      const c = r.categoriaId ? catPorId.get(r.categoriaId) : undefined;
      const g = grupoDe(r.tipo, c);
      const valor = Number((regime === 'caixa' ? r._sum.valorPago : r._sum.valor) ?? 0);
      const e = grupos.get(g) ?? { grupo: g, total: 0, linhas: [] };
      e.total = r2(e.total + valor);
      e.linhas.push({ categoriaId: r.categoriaId, nome: c?.nome ?? 'Sem categoria', valor: r2(valor) });
      grupos.set(g, e);
    }
    const t = (g: string) => grupos.get(g)?.total ?? 0;
    const receitaBruta = t('receita_bruta'), deducoes = t('deducoes'), custo = t('custo');
    const receitaLiquida = r2(receitaBruta - deducoes);
    const lucroBruto = r2(receitaLiquida - custo);
    const resultadoOperacional = r2(lucroBruto - t('despesa_operacional'));
    const resultado = r2(resultadoOperacional + t('outras_receitas') - t('despesa_financeira') - t('outras_despesas'));
    const ordem = ['receita_bruta', 'deducoes', 'custo', 'despesa_operacional', 'despesa_financeira', 'outras_receitas', 'outras_despesas'];
    return {
      de, ate, regime,
      grupos: ordem.map((g) => grupos.get(g) ?? { grupo: g, total: 0, linhas: [] }).map((g) => ({ ...g, linhas: g.linhas.sort((a, b) => b.valor - a.valor) })),
      receitaBruta, receitaLiquida, lucroBruto, resultadoOperacional, resultado,
      margemBruta: receitaBruta > 0 ? r2((lucroBruto / receitaBruta) * 100) : null,
      margemLiquida: receitaBruta > 0 ? r2((resultado / receitaBruta) * 100) : null,
    };
  }

  // ─── Visão geral e fluxo de caixa ─────────────────────────────────────────
  async resumo() {
    const hoje = diaUtc(hojeBR());
    const inicioMes = diaUtc(`${hojeBR().slice(0, 8)}01`);
    const fimMes = diaUtc(somarMeses(`${hojeBR().slice(0, 8)}01`, 1));
    const soma = async (where: Prisma.LancamentoWhereInput, campo: 'valor' | 'valorPago' = 'valor') => {
      const r = await this.prisma.lancamento.aggregate({ where, _sum: { [campo]: true }, _count: true });
      return { total: Number((r._sum as Record<string, Prisma.Decimal | null>)[campo] ?? 0), qtd: r._count };
    };
    const [receberAberto, receberAtrasado, pagarAberto, pagarAtrasado, venceHojeReceber, venceHojePagar, recebidoMes, pagoMes, contas, aFaturar] = await Promise.all([
      soma({ tipo: 'receber', status: 'aberto' }), soma({ tipo: 'receber', status: 'aberto', vencimento: { lt: hoje } }),
      soma({ tipo: 'pagar', status: 'aberto' }), soma({ tipo: 'pagar', status: 'aberto', vencimento: { lt: hoje } }),
      soma({ tipo: 'receber', status: 'aberto', vencimento: hoje }), soma({ tipo: 'pagar', status: 'aberto', vencimento: hoje }),
      soma({ tipo: 'receber', status: 'pago', pagoEm: { gte: inicioMes, lt: fimMes } }, 'valorPago'),
      soma({ tipo: 'pagar', status: 'pago', pagoEm: { gte: inicioMes, lt: fimMes } }, 'valorPago'),
      this.listarContas(), this.aFaturar(),
    ]);
    return {
      receberAberto, receberAtrasado, pagarAberto, pagarAtrasado, venceHojeReceber, venceHojePagar, recebidoMes, pagoMes,
      saldoContas: r2(contas.filter((c) => c.ativa).reduce((s, c) => s + c.saldoAtual, 0)),
      contas, aFaturar,
    };
  }

  /** Fluxo de caixa: realizado (pelo pagamento) e previsto (pelo vencimento dos abertos), com saldo acumulado. */
  async fluxo(de: string, ate: string, agrupar: 'dia' | 'mes' = 'dia') {
    if (!de || !ate || de > ate) throw new BadRequestException('Período inválido');
    if (agrupar === 'dia' && (diaUtc(ate).getTime() - diaUtc(de).getTime()) / 86_400_000 > 92) throw new BadRequestException('Para períodos acima de 3 meses, agrupe por mês');
    const ini = diaUtc(de), fim = diaUtc(ate);
    const [contas, antesPagos, rows] = await Promise.all([
      this.prisma.contaFinanceira.findMany({ select: { saldoInicial: true } }),
      this.prisma.lancamento.groupBy({ by: ['tipo'], where: { status: 'pago', pagoEm: { lt: ini } }, _sum: { valorPago: true } }),
      this.prisma.lancamento.findMany({
        where: { OR: [{ status: 'pago', pagoEm: { gte: ini, lte: fim } }, { status: 'aberto', vencimento: { lte: fim } }] },
        select: { tipo: true, status: true, valor: true, valorPago: true, vencimento: true, pagoEm: true }, take: 50_000,
      }),
    ]);
    const mov = (t: string) => Number(antesPagos.find((p) => p.tipo === t)?._sum.valorPago ?? 0);
    const saldoInicial = r2(contas.reduce((s, c) => s + Number(c.saldoInicial), 0) + mov('receber') - mov('pagar'));

    const chave = (d: string) => (agrupar === 'mes' ? d.slice(0, 7) : d);
    const baldes = new Map<string, { periodo: string; entradasRealizadas: number; saidasRealizadas: number; entradasPrevistas: number; saidasPrevistas: number }>();
    const garantir = (k: string) => {
      if (!baldes.has(k)) baldes.set(k, { periodo: k, entradasRealizadas: 0, saidasRealizadas: 0, entradasPrevistas: 0, saidasPrevistas: 0 });
      return baldes.get(k)!;
    };
    // todos os períodos do intervalo aparecem, mesmo vazios
    for (let d = de; d <= ate; d = iso(new Date(diaUtc(d).getTime() + 86_400_000))) garantir(chave(d));
    let atrasadosEntradas = 0, atrasadosSaidas = 0;
    for (const r of rows) {
      const entrada = r.tipo === 'receber';
      if (r.status === 'pago') {
        const b = garantir(chave(iso(r.pagoEm!)));
        if (entrada) b.entradasRealizadas += Number(r.valorPago); else b.saidasRealizadas += Number(r.valorPago);
      } else {
        const venc = iso(r.vencimento);
        // abertos que venceram antes do período entram no primeiro dia (ainda vão acontecer)
        const dentro = venc < de ? de : venc;
        if (venc < de) { if (entrada) atrasadosEntradas += Number(r.valor); else atrasadosSaidas += Number(r.valor); }
        const b = garantir(chave(dentro));
        if (entrada) b.entradasPrevistas += Number(r.valor); else b.saidasPrevistas += Number(r.valor);
      }
    }
    let saldo = saldoInicial;
    const periodos = [...baldes.values()].sort((a, b) => a.periodo.localeCompare(b.periodo)).map((b) => {
      saldo = r2(saldo + b.entradasRealizadas - b.saidasRealizadas + b.entradasPrevistas - b.saidasPrevistas);
      return { ...b, entradasRealizadas: r2(b.entradasRealizadas), saidasRealizadas: r2(b.saidasRealizadas), entradasPrevistas: r2(b.entradasPrevistas), saidasPrevistas: r2(b.saidasPrevistas), saldoProjetado: saldo };
    });
    const tot = (k: 'entradasRealizadas' | 'saidasRealizadas' | 'entradasPrevistas' | 'saidasPrevistas') => r2(periodos.reduce((s, p) => s + p[k], 0));
    return {
      de, ate, agrupar, saldoInicial, atrasadosEntradas: r2(atrasadosEntradas), atrasadosSaidas: r2(atrasadosSaidas), periodos,
      totais: { entradasRealizadas: tot('entradasRealizadas'), saidasRealizadas: tot('saidasRealizadas'), entradasPrevistas: tot('entradasPrevistas'), saidasPrevistas: tot('saidasPrevistas'), saldoFinal: saldo },
    };
  }

  // ─── Orçamentos aprovados → contas a receber ──────────────────────────────
  /** Orçamentos aprovados que ainda não geraram cobrança. */
  async aFaturar() {
    const orcs = await this.prisma.orcamento.findMany({
      where: { status: 'aprovado', lancamentos: { none: { status: { not: 'cancelado' } } } },
      include: { itens: true, cliente: { select: { razaoSocial: true, nomeFantasia: true } }, parcelas: { select: { id: true } } },
      orderBy: { aprovadoEm: 'desc' }, take: 100,
    });
    return orcs
      .map((o) => ({ id: o.id, numero: o.numero, titulo: o.titulo, cliente: o.cliente.nomeFantasia ?? o.cliente.razaoSocial, aprovadoEm: o.aprovadoEm, parcelas: o.parcelas.length, total: calcularTotais(o.itens, o.descontoTipo, o.desconto, o.frete).total }))
      .filter((o) => o.total > 0);
  }

  async gerarReceberDoOrcamento(orcamentoId: string, dto: GerarReceberDto, usuarioId: string | null) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { itens: true, parcelas: { orderBy: { numero: 'asc' } } } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status !== 'aprovado') throw new BadRequestException('Só orçamento aprovado gera contas a receber');
    if ((await this.prisma.lancamento.count({ where: { orcamentoId, status: { not: 'cancelado' } } })) > 0)
      throw new BadRequestException('Este orçamento já tem contas a receber geradas');
    const total = calcularTotais(orc.itens, orc.descontoTipo, orc.desconto, orc.frete).total;
    if (total <= 0) throw new BadRequestException('Orçamento sem valor: não há o que cobrar');

    if (orc.parcelas.some((p) => !p.vencimento)) throw new BadRequestException('Informe a data de pagamento no orçamento antes de gerar as contas a receber');
    const base = orc.parcelas.length
      ? orc.parcelas.map((p) => ({ vencimento: iso(p.vencimento as Date), valor: Number(p.valor) }))
      : [{ vencimento: (dto.vencimento ?? hojeBR()).slice(0, 10), valor: total }];
    if (Math.abs(base.reduce((s, p) => s + p.valor, 0) - total) > 0.011) throw new BadRequestException('A soma das parcelas não confere com o total do orçamento: ajuste o orçamento');
    const categoriaId = dto.categoriaId ?? (await this.prisma.categoriaFinanceira.findFirst({ where: { tipo: 'receita', nome: 'Serviços' }, select: { id: true } }))?.id ?? null;
    const grupoId = base.length > 1 ? randomUUID() : null;
    const rotulo = `Orçamento #${String(orc.numero).padStart(4, '0')} — ${orc.titulo}`.slice(0, 240);

    const criados = await this.prisma.$transaction(async (tx) => {
      // Trava por orçamento e confere de novo dentro dela: duas requisições simultâneas não duplicam as parcelas
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'receber:' + orcamentoId}))`;
      if ((await tx.lancamento.count({ where: { orcamentoId, status: { not: 'cancelado' } } })) > 0)
        throw new BadRequestException('Este orçamento já tem contas a receber geradas');
      const out: Prisma.LancamentoGetPayload<{ include: typeof INCLUDE_LANC }>[] = [];
      for (let i = 0; i < base.length; i++) {
        out.push(await tx.lancamento.create({
          data: {
            tipo: 'receber', descricao: base.length > 1 ? `${rotulo} (${i + 1}/${base.length})` : rotulo, valor: base[i].valor, vencimento: diaUtc(base[i].vencimento),
            clienteId: orc.clienteId, orcamentoId, categoriaId, contaId: dto.contaId ?? null, grupoId, parcela: base.length > 1 ? i + 1 : null, totalParcelas: base.length > 1 ? base.length : null, criadoPorId: usuarioId,
          },
          include: INCLUDE_LANC,
        }));
      }
      return out;
    });
    return { lancamentos: criados.map((l) => this.fmt(l)) };
  }
}
