import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { diaUtc, hojeBR, iso, r2, somarDias, somarMeses } from './datas';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const FORMAS = ['dinheiro', 'pix', 'boleto', 'cartao_credito', 'cartao_debito', 'transferencia', 'cheque', 'outro'];

export class RecorrenciaDto {
  @IsIn(['receber', 'pagar']) tipo!: 'receber' | 'pagar';
  @IsString() @MaxLength(255) descricao!: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) valor!: number;
  @IsIn(['semanal', 'mensal', 'anual']) frequencia!: 'semanal' | 'mensal' | 'anual';
  @Matches(DATA) inicio!: string;
  @IsOptional() @Matches(DATA) fim?: string | null;
  @IsOptional() @IsUUID() categoriaId?: string | null;
  @IsOptional() @IsUUID() contaId?: string | null;
  @IsOptional() @IsUUID() centroCustoId?: string | null;
  @IsOptional() @IsUUID() clienteId?: string | null;
  @IsOptional() @IsUUID() fornecedorId?: string | null;
  @IsOptional() @IsIn(FORMAS) formaPagamento?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

export class AtualizarRecorrenciaDto {
  @IsOptional() @IsIn(['receber', 'pagar']) tipo?: 'receber' | 'pagar';
  @IsOptional() @IsString() @MaxLength(255) descricao?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) valor?: number;
  @IsOptional() @IsIn(['semanal', 'mensal', 'anual']) frequencia?: 'semanal' | 'mensal' | 'anual';
  @IsOptional() @Matches(DATA) inicio?: string;
  @IsOptional() @Matches(DATA) fim?: string | null;
  @IsOptional() @IsUUID() categoriaId?: string | null;
  @IsOptional() @IsUUID() contaId?: string | null;
  @IsOptional() @IsUUID() centroCustoId?: string | null;
  @IsOptional() @IsUUID() clienteId?: string | null;
  @IsOptional() @IsUUID() fornecedorId?: string | null;
  @IsOptional() @IsIn(FORMAS) formaPagamento?: string | null;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

/** Quantos dias à frente os lançamentos recorrentes já aparecem em contas a pagar/receber. */
const ANTECEDENCIA_DIAS = 35;
/** Trava de segurança: máximo de lançamentos gerados por regra em cada execução. */
const MAX_POR_EXECUCAO = 60;

/** Datas de vencimento da regra até o limite (inclusive). */
export function ocorrencias(inicio: string, frequencia: string, ate: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 2000; i++) {
    const d = frequencia === 'semanal' ? somarDias(inicio, i * 7) : somarMeses(inicio, frequencia === 'anual' ? i * 12 : i);
    if (d > ate) break;
    out.push(d);
  }
  return out;
}

@Injectable()
export class RecorrenciasService {
  constructor(private readonly prisma: PrismaService) {}

  private fmt(r: any) {
    return { ...r, valor: Number(r.valor), inicio: iso(r.inicio), fim: r.fim ? iso(r.fim) : null };
  }

  private validar(dto: RecorrenciaDto) {
    if (dto.tipo === 'receber' && dto.fornecedorId) throw new BadRequestException('Conta a receber não tem fornecedor');
    if (dto.tipo === 'pagar' && dto.clienteId) throw new BadRequestException('Conta a pagar não tem cliente: use fornecedor');
    if (dto.fim && dto.fim < dto.inicio) throw new BadRequestException('O fim não pode ser antes do início');
  }

  async listar() {
    const lista = await this.prisma.recorrencia.findMany({ orderBy: [{ ativo: 'desc' }, { descricao: 'asc' }], take: 500 });
    return lista.map((r) => this.fmt(r));
  }

  async criar(dto: RecorrenciaDto) {
    this.validar(dto);
    const r = await this.prisma.recorrencia.create({ data: this.dados(dto) as any });
    await this.gerarDaRegra(r.id);
    return this.fmt(r);
  }

  private dados(dto: Partial<RecorrenciaDto>) {
    return {
      ...(dto.tipo ? { tipo: dto.tipo } : {}),
      ...(dto.descricao !== undefined ? { descricao: dto.descricao.trim() } : {}),
      ...(dto.valor !== undefined ? { valor: r2(dto.valor) } : {}),
      ...(dto.frequencia ? { frequencia: dto.frequencia } : {}),
      ...(dto.inicio ? { inicio: diaUtc(dto.inicio) } : {}),
      ...(dto.fim !== undefined ? { fim: dto.fim ? diaUtc(dto.fim) : null } : {}),
      ...(dto.categoriaId !== undefined ? { categoriaId: dto.categoriaId || null } : {}),
      ...(dto.contaId !== undefined ? { contaId: dto.contaId || null } : {}),
      ...(dto.centroCustoId !== undefined ? { centroCustoId: dto.centroCustoId || null } : {}),
      ...(dto.clienteId !== undefined ? { clienteId: dto.clienteId || null } : {}),
      ...(dto.fornecedorId !== undefined ? { fornecedorId: dto.fornecedorId || null } : {}),
      ...(dto.formaPagamento !== undefined ? { formaPagamento: dto.formaPagamento || null } : {}),
      ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
    };
  }

  async atualizar(id: string, dto: Partial<RecorrenciaDto>) {
    const atual = await this.prisma.recorrencia.findUnique({ where: { id } });
    if (!atual) throw new NotFoundException('Conta fixa não encontrada');
    this.validar({ ...this.fmt(atual), ...dto } as RecorrenciaDto);
    const r = await this.prisma.recorrencia.update({ where: { id }, data: this.dados(dto) as any });
    if (r.ativo) await this.gerarDaRegra(id);
    return this.fmt(r);
  }

  /**
   * Alterar a regra vale para os próximos lançamentos: os já gerados e ainda em aberto continuam como estão
   * (edite-os na lista) e os pagos nunca mudam. Excluir a regra não apaga o que já foi gerado.
   */
  async excluir(id: string) {
    const atual = await this.prisma.recorrencia.findUnique({ where: { id }, select: { id: true } });
    if (!atual) throw new NotFoundException('Conta fixa não encontrada');
    await this.prisma.lancamento.updateMany({ where: { recorrenciaId: id }, data: { recorrenciaId: null } });
    await this.prisma.recorrencia.delete({ where: { id } });
    return { ok: true };
  }

  /** Gera os lançamentos que faltam (até 35 dias à frente) de todas as regras ativas da empresa. Idempotente. */
  async gerarTodas() {
    const regras = await this.prisma.recorrencia.findMany({ where: { ativo: true }, select: { id: true }, take: 500 });
    let geradas = 0;
    for (const r of regras) geradas += await this.gerarDaRegra(r.id);
    return { geradas };
  }

  async gerarDaRegra(id: string): Promise<number> {
    const r = await this.prisma.recorrencia.findUnique({ where: { id } });
    if (!r || !r.ativo) return 0;
    const limite = (() => { const h = somarDias(hojeBR(), ANTECEDENCIA_DIAS); const f = r.fim ? iso(r.fim) : null; return f && f < h ? f : h; })();
    // Datas anteriores ao cadastro da regra não viram contas atrasadas: a regra vale a partir de quando foi criada
    const criada = new Date(r.criadoEm.getTime() - 3 * 3600_000).toISOString().slice(0, 10);
    const datas = ocorrencias(iso(r.inicio), r.frequencia, limite).filter((d) => d >= criada);
    if (!datas.length) return 0;
    const existentes = await this.prisma.lancamento.findMany({ where: { recorrenciaId: id }, select: { vencimento: true }, take: 5000 });
    const ja = new Set(existentes.map((l) => iso(l.vencimento)));
    const faltam = datas.filter((d) => !ja.has(d)).slice(0, MAX_POR_EXECUCAO);
    for (const d of faltam) {
      await this.prisma.lancamento.create({
        data: {
          tipo: r.tipo, descricao: r.descricao, valor: r.valor, vencimento: diaUtc(d), recorrenciaId: r.id,
          categoriaId: r.categoriaId, contaId: r.contaId, centroCustoId: r.centroCustoId, clienteId: r.clienteId, fornecedorId: r.fornecedorId,
          formaPagamento: r.formaPagamento,
        } as any,
      });
    }
    return faltam.length;
  }
}
