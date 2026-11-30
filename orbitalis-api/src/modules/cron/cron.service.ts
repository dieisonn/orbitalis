import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificacoesService } from '../notificacoes/notificacoes.service';
import { AlertasService } from '../alertas/alertas.service';
import { AgendaService } from '../agenda/agenda.service';
import { PushService } from '../push/push.service';
import { gerarOsDoPlano, INCLUDE_GERACAO } from './geracao-preventiva';
import { inicioDoDiaBrasilia } from '../../common/prazo-plano';
import { idsSubstituidos } from '../contratos/situacao-contrato';

@Injectable()
export class CronService {
  private readonly logger = new Logger(CronService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificacoes: NotificacoesService,
    private readonly alertas: AlertasService,
    private readonly agenda: AgendaService,
    private readonly push: PushService,
  ) {}

  /**
   * Trava entre réplicas: só uma instância executa cada tarefa por janela. Atômico no Postgres
   * (INSERT ... ON CONFLICT só vence quando a trava anterior expirou), então escalar a API para N réplicas
   * não duplica O.S., e-mails nem avisos.
   */
  private async travar(nome: string, ttlSeg: number): Promise<boolean> {
    try {
      const r = await this.prisma.$queryRaw<{ nome: string }[]>`
        INSERT INTO cron_locks (nome, ate) VALUES (${nome}, now() + (${ttlSeg} * interval '1 second'))
        ON CONFLICT (nome) DO UPDATE SET ate = EXCLUDED.ate WHERE cron_locks.ate < now()
        RETURNING nome`;
      return r.length > 0;
    } catch (e) {
      this.logger.error(`Falha ao travar tarefa ${nome}: ${(e as Error).message}`);
      return false;
    }
  }

  // Lembretes já enviados (usuário|evento|início|antecedência); evita repetir dentro da janela de tolerância
  private readonly lembretesEnviados = new Map<string, number>();


  // Executa diariamente às 00:00:01 (§US05)
  @Cron('1 0 0 * * *')
  async cronGerarOsPreventivas() {
    if (!(await this.travar('gerar-os-preventivas', 1800))) return;
    return this.gerarOsPreventivas();
  }

  /** Chamado também manualmente (sem trava) pelo admin. */
  async gerarOsPreventivas() {
    this.logger.log('Cron preventivo iniciado');

    const agora = new Date();

    // Planos cujo prazo (dataFim) já passou deixam de ser ativos; os demais seguem ativos mesmo com todas as visitas geradas
    const encerrados = await this.prisma.planoManutencao.updateMany({
      where: { ativo: true, dataFim: { lt: inicioDoDiaBrasilia(agora) } },
      data: { ativo: false },
    });
    if (encerrados.count) this.logger.log(`${encerrados.count} plano(s) com prazo vencido encerrado(s)`);

    const planos = await this.prisma.planoManutencao.findMany({
      where: {
        ativo: true,
        proximaGeracao: { lte: agora },
        OR: [{ dataFim: null }, { dataFim: { gte: agora } }],
      },
      include: INCLUDE_GERACAO,
    });

    this.logger.log(`${planos.length} plano(s) elegível(is) encontrado(s)`);

    let geradas = 0;
    for (const plano of planos) {
      try {
        const r = await gerarOsDoPlano(this.prisma, this.agenda, this.logger, plano);
        geradas += r.geradas;
      } catch (err) {
        this.logger.error(`Falha ao gerar O.S. para plano ${plano.id}:`, err);
      }
    }

    this.logger.log(`Cron finalizado — ${geradas} O.S. gerada(s) no total`);
    return geradas;
  }

  // Gera as O.S. restantes de UM plano (botão "Gerar O.S." do plano)
  async gerarOsPlano(id: string) {
    const plano = await this.prisma.planoManutencao.findUnique({ where: { id }, include: INCLUDE_GERACAO });
    if (!plano) throw new NotFoundException('Plano não encontrado');
    const r = await gerarOsDoPlano(this.prisma, this.agenda, this.logger, plano);
    if (r.semCiclos) return { geradas: 0, mensagem: 'Nenhuma data restante para gerar.' };
    return { geradas: r.geradas, esgotado: r.esgotado };
  }

  // Executa diariamente às 08:00 — notifica admins sobre O.S. atrasadas
  @Cron('0 0 8 * * *')
  async notificarOsAtrasadas() {
    if (!(await this.travar('os-atrasadas', 1800))) return;
    const agora = new Date();
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) return;

    const atrasadas = await this.prisma.ordemServico.findMany({
      where: {
        status: { in: ['agendada', 'em_andamento'] },
        dataAgendamento: { lt: agora },
      },
      include: {
        ambiente: { include: { cliente: true } },
        tecnico: { select: { nome: true } },
      },
    });

    for (const os of atrasadas) {
      const diasAtraso = Math.floor((agora.getTime() - os.dataAgendamento.getTime()) / 86_400_000);
      const osNumero = os.numero != null ? `OS-${String(os.numero).padStart(4, '0')}` : `OS-${os.id.slice(0, 6).toUpperCase()}`;
      await this.notificacoes.notificarOsAtrasada({
        adminEmail,
        osNumero,
        clienteNome: os.ambiente.cliente.razaoSocial,
        ambienteNome: os.ambiente.nome,
        tecnicoNome: os.tecnico?.nome ?? null,
        diasAtraso,
      }).catch(() => null);
    }

    if (atrasadas.length > 0) {
      this.logger.log(`Notificações de atraso enviadas: ${atrasadas.length} O.S.`);
    }
  }

  // Executa diariamente às 07:00 — avalia regras de alerta
  @Cron('0 0 7 * * *')
  async avaliarAlertas() {
    if (!(await this.travar('avaliar-alertas', 1800))) return;
    const criados = await this.alertas.avaliarRegras();
    if (criados > 0) this.logger.log(`Alertas criados: ${criados}`);
  }

  // Executa diariamente às 08:30 — notifica clientes sobre O.S. agendadas para amanhã
  @Cron('0 30 8 * * *')
  async notificarOsProximas() {
    if (!(await this.travar('os-proximas', 1800))) return;
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    const inicioDia = new Date(amanha.getFullYear(), amanha.getMonth(), amanha.getDate(), 0, 0, 0);
    const fimDia    = new Date(amanha.getFullYear(), amanha.getMonth(), amanha.getDate(), 23, 59, 59, 999);

    const osAmanha = await this.prisma.ordemServico.findMany({
      where: {
        status: { in: ['agendada', 'aberta'] },
        dataAgendamento: { gte: inicioDia, lte: fimDia },
      },
      include: {
        ambiente: {
          include: {
            cliente: { select: { razaoSocial: true, telefone: true, usuario: { select: { email: true } } } },
          },
        },
        tecnico: { select: { nome: true } },
      },
    });

    let enviadas = 0;
    for (const os of osAmanha) {
      const clienteEmail = os.ambiente.cliente.usuario?.email;
      if (!clienteEmail) continue;
      const osNumero = os.numero != null
        ? `OS-${String(os.numero).padStart(4, '0')}`
        : `OS-${os.id.slice(0, 6).toUpperCase()}`;
      await this.notificacoes.notificarOsProxima({
        clienteEmail,
        clienteNome: os.ambiente.cliente.razaoSocial,
        clienteTelefone: os.ambiente.cliente.telefone,
        osNumero,
        ambienteNome: os.ambiente.nome,
        tecnicoNome: os.tecnico?.nome ?? null,
        dataAgendamento: os.dataAgendamento.toISOString(),
      }).catch(() => null);
      enviadas++;
    }
    if (enviadas > 0) this.logger.log(`Lembretes de O.S. enviados aos clientes: ${enviadas}`);
  }

  // Executa diariamente às 08:45 — notifica clientes sobre contratos vencendo
  @Cron('0 45 8 * * *')
  async notificarContratosVencendo() {
    if (!(await this.travar('contratos-vencendo', 1800))) return;
    const agora = new Date();
    const em30Dias = new Date(agora);
    em30Dias.setDate(em30Dias.getDate() + 30);

    const contratos = await this.prisma.contrato.findMany({
      where: {
        ativo: true,
        vigenciaFim: { gte: agora, lte: em30Dias },
      },
      include: {
        cliente: { select: { razaoSocial: true, telefone: true, usuario: { select: { email: true } } } },
      },
    });

    const substituidos = await idsSubstituidos(this.prisma, contratos);
    let enviadas = 0;
    for (const contrato of contratos) {
      if (substituidos.has(contrato.id)) continue; // já renovado: não avisa vencimento
      const clienteEmail = contrato.cliente.usuario?.email;
      if (!clienteEmail) continue;

      const diasRestantes = Math.ceil(
        (contrato.vigenciaFim.getTime() - agora.getTime()) / 86_400_000,
      );
      if (![30, 14, 7, 3, 1].includes(diasRestantes)) continue;

      await this.notificacoes.notificarContratoVencendo({
        clienteEmail,
        clienteNome: contrato.cliente.razaoSocial,
        clienteTelefone: contrato.cliente.telefone,
        contratoDescricao: contrato.descricao,
        diasRestantes,
        dataFim: contrato.vigenciaFim.toISOString(),
      }).catch(() => null);
      enviadas++;
    }
    if (enviadas > 0) this.logger.log(`Alertas de contrato vencendo enviados: ${enviadas}`);
  }

  /**
   * A cada minuto: avisa no celular/navegador (Web Push) quem tem evento começando, mesmo com o app fechado.
   * Usa as antecedências do próprio evento ou, se não tiver, as de quem é avisado (padrão 30 min).
   */
  @Cron('0 * * * * *')
  async lembretesDeEventos() {
    if (!(await this.travar('lembretes-eventos', 45))) return;
    try {
      const agora = Date.now();
      for (const [k, t] of this.lembretesEnviados) if (t < agora - 3 * 3600_000) this.lembretesEnviados.delete(k);

      const eventos = await this.prisma.eventoAgenda.findMany({
        where: {
          diaInteiro: false,
          avisar: true,
          inicio: { gt: new Date(agora), lte: new Date(agora + (24 * 60 + 2) * 60_000) },
        },
        select: {
          id: true, empresaId: true, titulo: true, inicio: true, avisosMinutos: true, tecnicoId: true, ordemServicoId: true,
          ordemServico: { select: { status: true, auxiliares: { select: { tecnicoId: true } } } },
          cliente: { select: { razaoSocial: true, nomeFantasia: true } },
        },
        take: 2000,
      });
      if (!eventos.length) return;

      // administradores com aviso ativado em algum aparelho recebem os eventos da empresa (agenda completa)
      const assinAdmins = await this.prisma.pushAssinatura.findMany({
        where: { usuario: { tipo: 'admin' } },
        select: { usuarioId: true, usuario: { select: { empresaId: true } } },
      });
      const adminsPorEmpresa = new Map<string | null, Set<string>>();
      for (const a of assinAdmins) {
        const k = a.usuario.empresaId ?? null;
        if (!adminsPorEmpresa.has(k)) adminsPorEmpresa.set(k, new Set());
        adminsPorEmpresa.get(k)!.add(a.usuarioId);
      }
      const admins = new Set(assinAdmins.map((a) => a.usuarioId));
      const alvos = (e: (typeof eventos)[number]) =>
        [...new Set([
          e.tecnicoId, ...(e.ordemServico?.auxiliares.map((a) => a.tecnicoId) ?? []),
          ...(adminsPorEmpresa.get(e.empresaId ?? null) ?? []),
        ].filter((x): x is string => !!x))];
      const usuarioIds = [...new Set(eventos.flatMap(alvos))];
      const usuarios = await this.prisma.usuario.findMany({ where: { id: { in: usuarioIds } }, select: { id: true, avisosAgenda: true } });
      const padrao = new Map(usuarios.map((u) => [u.id, u.avisosAgenda?.length ? u.avisosAgenda : [30]]));

      let enviados = 0;
      for (const e of eventos) {
        const st = e.ordemServico?.status;
        if (st === 'concluida' || st === 'cancelada') continue;
        const falta = (e.inicio.getTime() - agora) / 60_000;
        for (const uid of alvos(e)) {
          const lista = e.avisosMinutos.length ? e.avisosMinutos : (padrao.get(uid) ?? [30]);
          // antecedência "da vez": a menor que já foi alcançada, dentro de 2 min de tolerância (o ciclo é de 1 min)
          const m = [...lista].sort((a, b) => a - b).find((x) => falta <= x && falta > x - 2);
          if (m === undefined) continue;
          const chave = `${uid}|${e.id}|${e.inicio.toISOString()}|${m}`;
          if (this.lembretesEnviados.has(chave)) continue;
          this.lembretesEnviados.set(chave, agora);
          const hora = e.inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
          const cliente = e.cliente?.nomeFantasia || e.cliente?.razaoSocial;
          void this.push.notificar([uid], {
            titulo: e.titulo,
            corpo: `Começa às ${hora} — em ${Math.max(1, Math.ceil(falta))} min${cliente ? ` · ${cliente}` : ''}`,
            url: admins.has(uid) ? '/agenda' : e.ordemServicoId ? `/minhas-os/${e.ordemServicoId}` : '/minha-agenda',
            tag: `evento-${e.id}`,
          });
          enviados++;
        }
      }
      if (enviados) this.logger.log(`Lembretes de eventos enviados: ${enviados}`);
    } catch (err) {
      this.logger.warn(`Lembretes de eventos falharam: ${err instanceof Error ? err.message : err}`);
    }
  }
}
