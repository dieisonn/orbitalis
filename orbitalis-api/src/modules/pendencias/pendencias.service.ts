import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const DIA = 86_400_000;
const diasDesde = (d: Date | null | undefined) => (d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / DIA)) : 0);
const nomeCliente = (c?: { nomeFantasia: string | null; razaoSocial: string } | null) => c?.nomeFantasia || c?.razaoSocial || '—';

/** O que ficou para trás depois do atendimento: serviço sem orçamento, orçamento parado e cobrança não enviada. Só o admin vê. */
@Injectable()
export class PendenciasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar() {
    const agora = new Date();
    const desde = new Date(agora.getTime() - 90 * DIA);
    const limiteVenc = new Date(agora.getTime() + 5 * DIA);

    const [oss, rascunhos, cobrancas] = await Promise.all([
      this.prisma.ordemServico.findMany({
        where: {
          status: 'concluida', faturamentoDispensadoEm: null, dataConclusao: { gte: desde },
          origem: { in: ['manual_admin', 'portal_cliente'] }, tipo: { not: 'preventiva' }, osOrigemId: null, orcamento: null,
        },
        select: { id: true, numero: true, tipo: true, dataConclusao: true, ambiente: { select: { nome: true, cliente: { select: { nomeFantasia: true, razaoSocial: true } } } }, tipoServico: { select: { nome: true } } },
        orderBy: { dataConclusao: 'asc' }, take: 200,
      }),
      this.prisma.orcamento.findMany({
        where: { status: 'rascunho', criadoEm: { lte: new Date(agora.getTime() - DIA) } },
        select: { id: true, numero: true, titulo: true, criadoEm: true, cliente: { select: { nomeFantasia: true, razaoSocial: true } } },
        orderBy: { criadoEm: 'asc' }, take: 200,
      }),
      this.prisma.lancamento.findMany({
        where: { tipo: 'receber', status: 'aberto', cobrancaEnviadaEm: null, boletoRemessaEm: null, clienteId: { not: null }, vencimento: { lte: limiteVenc } },
        select: { id: true, numero: true, descricao: true, valor: true, vencimento: true, cliente: { select: { nomeFantasia: true, razaoSocial: true } } },
        orderBy: { vencimento: 'asc' }, take: 200,
      }),
    ]);

    // Visitas que já originaram um orçamento (referência sem relation) deixam de ser pendência
    const comOrc = oss.length
      ? new Set((await this.prisma.orcamento.findMany({ where: { visitaOrigemId: { in: oss.map((o) => o.id) } }, select: { visitaOrigemId: true } })).map((o) => o.visitaOrigemId))
      : new Set<string | null>();

    const osSemOrcamento = oss.filter((o) => !comOrc.has(o.id)).map((o) => ({
      id: o.id, numero: o.numero, cliente: nomeCliente(o.ambiente.cliente), ambiente: o.ambiente.nome, servico: o.tipoServico?.nome ?? null,
      concluidaEm: o.dataConclusao, dias: diasDesde(o.dataConclusao),
    }));
    const orcamentosParados = rascunhos.map((o) => ({ id: o.id, numero: o.numero, titulo: o.titulo, cliente: nomeCliente(o.cliente), dias: diasDesde(o.criadoEm) }));
    const cobrancasPendentes = cobrancas.map((l) => ({
      id: l.id, numero: l.numero, descricao: l.descricao, valor: Number(l.valor), cliente: nomeCliente(l.cliente),
      vencimento: l.vencimento.toISOString().slice(0, 10), atrasada: l.vencimento.getTime() < agora.getTime() - DIA,
    }));
    return { osSemOrcamento, orcamentosParados, cobrancasPendentes, total: osSemOrcamento.length + orcamentosParados.length + cobrancasPendentes.length };
  }

  async contar() { return { total: (await this.listar()).total }; }

  async dispensarOs(id: string, motivo: string) {
    const m = (motivo ?? '').trim();
    if (m.length < 3) throw new BadRequestException('Informe o motivo (ex.: garantia, contrato, cortesia).');
    const { count } = await this.prisma.ordemServico.updateMany({ where: { id }, data: { faturamentoDispensadoEm: new Date(), faturamentoDispensadoMotivo: m.slice(0, 200) } });
    if (!count) throw new NotFoundException('O.S. não encontrada.');
    return { ok: true };
  }
}
