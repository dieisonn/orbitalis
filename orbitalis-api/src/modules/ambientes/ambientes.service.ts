import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAmbienteDto } from './dto/create-ambiente.dto';
import { lerEnderecos } from '../../common/enderecos';

@Injectable()
export class AmbientesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Só aceita um endereço que exista no cliente; qualquer outro valor (ou vazio) significa o endereço principal. */
  private async enderecoValido(clienteId: string, enderecoId?: string | null): Promise<string | null> {
    if (!enderecoId) return null;
    const c = await this.prisma.cliente.findFirst({ where: { id: clienteId }, select: { enderecosExtras: true } });
    return lerEnderecos(c?.enderecosExtras).some((e) => e.id === enderecoId) ? enderecoId : null;
  }

  async create(dto: CreateAmbienteDto) {
    return this.prisma.ambiente.create({ data: { ...dto, enderecoId: await this.enderecoValido(dto.clienteId, dto.enderecoId) } });
  }

  async findAll(page = 1, perPage = 20, clienteId?: string) {
    const skip = (page - 1) * perPage;
    const where = { deletedAt: null, ...(clienteId ? { clienteId } : {}) };
    const [data, total] = await Promise.all([
      this.prisma.ambiente.findMany({
        where,
        include: {
          equipamentos: { where: { deletedAt: null }, orderBy: { nome: 'asc' } },
          cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
        },
        orderBy: [{ cliente: { razaoSocial: 'asc' } }, { nome: 'asc' }],
        skip,
        take: perPage,
      }),
      this.prisma.ambiente.count({ where }),
    ]);
    return { data, total, page, perPage };
  }

  async findOne(id: string, user?: { id: string; role: string }) {
    const ambiente = await this.prisma.ambiente.findFirst({
      where: { id, deletedAt: null },
      include: { equipamentos: { where: { deletedAt: null } } },
    });
    if (!ambiente) throw new NotFoundException('Ambiente não encontrado');

    // Cliente só enxerga os próprios ambientes (responde "não encontrado" para não revelar o id)
    if (user?.role === 'cliente') {
      const dono = await this.prisma.cliente.findFirst({
        where: { id: ambiente.clienteId, usuarioId: user.id, deletedAt: null },
        select: { id: true },
      });
      if (!dono) throw new NotFoundException('Ambiente não encontrado');
    }

    return ambiente;
  }

  async update(id: string, data: { nome?: string; metrosQuadrados?: number; capacidadeTermica?: string; localizacaoInterna?: string; enderecoId?: string | null }) {
    const atual = await this.findOne(id);
    const { enderecoId, ...resto } = data;
    return this.prisma.ambiente.update({ where: { id }, data: { ...resto, ...(enderecoId !== undefined ? { enderecoId: await this.enderecoValido(atual.clienteId, enderecoId) } : {}) } });
  }

  async findByCliente(clienteId: string) {
    return this.prisma.ambiente.findMany({
      where: { clienteId, deletedAt: null },
      include: { equipamentos: { where: { deletedAt: null } } },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    // Soft delete (§6.5)
    return this.prisma.ambiente.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
