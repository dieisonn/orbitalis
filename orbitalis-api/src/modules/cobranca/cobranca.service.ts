import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { acessoAposPagamento, assinaturaBloqueada, carenciaDias, trialDias, type AssinaturaStatus } from './assinatura';
import { PAGAMENTO_GATEWAY, type PagamentoGateway } from './gateway';

export type StatusPagamento = 'pendente' | 'pago' | 'vencido' | 'estornado' | 'cancelado';

/** Status do gateway (Asaas) → status interno. */
const STATUS_GATEWAY: Record<string, StatusPagamento> = {
  PENDING: 'pendente', AWAITING_RISK_ANALYSIS: 'pendente',
  RECEIVED: 'pago', CONFIRMED: 'pago', RECEIVED_IN_CASH: 'pago',
  OVERDUE: 'vencido',
  REFUNDED: 'estornado', REFUND_REQUESTED: 'estornado', REFUND_IN_PROGRESS: 'estornado',
  CHARGEBACK_REQUESTED: 'estornado', CHARGEBACK_DISPUTE: 'estornado', AWAITING_CHARGEBACK_REVERSAL: 'estornado',
};

/** Evento do webhook → status interno (null = só registra). */
const STATUS_EVENTO: Record<string, StatusPagamento | null> = {
  PAYMENT_CONFIRMED: 'pago', PAYMENT_RECEIVED: 'pago',
  PAYMENT_OVERDUE: 'vencido', PAYMENT_DELETED: 'cancelado',
  PAYMENT_REFUNDED: 'estornado', PAYMENT_CHARGEBACK_REQUESTED: 'estornado', PAYMENT_RECEIVED_IN_CASH_UNDONE: 'estornado',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const soDigitos = (v?: string | null) => (v ?? '').replace(/\D/g, '');

@Injectable()
export class CobrancaService {
  private readonly logger = new Logger(CobrancaService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAGAMENTO_GATEWAY) private readonly gateway: PagamentoGateway,
  ) {}

  private plano() {
    const valor = Number(process.env.ORBITALIS_PLANO_VALOR);
    return { nome: process.env.ORBITALIS_PLANO_NOME || 'Orbitalis', valor: Number.isFinite(valor) && valor > 0 ? valor : null };
  }

  /** Situação enxuta (qualquer perfil): usada pelas telas para avisar e redirecionar. */
  async situacao(empresaId: string) {
    const e = await this.prisma.empresa.findUnique({ where: { id: empresaId }, select: { assinaturaStatus: true, acessoAte: true } });
    if (!e) throw new BadRequestException('Empresa não encontrada');
    const status = e.assinaturaStatus as AssinaturaStatus;
    const diasRestantes = e.acessoAte ? Math.ceil((e.acessoAte.getTime() - Date.now()) / 86_400_000) : null;
    return { status, acessoAte: e.acessoAte, diasRestantes, bloqueada: assinaturaBloqueada({ status, acessoAte: e.acessoAte }) };
  }

  async detalhes(empresaId: string) {
    const [sit, emp, pagamentos] = await Promise.all([
      this.situacao(empresaId),
      this.prisma.empresa.findUnique({ where: { id: empresaId }, select: { gatewayAssinaturaId: true } }),
      this.prisma.pagamento.findMany({ where: { empresaId }, orderBy: { vencimento: 'desc' }, take: 24 }),
    ]);
    const plano = this.plano();
    return {
      ...sit,
      plano: { nome: plano.nome, valor: plano.valor },
      cobrancaConfigurada: this.gateway.configurado() && plano.valor !== null,
      temAssinatura: !!emp?.gatewayAssinaturaId && emp.gatewayAssinaturaId !== 'pendente',
      pagamentos: pagamentos.map((p) => ({ id: p.id, valor: Number(p.valor), vencimento: p.vencimento, status: p.status, pagoEm: p.pagoEm, urlFatura: p.urlFatura })),
    };
  }

  /** Cria cliente + assinatura mensal no gateway. Idempotente: duas chamadas simultâneas não geram duas assinaturas. */
  async assinar(empresaId: string, dto: { cpfCnpj?: string; email?: string }) {
    const plano = this.plano();
    if (!this.gateway.configurado() || plano.valor === null) throw new ServiceUnavailableException('A cobrança ainda não está configurada. Fale com o suporte do Orbitalis.');

    const empresa = await this.prisma.empresa.findUnique({ where: { id: empresaId } });
    if (!empresa) throw new BadRequestException('Empresa não encontrada');
    if (empresa.assinaturaStatus === 'isenta') throw new BadRequestException('Esta conta é isenta de cobrança.');
    if (empresa.gatewayAssinaturaId && empresa.gatewayAssinaturaId !== 'pendente' && empresa.assinaturaStatus !== 'cancelada') {
      return this.detalhes(empresaId); // já assinou: devolve as faturas (com o link de pagamento)
    }

    const cfg = await this.prisma.configuracaoEmpresa.findFirst({ select: { cnpj: true, email: true } });
    const cpfCnpj = soDigitos(dto.cpfCnpj || cfg?.cnpj);
    const email = (dto.email || cfg?.email || '').trim();
    if (cpfCnpj.length !== 11 && cpfCnpj.length !== 14) throw new BadRequestException('Informe o CNPJ (ou CPF) da empresa para a cobrança.');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new BadRequestException('Informe um e-mail válido para receber as faturas.');

    // Reserva atômica: só uma requisição segue; as demais veem "pendente" e saem.
    const reserva = await this.prisma.empresa.updateMany({
      where: { id: empresaId, OR: [{ gatewayAssinaturaId: null }, { assinaturaStatus: 'cancelada' }] },
      data: { gatewayAssinaturaId: 'pendente' },
    });
    if (reserva.count === 0) throw new BadRequestException('A assinatura já está sendo criada. Aguarde alguns segundos e atualize a página.');

    try {
      const clienteId = empresa.gatewayClienteId || (await this.gateway.criarCliente({ nome: empresa.nomeFantasia || empresa.nomeEmpresa, cpfCnpj, email, empresaId })).id;
      // Não cobra antes do fim do teste
      const base = empresa.acessoAte && empresa.acessoAte.getTime() > Date.now() && empresa.assinaturaStatus === 'trial' ? empresa.acessoAte : new Date();
      const ass = await this.gateway.criarAssinatura({
        clienteId, valor: plano.valor, primeiroVencimento: base.toISOString().slice(0, 10),
        descricao: `Assinatura ${plano.nome} — ${empresa.nomeFantasia || empresa.nomeEmpresa}`, empresaId,
      });
      await this.prisma.empresa.update({ where: { id: empresaId }, data: { gatewayClienteId: clienteId, gatewayAssinaturaId: ass.id } });
      for (const c of await this.gateway.cobrancasDaAssinatura(ass.id).catch(() => [])) {
        await this.gravarPagamento(empresaId, { id: c.id, value: c.valor, dueDate: c.vencimento, status: c.status, invoiceUrl: c.urlFatura });
      }
    } catch (e) {
      await this.prisma.empresa.updateMany({ where: { id: empresaId, gatewayAssinaturaId: 'pendente' }, data: { gatewayAssinaturaId: null } });
      this.logger.error(`Falha ao criar assinatura (${empresaId}): ${(e as Error).message}`);
      throw new BadRequestException(`Não foi possível criar a cobrança: ${(e as Error).message}`);
    }
    return this.detalhes(empresaId);
  }

  /** Cancela a renovação; o acesso continua até o fim do período já pago. */
  async cancelar(empresaId: string) {
    const e = await this.prisma.empresa.findUnique({ where: { id: empresaId }, select: { gatewayAssinaturaId: true, assinaturaStatus: true } });
    if (!e || e.assinaturaStatus === 'isenta') throw new BadRequestException('Não há assinatura para cancelar.');
    if (e.gatewayAssinaturaId && e.gatewayAssinaturaId !== 'pendente') {
      await this.gateway.cancelarAssinatura(e.gatewayAssinaturaId).catch((err) => {
        throw new BadRequestException(`Não foi possível cancelar no gateway: ${(err as Error).message}`);
      });
    }
    await this.prisma.empresa.update({ where: { id: empresaId }, data: { assinaturaStatus: 'cancelada' } });
    return this.detalhes(empresaId);
  }

  private async gravarPagamento(empresaId: string, p: { id: string; value: number | string; dueDate: string; status: string; invoiceUrl?: string | null; paymentDate?: string | null }, forcar?: StatusPagamento | null) {
    const novo = forcar ?? STATUS_GATEWAY[p.status] ?? 'pendente';
    const atual = await this.prisma.pagamento.findUnique({ where: { gatewayId: p.id } });
    // Evento fora de ordem não rebaixa quem já foi pago (só estorno/cancelamento reverte)
    const status: StatusPagamento = atual?.status === 'pago' && (novo === 'pendente' || novo === 'vencido') ? 'pago' : novo;
    const dados = {
      valor: Number(p.value), vencimento: new Date(`${p.dueDate}T00:00:00Z`), status,
      urlFatura: p.invoiceUrl ?? atual?.urlFatura ?? null,
      pagoEm: status === 'pago' ? (atual?.pagoEm ?? (p.paymentDate ? new Date(`${p.paymentDate}T12:00:00Z`) : new Date())) : atual?.pagoEm ?? null,
    };
    await this.prisma.pagamento.upsert({
      where: { gatewayId: p.id },
      create: { empresaId, gatewayId: p.id, ...dados },
      update: dados,
    });
    return { status, jaEstavaPago: atual?.status === 'pago', vencimento: dados.vencimento };
  }

  /**
   * Webhook do gateway. Idempotente (cada evento só vale uma vez) e atômico: se algo falha, o evento
   * não fica marcado e o gateway reenvia. O status da empresa só muda aqui — nunca por dado vindo do navegador.
   */
  async processarWebhook(corpo: any): Promise<'ok' | 'duplicado' | 'ignorado'> {
    const eventoId = String(corpo?.id ?? '').slice(0, 120);
    const tipo = String(corpo?.event ?? '').slice(0, 60);
    const pay = corpo?.payment;
    if (!eventoId || !tipo) throw new BadRequestException('Evento inválido');
    if (!pay?.id || !pay?.dueDate) {
      return 'ignorado';
    }

    return this.prisma.$transaction(async (tx) => {
      // ON CONFLICT DO NOTHING: reenvio do mesmo evento (inclusive simultâneo) não processa duas vezes
      const reg = await tx.webhookEvento.createMany({ data: [{ id: eventoId, tipo }], skipDuplicates: true });
      if (reg.count === 0) return 'duplicado' as const;

      let empresa = pay.subscription
        ? await tx.empresa.findFirst({ where: { gatewayAssinaturaId: String(pay.subscription) }, select: { id: true, assinaturaStatus: true, acessoAte: true } })
        : null;
      if (!empresa && typeof pay.externalReference === 'string' && UUID.test(pay.externalReference)) {
        empresa = await tx.empresa.findUnique({ where: { id: pay.externalReference }, select: { id: true, assinaturaStatus: true, acessoAte: true } });
      }
      if (!empresa || empresa.assinaturaStatus === 'isenta') return 'ignorado' as const;

      const forcado = tipo in STATUS_EVENTO ? STATUS_EVENTO[tipo] : undefined;
      if (forcado === undefined && !['PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_RESTORED'].includes(tipo)) return 'ignorado' as const;

      // gravarPagamento usa o cliente principal; dentro da transação refazemos com `tx` para ficar atômico
      const atual = await tx.pagamento.findUnique({ where: { gatewayId: String(pay.id) } });
      const novo = forcado ?? STATUS_GATEWAY[String(pay.status)] ?? 'pendente';
      const status: StatusPagamento = atual?.status === 'pago' && (novo === 'pendente' || novo === 'vencido') ? 'pago' : novo;
      const dados = {
        valor: Number(pay.value), vencimento: new Date(`${String(pay.dueDate).slice(0, 10)}T00:00:00Z`), status,
        urlFatura: (pay.invoiceUrl as string | undefined) ?? atual?.urlFatura ?? null,
        pagoEm: status === 'pago' ? (atual?.pagoEm ?? new Date()) : atual?.pagoEm ?? null,
      };
      await tx.pagamento.upsert({ where: { gatewayId: String(pay.id) }, create: { empresaId: empresa.id, gatewayId: String(pay.id), ...dados }, update: dados });

      if (status === 'pago' && atual?.status !== 'pago') {
        await tx.empresa.update({
          where: { id: empresa.id },
          data: { acessoAte: acessoAposPagamento(empresa.acessoAte, dados.vencimento), ...(empresa.assinaturaStatus === 'cancelada' ? {} : { assinaturaStatus: 'ativa' }) },
        });
      } else if (status === 'estornado' && atual?.status !== 'estornado') {
        await tx.empresa.update({ where: { id: empresa.id }, data: { acessoAte: new Date() } });
      }
      return 'ok' as const;
    });
  }

  infoPeriodos() { return { trialDias: trialDias(), carenciaDias: carenciaDias() }; }
}
