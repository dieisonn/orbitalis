import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';

const vazio = (s?: string) => (s?.trim() ? s.trim() : null);

export class TransportadoraDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(255) nome?: string;
  @IsOptional() @IsString() @MaxLength(18) cpfCnpj?: string;
  @IsOptional() @IsString() @MaxLength(30) inscricaoEstadual?: string;
  @IsOptional() @IsString() @MaxLength(30) telefone?: string;
  @IsOptional() @IsString() @MaxLength(255) email?: string;
  @IsOptional() @IsString() @MaxLength(10) placa?: string;
  @IsOptional() @IsString() @MaxLength(2) ufPlaca?: string;
  @IsOptional() @IsString() @MaxLength(2000) observacoes?: string;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

@Injectable()
export class TransportadorasService {
  constructor(private readonly prisma: PrismaService) {}

  listar(q?: string, ativo?: string) {
    const t = q?.trim();
    return this.prisma.transportadora.findMany({
      where: { ...(ativo === 'true' ? { ativo: true } : ativo === 'false' ? { ativo: false } : {}), ...(t ? { OR: [{ nome: { contains: t, mode: 'insensitive' } }, { cpfCnpj: { contains: t } }, { placa: { contains: t, mode: 'insensitive' } }] } : {}) },
      orderBy: [{ ativo: 'desc' }, { nome: 'asc' }], take: 500,
    });
  }

  private dados(dto: TransportadoraDto) {
    return {
      ...(dto.nome !== undefined ? { nome: dto.nome.trim() } : {}), ...(dto.cpfCnpj !== undefined ? { cpfCnpj: vazio(dto.cpfCnpj)?.replace(/\D/g, '') || null } : {}),
      ...(dto.inscricaoEstadual !== undefined ? { inscricaoEstadual: vazio(dto.inscricaoEstadual) } : {}), ...(dto.telefone !== undefined ? { telefone: vazio(dto.telefone) } : {}),
      ...(dto.email !== undefined ? { email: vazio(dto.email) } : {}), ...(dto.placa !== undefined ? { placa: vazio(dto.placa)?.toUpperCase() ?? null } : {}),
      ...(dto.ufPlaca !== undefined ? { ufPlaca: vazio(dto.ufPlaca)?.toUpperCase() ?? null } : {}), ...(dto.observacoes !== undefined ? { observacoes: vazio(dto.observacoes) } : {}),
      ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
    };
  }

  async criar(dto: TransportadoraDto) {
    if (!dto.nome?.trim()) throw new BadRequestException('Informe o nome da transportadora');
    return this.prisma.transportadora.create({ data: { nome: dto.nome.trim(), ...this.dados(dto) } });
  }

  async atualizar(id: string, dto: TransportadoraDto) {
    if (!(await this.prisma.transportadora.findUnique({ where: { id } }))) throw new NotFoundException('Transportadora não encontrada');
    return this.prisma.transportadora.update({ where: { id }, data: this.dados(dto) });
  }

  async excluir(id: string) {
    if (!(await this.prisma.transportadora.findUnique({ where: { id } }))) throw new NotFoundException('Transportadora não encontrada');
    await this.prisma.transportadora.delete({ where: { id } });
    return { ok: true };
  }
}
