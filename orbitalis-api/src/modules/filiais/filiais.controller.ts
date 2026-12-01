import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { UsuarioTipo } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { Modulo } from '../../common/decorators/modulo.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { PrismaService } from '../../prisma/prisma.service';

export class FilialDto {
  @IsString() @Length(2, 120) nome!: string;
  @IsOptional() @Matches(/^\d{14}$|^$/, { message: 'CNPJ: 14 dígitos' }) cnpj?: string;
  @IsOptional() @IsString() @MaxLength(80) cidade?: string;
  @IsOptional() @Matches(/^[A-Za-z]{2}$|^$/, { message: 'UF: 2 letras' }) uf?: string;
}
export class AtualizarFilialDto {
  @IsOptional() @IsString() @Length(2, 120) nome?: string;
  @IsOptional() @Matches(/^\d{14}$|^$/, { message: 'CNPJ: 14 dígitos' }) cnpj?: string;
  @IsOptional() @IsString() @MaxLength(80) cidade?: string;
  @IsOptional() @Matches(/^[A-Za-z]{2}$|^$/, { message: 'UF: 2 letras' }) uf?: string;
  @IsOptional() @IsBoolean() ativo?: boolean;
}

@Injectable()
export class FiliaisService {
  constructor(private readonly prisma: PrismaService) {}
  listar() { return this.prisma.filial.findMany({ orderBy: [{ ativo: 'desc' }, { nome: 'asc' }], take: 200 }); }
  private dados(d: Partial<FilialDto & { ativo: boolean }>) {
    return {
      ...(d.nome !== undefined ? { nome: d.nome.trim() } : {}),
      ...(d.cnpj !== undefined ? { cnpj: d.cnpj.replace(/\D/g, '') || null } : {}),
      ...(d.cidade !== undefined ? { cidade: d.cidade.trim() || null } : {}),
      ...(d.uf !== undefined ? { uf: d.uf.toUpperCase() || null } : {}),
      ...(d.ativo !== undefined ? { ativo: d.ativo } : {}),
    };
  }
  criar(d: FilialDto) { return this.prisma.filial.create({ data: this.dados(d) as any }); }
  async atualizar(id: string, d: AtualizarFilialDto) {
    if (!(await this.prisma.filial.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Filial não encontrada');
    return this.prisma.filial.update({ where: { id }, data: this.dados(d) });
  }
  async excluir(id: string) {
    if (!(await this.prisma.filial.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundException('Filial não encontrada');
    const usos = await this.prisma.lancamento.count({ where: { filialId: id } });
    if (usos > 0) throw new BadRequestException(`Esta filial tem ${usos} lançamento(s). Desative-a em vez de excluir.`);
    await this.prisma.filial.delete({ where: { id } });
    return { ok: true };
  }
}

@Controller('filiais')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioTipo.admin)
@Modulo('financeiro')
export class FiliaisController {
  constructor(private readonly svc: FiliaisService) {}
  @Get() listar() { return this.svc.listar(); }
  @Post() criar(@Body() dto: FilialDto) { return this.svc.criar(dto); }
  @Patch(':id') atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarFilialDto) { return this.svc.atualizar(id, dto); }
  @Delete(':id') excluir(@Param('id', ParseUUIDPipe) id: string) { return this.svc.excluir(id); }
}
