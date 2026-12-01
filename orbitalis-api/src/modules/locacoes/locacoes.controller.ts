import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { IsBoolean, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { UsuarioTipo } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../prisma/prisma.service';
import { diaUtc, hojeBR, iso, r2 } from '../financeiro/datas';

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export class LocacaoDto {
  @IsUUID() clienteId!: string;
  @IsString() @Length(2, 255) descricao!: string;
  @Matches(DATA) dataInicio!: string;
  @IsOptional() @Matches(DATA) dataPrevistaFim?: string | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999) valor!: number;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string;
  /** Lança uma conta a receber com o valor total da locação */
  @IsOptional() @IsBoolean() gerarReceber?: boolean;
  @IsOptional() @Matches(DATA) vencimentoReceber?: string;
}
export class AtualizarLocacaoDto {
  @IsOptional() @IsString() @Length(2, 255) descricao?: string;
  @IsOptional() @Matches(DATA) dataInicio?: string;
  @IsOptional() @Matches(DATA) dataPrevistaFim?: string | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999) valor?: number;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string;
}
export class DevolverDto {
  @IsOptional() @Matches(DATA) dataDevolucao?: string;
}

@Injectable()
export class LocacoesService {
  constructor(private readonly prisma: PrismaService) {}

  private fmt(l: any) {
    const hoje = hojeBR();
    const fim = l.dataPrevistaFim ? iso(l.dataPrevistaFim) : null;
    return {
      ...l, valor: Number(l.valor), dataInicio: iso(l.dataInicio), dataPrevistaFim: fim, dataDevolucao: l.dataDevolucao ? iso(l.dataDevolucao) : null,
      atrasada: l.status === 'ativa' && !!fim && fim < hoje,
    };
  }

  async listar(status?: string, q?: string) {
    const lista = await this.prisma.locacao.findMany({
      where: {
        ...(status && ['ativa', 'devolvida', 'cancelada'].includes(status) ? { status } : {}),
        ...(q ? { OR: [{ descricao: { contains: q, mode: 'insensitive' as const } }, { cliente: { razaoSocial: { contains: q, mode: 'insensitive' as const } } }, { cliente: { nomeFantasia: { contains: q, mode: 'insensitive' as const } } }] } : {}),
      },
      include: { cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } } },
      orderBy: { numero: 'desc' }, take: 500,
    });
    return lista.map((l) => this.fmt(l));
  }

  async criar(dto: LocacaoDto, usuarioId: string | null) {
    if (dto.dataPrevistaFim && dto.dataPrevistaFim < dto.dataInicio) throw new BadRequestException('A devolução prevista não pode ser antes do início');
    const cliente = await this.prisma.cliente.findFirst({ where: { id: dto.clienteId, deletedAt: null }, select: { id: true } });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    const loc = await this.prisma.$transaction(async (tx) => {
      const l = await tx.locacao.create({
        data: { clienteId: dto.clienteId, descricao: dto.descricao.trim(), dataInicio: diaUtc(dto.dataInicio), dataPrevistaFim: dto.dataPrevistaFim ? diaUtc(dto.dataPrevistaFim) : null, valor: r2(dto.valor), observacoes: dto.observacoes?.trim() || null } as any,
        include: { cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } } },
      });
      if (dto.gerarReceber && dto.valor > 0) {
        await tx.lancamento.create({
          data: { tipo: 'receber', descricao: `Locação #${String(l.numero).padStart(4, '0')} — ${l.descricao}`.slice(0, 255), valor: r2(dto.valor), vencimento: diaUtc(dto.vencimentoReceber ?? dto.dataInicio), clienteId: dto.clienteId, locacaoId: l.id, criadoPorId: usuarioId } as any,
        });
      }
      return l;
    });
    return this.fmt(loc);
  }

  private async buscar(id: string) {
    const l = await this.prisma.locacao.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('Locação não encontrada');
    return l;
  }

  async atualizar(id: string, dto: AtualizarLocacaoDto) {
    const l = await this.buscar(id);
    if (l.status !== 'ativa') throw new BadRequestException('Só locações ativas podem ser editadas');
    const ini = dto.dataInicio ?? iso(l.dataInicio);
    const fim = dto.dataPrevistaFim !== undefined ? dto.dataPrevistaFim : l.dataPrevistaFim ? iso(l.dataPrevistaFim) : null;
    if (fim && fim < ini) throw new BadRequestException('A devolução prevista não pode ser antes do início');
    const r = await this.prisma.locacao.update({
      where: { id },
      data: {
        ...(dto.descricao !== undefined ? { descricao: dto.descricao.trim() } : {}),
        ...(dto.dataInicio ? { dataInicio: diaUtc(dto.dataInicio) } : {}),
        ...(dto.dataPrevistaFim !== undefined ? { dataPrevistaFim: dto.dataPrevistaFim ? diaUtc(dto.dataPrevistaFim) : null } : {}),
        ...(dto.valor !== undefined ? { valor: r2(dto.valor) } : {}),
        ...(dto.observacoes !== undefined ? { observacoes: dto.observacoes.trim() || null } : {}),
      },
    });
    return this.fmt(r);
  }

  async devolver(id: string, dto: DevolverDto) {
    const l = await this.buscar(id);
    if (l.status !== 'ativa') throw new BadRequestException('Esta locação não está ativa');
    const data = dto.dataDevolucao ?? hojeBR();
    if (data < iso(l.dataInicio)) throw new BadRequestException('A devolução não pode ser antes do início');
    return this.fmt(await this.prisma.locacao.update({ where: { id }, data: { status: 'devolvida', dataDevolucao: diaUtc(data) } }));
  }

  /** Cancela e também cancela as contas a receber da locação que ainda estão em aberto (as pagas ficam). */
  async cancelar(id: string) {
    const l = await this.buscar(id);
    if (l.status === 'cancelada') throw new BadRequestException('Locação já cancelada');
    await this.prisma.$transaction([
      this.prisma.locacao.update({ where: { id }, data: { status: 'cancelada' } }),
      this.prisma.lancamento.updateMany({ where: { locacaoId: id, status: 'aberto' }, data: { status: 'cancelado' } }),
    ]);
    return { ok: true };
  }
}

@Controller('locacoes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('orcamentos')
export class LocacoesController {
  constructor(private readonly svc: LocacoesService) {}
  @Get() listar(@Query('status') status?: string, @Query('q') q?: string) { return this.svc.listar(status, q); }
  @Post() criar(@Body() dto: LocacaoDto, @CurrentUser() user: { id: string }) { return this.svc.criar(dto, user?.id ?? null); }
  @Patch(':id') atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarLocacaoDto) { return this.svc.atualizar(id, dto); }
  @Post(':id/devolver') devolver(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DevolverDto) { return this.svc.devolver(id, dto); }
  @Post(':id/cancelar') cancelar(@Param('id', ParseUUIDPipe) id: string) { return this.svc.cancelar(id); }
}
