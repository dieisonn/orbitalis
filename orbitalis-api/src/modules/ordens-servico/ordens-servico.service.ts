import { enderecoDaOs, lerEnderecos } from '../../common/enderecos';
import { MOTIVOS_CANCELAMENTO, respDoMotivo } from './cancelamento';
import * as bcrypt from 'bcrypt';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { OsOrigem, OsStatus, Prisma } from '@prisma/client';
import { getTenantId } from '../../common/tenant.context';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrdemServicoDto } from './dto/create-os.dto';
import { SincronizarOsDto } from './dto/sincronizar-os.dto';
import { AtribuirTecnicoLoteDto } from './dto/atribuir-lote.dto';
import { TriarOsDto } from './dto/triar-os.dto';
import { NotificacoesService } from '../notificacoes/notificacoes.service';
import { AgendaService } from '../agenda/agenda.service';
import { PushService } from '../push/push.service';
import { resolverChecklistItens } from '../../common/checklist-resolver';
import { calcularTotais } from '../orcamentos/orcamento-totais';
import { ambienteVarios } from '../cron/geracao-preventiva';
import { AdicionarFotoDto } from './dto/foto-auxiliares.dto';
import { randomUUID } from 'crypto';
import { idsSubstituidos } from '../contratos/situacao-contrato';
import { ArmazenamentoService, chaveFoto } from '../armazenamento/armazenamento.service';
import { FOTO_MAX_BYTES, FOTOS_MAX_POR_OS, OS_ENCERRADA, bytesDeImagemValidos } from './foto-bytes';

const AMBIENTE_PADRAO = 'Sem local definido';

/** Dia de hoje no Brasil (UTC-3) como data à meia-noite UTC — mesma convenção de OrdemServico.dataAgendamento. */
function inicioHojeBR(): Date {
  const d = new Date(Date.now() - 3 * 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

const PRIORIDADES_OS = ['baixa', 'normal', 'alta', 'urgente'];

@Injectable()
export class OrdensServicoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificacoes: NotificacoesService,
    private readonly agenda: AgendaService,
    private readonly push: PushService,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  private osNumeroFormatado(os: any): string {
    const sigla = os.tipoServico?.sigla ?? 'OS';
    const num = os.numero != null ? String(os.numero).padStart(4, '0') : os.id.slice(0, 6).toUpperCase();
    return `${sigla}-${num}`;
  }

  /** Técnico responsável ou auxiliar da O.S. */
  private async tecnicoAtende(os: { id: string; tecnicoId: string | null }, userId: string, db: Pick<PrismaService, 'ordemServicoAuxiliar'> = this.prisma): Promise<boolean> {
    if (os.tecnicoId === userId) return true;
    return !!(await db.ordemServicoAuxiliar.findFirst({ where: { ordemServicoId: os.id, tecnicoId: userId }, select: { id: true } }));
  }

  /** Aviso no celular para responsável e auxiliares. */
  private async avisarEquipe(osId: string, titulo: string, corpo: string, extras: (string | null | undefined)[] = []) {
    const os = await this.prisma.ordemServico.findUnique({
      where: { id: osId },
      select: { tecnicoId: true, auxiliares: { select: { tecnicoId: true } } },
    });
    if (!os) return;
    await this.push.notificar([os.tecnicoId, ...os.auxiliares.map((a) => a.tecnicoId), ...extras], { titulo, corpo, url: `/minhas-os/${osId}`, tag: `os-${osId}` });
  }

  private async descricaoParaAviso(osId: string): Promise<string> {
    const o = await this.prisma.ordemServico.findUnique({
      where: { id: osId },
      select: { numero: true, id: true, tipoServico: { select: { sigla: true } }, ambiente: { select: { nome: true, cliente: { select: { razaoSocial: true, nomeFantasia: true } } } } },
    });
    if (!o) return 'O.S.';
    const cli = o.ambiente.cliente.nomeFantasia || o.ambiente.cliente.razaoSocial;
    return `${this.osNumeroFormatado(o)} · ${cli}`;
  }

  // Ambiente padrão do cliente para O.S. abertas sem local específico (visita técnica, orçamento...).
  // Criado na primeira vez e reaproveitado depois; o usuário pode renomear/completar em Ambientes.
  private async ambientePadrao(clienteId: string): Promise<string> {
    const cliente = await this.prisma.cliente.findFirst({
      where: { id: clienteId, deletedAt: null },
      select: { id: true, endereco: true },
    });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    const existente = await this.prisma.ambiente.findFirst({
      where: { clienteId, nome: AMBIENTE_PADRAO, deletedAt: null },
      select: { id: true },
    });
    if (existente) return existente.id;
    const novo = await this.prisma.ambiente.create({
      data: {
        clienteId,
        nome: AMBIENTE_PADRAO,
        localizacaoInterna: cliente.endereco || AMBIENTE_PADRAO,
        metrosQuadrados: 0,
        capacidadeTermica: 'A definir',
      },
      select: { id: true },
    });
    return novo.id;
  }

  // POST /ordens-servico (§6.1 + §6.2)
  // 1. Cria a O.S. pai para o ambiente
  // 2. Varre os equipamentos do ambiente e cria os itens filhos
  // 3. Faz deep copy do checklist ativo para cada item (snapshot)
  async create(dto: CreateOrdemServicoDto, user?: { id: string; role: string }) {
    // Portal do cliente sempre escolhe um ambiente seu (evita criar ambiente em cliente alheio)
    if (user?.role === 'cliente' && !dto.ambienteId) throw new NotFoundException('Ambiente não encontrado');
    const ambienteId = dto.ambienteId ?? (await this.ambientePadrao(dto.clienteId!));
    const ambiente = await this.prisma.ambiente.findUnique({
      where: { id: ambienteId },
      include: { equipamentos: { where: { deletedAt: null } } },
    });
    if (!ambiente) throw new NotFoundException('Ambiente não encontrado');

    // Cliente só abre chamado nos próprios ambientes e não escolhe técnico nem origem
    if (user?.role === 'cliente') {
      const dono = await this.prisma.cliente.findFirst({
        where: { id: ambiente.clienteId, usuarioId: user.id, deletedAt: null },
        select: { id: true },
      });
      if (!dono) throw new NotFoundException('Ambiente não encontrado');
      dto = { ...dto, origem: OsOrigem.portal_cliente, tecnicoId: undefined };
    }

    const enderecoValido = await this.validarEndereco(ambiente.clienteId, dto.enderecoId);
    const diasOs = this.normalizarDias(dto.dias);
    const multiDia = !!diasOs && diasOs.length >= 2;
    if (diasOs && diasOs.length === 1) { dto.dataAgendamento = diasOs[0].data; dto.horaInicio = diasOs[0].horaInicio ?? undefined; dto.horaFim = diasOs[0].horaFim ?? undefined; }

    if (dto.auxiliaresIds?.length && !dto.tecnicoId) throw new BadRequestException('Escolha o técnico responsável antes de adicionar ajudantes');

    // Status único de pendência: "aberta" (com ou sem técnico definido)
    const statusInicial: OsStatus = 'aberta';

    let equipamentosParaItens = ambiente.equipamentos;
    const escolhidos = Array.from(new Set([...(dto.equipamentosIds ?? []), ...(dto.equipamentoId ? [dto.equipamentoId] : [])]));
    if (escolhidos.length) {
      // Os equipamentos podem ser de qualquer ambiente do mesmo cliente (uma visita que atende várias salas)
      const doCliente = await this.prisma.equipamento.findMany({ where: { id: { in: escolhidos }, deletedAt: null, ambiente: { clienteId: ambiente.clienteId } } });
      if (doCliente.length !== escolhidos.length) throw new NotFoundException('Equipamento não encontrado neste cliente');
      equipamentosParaItens = escolhidos.map((eid) => doCliente.find((e) => e.id === eid)!);
    }

    // Checklist próprio do caso: escolhido pelo admin ou sugerido por tipo + tipo de serviço
    const snapshot = dto.semChecklist
      ? []
      : await resolverChecklistItens(this.prisma, {
          modeloChecklistId: dto.modeloChecklistId,
          tipo: dto.tipo ?? 'corretiva',
          tipoServicoId: dto.tipoServicoId,
        });

    // Orçamento de origem: precisa estar aprovado, sem O.S. e ser do mesmo cliente; traz os valores da mão de obra e das peças
    let orcOrigem: { id: string; valorMaoObra: number | null; valorPecas: number | null; numero: number; titulo: string } | null = null;
    if (dto.orcamentoId) {
      const orc = await this.prisma.orcamento.findUnique({ where: { id: dto.orcamentoId }, include: { itens: true } });
      if (!orc) throw new NotFoundException('Orçamento não encontrado');
      if (orc.status !== 'aprovado') throw new BadRequestException('Só é possível criar a O.S. de um orçamento aprovado');
      if (orc.ordemServicoId) throw new BadRequestException('Este orçamento já tem O.S.');
      if (orc.clienteId !== ambiente.clienteId) throw new BadRequestException('O cliente da O.S. precisa ser o do orçamento');
      const t = calcularTotais(orc.itens, orc.descontoTipo, Number(orc.desconto), Number(orc.frete));
      const fator = t.subtotal > 0 ? (t.subtotal - t.descontoValor) / t.subtotal : 1;
      const soma = (cat: string) => Math.round(orc.itens.filter((i) => i.categoria === cat).reduce((a, i) => a + Number(i.quantidade) * Number(i.precoUnitario), 0) * fator * 100) / 100;
      orcOrigem = { id: orc.id, valorMaoObra: soma('servico') || null, valorPecas: soma('peca') || null, numero: orc.numero, titulo: orc.titulo };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const os = await tx.ordemServico.create({
        data: {
          ambienteId:        ambiente.id,
          tecnicoId:         dto.tecnicoId,
          // Sem equipamento ainda: o checklist escolhido fica guardado e vale para o que o técnico identificar na execução
          ...(equipamentosParaItens.length === 0 && Array.isArray(snapshot) && snapshot.length ? { checklistPendente: snapshot as any } : {}),
          ...(orcOrigem ? { valorMaoObra: orcOrigem.valorMaoObra, valorPecas: orcOrigem.valorPecas } : {}),
          status:            statusInicial,
          tipo:              dto.tipo ?? 'corretiva',
          ...(dto.prioridade ? { prioridade: dto.prioridade } : {}),
          origem:            dto.origem,
          dataAgendamento:   new Date(multiDia ? diasOs![0].data : dto.dataAgendamento),
          observacoesGerais: dto.observacoesGerais,
          tipoServicoId:     dto.tipoServicoId ?? null,
          tiposServicoExtras: this.extrasValidos(dto.tipoServicoId, dto.tiposServicoExtras),
          enderecoId:        enderecoValido ?? null,
          horaInicio:        (multiDia ? diasOs![0].horaInicio : dto.horaInicio) ?? null,
          horaFim:           (multiDia ? diasOs![0].horaFim : dto.horaFim) ?? null,
        },
      });
      if (multiDia) await this.gravarDias(tx, os.id, diasOs!);

      if (orcOrigem) {
        const { count } = await tx.orcamento.updateMany({ where: { id: orcOrigem.id, ordemServicoId: null }, data: { ordemServicoId: os.id, ambienteId: ambiente.id } });
        if (count === 0) throw new BadRequestException('Este orçamento já tem O.S.');
      }

      if (equipamentosParaItens.length > 0) {
        await tx.ordemServicoItem.createMany({
          data: equipamentosParaItens.map((eq) => ({
            ordemServicoId: os.id,
            equipamentoId: eq.id,
            statusItem: 'pendente',
            checklistSnapshot: snapshot,
          })),
        });
      }

      return tx.ordemServico.findUnique({
        where: { id: os.id },
        include: {
          itens:       { include: { equipamento: { select: { nome: true } } } },
          ambiente:    { include: { cliente: { select: { razaoSocial: true, telefone: true } } } },
          tecnico:     { select: { nome: true } },
          tipoServico: { select: { sigla: true } },
        },
      });
    });

    if (result && dto.auxiliaresIds?.length) await this.definirAuxiliares(result.id, dto.auxiliaresIds);

    // Avisa o técnico quando a O.S. já nasce com técnico definido
    if (result && dto.tecnicoId) {
      this.prisma.usuario
        .findFirst({ where: { id: dto.tecnicoId, tipo: 'tecnico' }, select: { email: true, nome: true } })
        .then((tec) => {
          if (!tec) return;
          const osNumero = result.numero != null
            ? `OS-${String(result.numero).padStart(4, '0')}`
            : `OS-${result.id.slice(0, 6).toUpperCase()}`;
          return this.notificacoes.notificarOsAgendada({
            tecnicoEmail: tec.email,
            tecnicoNome: tec.nome,
            osNumero,
            clienteNome: result.ambiente.cliente.razaoSocial,
            ambienteNome: result.ambiente.nome,
            dataAgendamento: dto.dataAgendamento,
          });
        })
        .catch(() => null);
    }

    // Evento na agenda do Orbitalis (título, endereço, descrição e duração vêm da O.S.)
    if (result) await this.agenda.sincronizarOs(result.id);

    return result;
  }

  // GET /ordens-servico/painel — dados do cockpit (contadores + atrasadas + taxa + ranking)
  async painel() {
    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const fimMes   = new Date(agora.getFullYear(), agora.getMonth() + 1, 0, 23, 59, 59, 999);
    const ha30Dias = new Date(agora);
    ha30Dias.setDate(ha30Dias.getDate() - 30);
    const em30Dias = new Date(agora);
    em30Dias.setDate(em30Dias.getDate() + 30);
    const em60Dias = new Date(agora);
    em60Dias.setDate(em60Dias.getDate() + 60);
    const em90Dias = new Date(agora);
    em90Dias.setDate(em90Dias.getDate() + 90);
    const ha90Dias = new Date(agora);
    ha90Dias.setDate(ha90Dias.getDate() - 90);

    const [contagens, atrasadas, totalMes, concluidasMes, tecnicos, itensComTipo, planosRaw, custoMesRaw, osCorretivas, osConcluidas180, tempoMedioRaw, osSemTecnicoRaw] =
      await Promise.all([
        // Contagem por status (total geral)
        this.prisma.ordemServico.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),

        // O.S. com dataAgendamento no passado e ainda abertas/agendadas
        this.prisma.ordemServico.count({
          where: {
            dataAgendamento: { lt: inicioHojeBR() },
            status: { in: ['aberta', 'agendada', 'em_andamento'] },
          },
        }),

        // Total de O.S. agendadas para o mês atual
        this.prisma.ordemServico.count({
          where: { dataAgendamento: { gte: inicioMes, lte: fimMes } },
        }),

        // O.S. concluídas com agendamento no mês atual
        this.prisma.ordemServico.count({
          where: {
            dataAgendamento: { gte: inicioMes, lte: fimMes },
            status: 'concluida',
          },
        }),

        // Técnicos: todas as O.S. para calcular carga detalhada
        this.prisma.usuario.findMany({
          where: { tipo: 'tecnico' },
          select: {
            id: true,
            nome: true,
            email: true,
            ordensComoTecnico: {
              select: {
                status: true,
                dataAgendamento: true,
                dataConclusao: true,
              },
            },
          },
        }),

        // O.S. items com tipo do equipamento (todas as O.S., para contagem por tipo)
        this.prisma.ordemServicoItem.findMany({
          select: { equipamento: { select: { tipoEquipamento: true } } },
        }),

        // Planos vencendo em até 90 dias (inclui inativos para alertar renovação)
        this.prisma.planoManutencao.findMany({
          where: {
            dataFim: { gte: agora, lte: em90Dias },
            contratoId: null, // plano de contrato vence junto com o contrato (abaixo)
          },
          select: {
            id: true,
            ativo: true,
            dataFim: true,
            cliente: { select: { nomeFantasia: true, razaoSocial: true } },
          },
          orderBy: { dataFim: 'asc' },
        }),

        // Custo total do mês (O.S. concluídas com dataAgendamento no mês)
        this.prisma.ordemServico.findMany({
          where: { dataAgendamento: { gte: inicioMes, lte: fimMes }, status: 'concluida' },
          select: { valorMaoObra: true, valorPecas: true },
        }),

        // Contagem de O.S. corretivas concluídas este mês
        this.prisma.ordemServico.count({
          where: { dataAgendamento: { gte: inicioMes, lte: fimMes }, tipo: 'corretiva' },
        }),

        // Total de O.S. concluídas nos últimos 180 dias (para taxa corretiva geral)
        this.prisma.ordemServico.count({
          where: { status: 'concluida', dataConclusao: { gte: ha30Dias } },
        }),

        // Tempo médio de atendimento (agendamento → conclusão) do mês
        this.prisma.ordemServico.findMany({
          where: {
            status: 'concluida',
            dataConclusao: { gte: inicioMes, lte: fimMes },
            dataInicio: { not: null },
          },
          select: { dataAgendamento: true, dataConclusao: true },
        }),

        // O.S. sem técnico atribuído (aberta/agendada)
        this.prisma.ordemServico.findMany({
          where: { status: { in: ['aberta', 'agendada'] }, tecnicoId: null },
          select: {
            id: true,
            numero: true,
            tipo: true,
            dataAgendamento: true,
            ambiente: {
              select: {
                nome: true,
                cliente: { select: { nomeFantasia: true, razaoSocial: true } },
              },
            },
          },
          orderBy: { dataAgendamento: 'asc' },
          take: 10,
        }),
      ]);

    const porStatus = contagens.reduce(
      (acc, item) => ({ ...acc, [item.status]: item._count._all }),
      {} as Record<string, number>,
    );

    const eficiencias = await this.eficienciaPorTecnico().catch(() => new Map<string, { previsto: number; realizado: number; avaliadas: number }>());
    const porTecnico = tecnicos
      .map((t) => {
        const ativas    = t.ordensComoTecnico.filter((o) =>
          ['aberta', 'agendada', 'em_andamento'].includes(o.status),
        );
        const concluídasUltimoMes = t.ordensComoTecnico.filter(
          (o) => o.status === 'concluida' && o.dataConclusao && o.dataConclusao >= ha30Dias,
        ).length;
        const atrasadasTec = ativas.filter(
          (o) => ['aberta', 'agendada', 'em_andamento'].includes(o.status) && o.dataAgendamento < inicioHojeBR(),
        ).length;
        const aIniciar = ativas.filter(
          (o) => o.status === 'aberta' && o.dataAgendamento >= agora,
        ).length;

        return {
          tecnicoId: t.id,
          nome: t.nome ?? t.email,
          email: t.email,
          eficiencia: (() => { const e = eficiencias.get(t.id); return e && e.realizado > 0 ? Math.round((e.previsto / e.realizado) * 100) : null; })(),
          previstoMin: Math.round(eficiencias.get(t.id)?.previsto ?? 0),
          realizadoMin: Math.round(eficiencias.get(t.id)?.realizado ?? 0),
          osAvaliadas: eficiencias.get(t.id)?.avaliadas ?? 0,
          total: ativas.length,
          concluiuUltimoMes: concluídasUltimoMes,
          atrasadas: atrasadasTec,
          aIniciar,
        };
      })
      .filter((t) => t.total > 0 || t.concluiuUltimoMes > 0)
      .sort((a, b) => b.total - a.total);

    const porTipoEquipamento = itensComTipo.reduce(
      (acc, item) => {
        const tipo = item.equipamento?.tipoEquipamento ?? 'Outros';
        acc[tipo] = (acc[tipo] ?? 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    // Vencimentos: contratos (data de fim da vigência) + planos avulsos, sem contrato
    const contratosRaw = await this.prisma.contrato.findMany({
      where: { ativo: true, vigenciaFim: { gte: agora, lte: em90Dias } },
      select: { id: true, clienteId: true, descricao: true, vigenciaInicio: true, vigenciaFim: true, cliente: { select: { nomeFantasia: true, razaoSocial: true } }, renovacoes: { select: { id: true } } },
    });
    const contratosSubst = await idsSubstituidos(this.prisma, contratosRaw);
    const vencimentos = [
      ...contratosRaw
        .filter((c) => c.renovacoes.length === 0 && !contratosSubst.has(c.id))
        .map((c) => ({ id: c.id, tipo: 'contrato' as const, dataFim: c.vigenciaFim, ativo: true, cliente: c.cliente.nomeFantasia ?? c.cliente.razaoSocial })),
      ...planosRaw.map((p) => ({ id: p.id, tipo: 'plano' as const, dataFim: p.dataFim!, ativo: p.ativo, cliente: p.cliente.nomeFantasia ?? p.cliente.razaoSocial })),
    ].sort((x, y) => x.dataFim.getTime() - y.dataFim.getTime());
    const planosVencendo = {
      vermelho: vencimentos.filter((p) => p.dataFim <= em30Dias),
      amarelo: vencimentos.filter((p) => p.dataFim > em30Dias && p.dataFim <= em60Dias),
      verde: vencimentos.filter((p) => p.dataFim > em60Dias),
    };

    const custoTotalMes = custoMesRaw.reduce((s, o) => {
      return s + Number(o.valorMaoObra ?? 0) + Number(o.valorPecas ?? 0);
    }, 0);

    const taxaCorretivas = totalMes > 0 ? Math.round((osCorretivas / totalMes) * 100) : 0;

    const tempoMedioAtendimento = tempoMedioRaw.length > 0
      ? Math.round(
          tempoMedioRaw.reduce((s, o) => {
            // Concluir antes da data agendada não gera tempo negativo
            const dias = Math.max(0, (o.dataConclusao!.getTime() - o.dataAgendamento.getTime()) / 86_400_000);
            return s + dias;
          }, 0) / tempoMedioRaw.length,
        )
      : null;

    // Top 5 equipamentos com mais corretivas nos últimos 90 dias
    const topEquipRaw = await this.prisma.ordemServicoItem.groupBy({
      by: ['equipamentoId'],
      where: {
        equipamento: { deletedAt: null },
        ordemServico: { tipo: 'corretiva', dataConclusao: { gte: ha90Dias } },
      },
      _count: { equipamentoId: true },
      orderBy: { _count: { equipamentoId: 'desc' } },
      take: 5,
    });

    const topEquipDetalhes = topEquipRaw.length > 0
      ? await this.prisma.equipamento.findMany({
          where: { id: { in: topEquipRaw.map((e) => e.equipamentoId!).filter(Boolean) } },
          select: {
            id: true,
            nome: true,
            tipoEquipamento: true,
            ambiente: {
              select: { nome: true, cliente: { select: { nomeFantasia: true, razaoSocial: true } } },
            },
          },
        })
      : [];

    const topEquipamentos = topEquipRaw
      .filter((e) => e.equipamentoId)
      .map((e) => {
        const det = topEquipDetalhes.find((d) => d.id === e.equipamentoId);
        return {
          id: e.equipamentoId as string,
          nome: det?.nome ?? '—',
          tipoEquipamento: det?.tipoEquipamento ?? '',
          cliente: det?.ambiente?.cliente?.nomeFantasia ?? det?.ambiente?.cliente?.razaoSocial ?? '',
          totalCorretivas: e._count.equipamentoId,
        };
      });

    const osSemTecnico = osSemTecnicoRaw.map((os) => ({
      id: os.id,
      numero: os.numero,
      tipo: os.tipo,
      dataAgendamento: os.dataAgendamento,
      cliente: os.ambiente?.cliente?.nomeFantasia ?? os.ambiente?.cliente?.razaoSocial ?? '—',
      ambiente: os.ambiente?.nome ?? '—',
    }));

    return {
      porStatus,
      atrasadas,
      taxaConclusao: {
        concluidas: concluidasMes,
        total: totalMes,
        percentual: totalMes > 0 ? Math.round((concluidasMes / totalMes) * 100) : 0,
      },
      porTecnico,
      porTipoEquipamento,
      planosVencendo,
      custoTotalMes,
      taxaCorretivas,
      tempoMedioAtendimento,
      totalConcluidasRecente: osConcluidas180,
      topEquipamentos,
      osSemTecnico,
    };
  }

  // GET /ordens-servico/tecnico/:tecnicoId — fila do técnico (§US08)
  /** Eficiência do mês por técnico responsável: tempo previsto (agenda) ÷ tempo realizado (entrada → saída). */
  private async eficienciaPorTecnico() {
    const br = new Date(Date.now() - 3 * 3600_000);
    const inicioMes = new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), 1, 3, 0, 0));
    const fimMes = new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth() + 1, 1, 3, 0, 0));
    const concluidas = await this.prisma.ordemServico.findMany({
      where: { status: 'concluida', tecnicoId: { not: null }, dataConclusao: { gte: inicioMes, lt: fimMes } },
      select: {
        tecnicoId: true, dataInicio: true, dataConclusao: true,
        tipoServico: { select: { duracaoMinutos: true } },
        dias: { select: { horaInicio: true, horaFim: true } },
        eventos: { select: { inicio: true, fim: true, diaInteiro: true } },
      },
    });

    const minutos = (hhmm: string | null) => { if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
    const acc = new Map<string, { previsto: number; realizado: number; avaliadas: number }>();
    for (const o of concluidas) {
      // tempo realizado: entrada → saída registradas pelo técnico; em O.S. de vários dias, soma das entradas/saídas de cada dia
      let real: number | null = null;
      if (o.dias.length >= 2) {
        const partes = o.dias.map((d) => { const a = minutos(d.horaInicio), b = minutos(d.horaFim); return a !== null && b !== null && b > a ? b - a : null; });
        if (partes.every((x) => x !== null)) real = (partes as number[]).reduce((a, b) => a + b, 0);
      } else if (o.dataInicio && o.dataConclusao) {
        const m = (o.dataConclusao.getTime() - o.dataInicio.getTime()) / 60_000;
        if (m >= 1 && m <= 16 * 60) real = m;
      }
      if (real === null) continue;
      // tempo previsto: duração dos eventos da O.S. na agenda; sem evento, a duração padrão do tipo de serviço
      const doEvento = o.eventos.filter((e) => !e.diaInteiro).reduce((t, e) => t + (e.fim.getTime() - e.inicio.getTime()) / 60_000, 0);
      const prev = doEvento > 0 ? doEvento : (o.tipoServico?.duracaoMinutos ?? 0);
      if (prev <= 0) continue;
      const a = acc.get(o.tecnicoId!) ?? { previsto: 0, realizado: 0, avaliadas: 0 };
      a.previsto += prev; a.realizado += real; a.avaliadas++;
      acc.set(o.tecnicoId!, a);
    }
    return acc;
  }

  async findByTecnico(tecnicoId: string) {
    const lista = await this.prisma.ordemServico.findMany({
      where: {
        AND: [{ OR: [{ tecnicoId }, { auxiliares: { some: { tecnicoId } } }] }],
        // pendentes + as concluídas/canceladas dos últimos 60 dias (aba "Concluídas" do portal do técnico)
        OR: [
          { status: { in: ['aberta', 'agendada', 'em_andamento'] } },
          { status: { in: ['concluida', 'cancelada'] }, dataAgendamento: { gte: new Date(Date.now() - 60 * 86_400_000) } },
        ],
      },
      include: {
        itens: { include: { equipamento: true } },
        ambiente: { include: { cliente: true } },
        tipoServico: true,
        dias: { orderBy: { data: 'asc' } },
        tecnico: { select: { id: true, nome: true } },
      },
      orderBy: { dataAgendamento: 'asc' },
    });
    // Lista do técnico: cliente, endereço do atendimento e telefone, para ele ver quem/onde sem abrir a O.S.
    return lista.map((o) => ({ ...o, souAuxiliar: o.tecnicoId !== tecnicoId, enderecoServico: enderecoDaOs(o.ambiente.cliente, o.enderecoId) }));
  }

  // PATCH /ordens-servico/:id/sincronizar (§6.3 + §6.4)
  async sincronizar(id: string, dto: SincronizarOsDto, user?: { id: string; role: string }) {
    const resultado = await this.prisma.$transaction(async (tx) => {
      const os = await tx.ordemServico.findUnique({ where: { id } });
      if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
      // Técnico só executa as O.S. atribuídas a ele
      if (user?.role === 'tecnico' && !(await this.tecnicoAtende(os, user.id, tx))) {
        throw new NotFoundException('Ordem de Serviço não encontrada');
      }
      if (os.status === 'concluida') {
        throw new BadRequestException('Esta O.S. já foi concluída');
      }

      // Conflito de concorrência: Admin cancelou enquanto técnico trabalhava offline (§6.4)
      if (os.status === 'cancelada') {
        await tx.auditoriaConflitoSincronizacao.create({
          data: {
            ordemServicoId: id,
            payloadRejeitado: JSON.parse(JSON.stringify(dto)),
          },
        });
        throw new ConflictException(
          'Ordem de Serviço foi cancelada. Payload salvo em auditoria.',
        );
      }

      // Só aceita itens que pertencem a esta O.S.
      const itensDaOs = await tx.ordemServicoItem.findMany({
        where: { ordemServicoId: id },
        select: { id: true },
      });
      const idsValidos = new Set(itensDaOs.map((i) => i.id));
      if (dto.itens.some((i) => !idsValidos.has(i.itemId))) {
        throw new BadRequestException('Há itens que não pertencem a esta Ordem de Serviço');
      }

      // Atualiza cada item do checklist com os dados coletados offline
      for (const item of dto.itens) {
        await tx.ordemServicoItem.update({
          where: { id: item.itemId },
          data: {
            statusItem: item.statusItem,
            observacoesTecnicas: item.observacoesTecnicas,
            ...(item.checklist ? { checklistSnapshot: item.checklist as unknown as Prisma.InputJsonValue } : {}),
          },
        });
      }

      const todosItens = await tx.ordemServicoItem.findMany({
        where: { ordemServicoId: id },
      });
      // O.S. sem equipamento (visita) não tem itens: só encerra quando o técnico pede
      const todasConcluidas = todosItens.length > 0 ? todosItens.every((i) => i.statusItem === 'concluido') : dto.concluir === true;

      // Entrada/saída: o técnico pode informar o horário real; sem isso vale o horário do envio
      const entrada = dto.entrada ? new Date(dto.entrada) : (os.dataInicio ?? new Date());
      const saida = dto.saida ? new Date(dto.saida) : new Date();
      if (saida.getTime() < entrada.getTime() && (todasConcluidas || dto.saida)) {
        throw new BadRequestException('A saída não pode ser anterior à entrada');
      }

      // Observação do técnico: o autor e o horário vêm do usuário autenticado, nunca do corpo da requisição
      let obsTecnico: Prisma.OrdemServicoUpdateInput = {};
      if (dto.observacoesTecnico !== undefined) {
        const texto = dto.observacoesTecnico.trim();
        if (!texto) {
          obsTecnico = { observacoesTecnico: null, observacoesTecnicoPor: null, observacoesTecnicoEm: null };
        } else if (texto !== (os.observacoesTecnico ?? '')) {
          const autor = user?.id ? await tx.usuario.findUnique({ where: { id: user.id }, select: { nome: true, email: true } }) : null;
          obsTecnico = {
            observacoesTecnico: texto,
            observacoesTecnicoPor: (autor?.nome ?? autor?.email ?? null)?.slice(0, 120) ?? null,
            observacoesTecnicoEm: new Date(),
          };
        }
      }

      return tx.ordemServico.update({
        where: { id },
        data: {
          ...obsTecnico,
          status: todasConcluidas ? 'concluida' : 'em_andamento',
          assinaturaBase64: dto.assinaturaBase64,
          observacoesGerais: dto.observacoesGerais,
          ...(dto.recebidoPor !== undefined ? { recebidoPor: dto.recebidoPor.trim() || null } : {}),
          dataInicio: entrada,
          dataConclusao: todasConcluidas ? saida : null,
        },
        include: { itens: true },
      });
    });
    await this.registrarHistorico(id, null, resultado.status, user, {
      ocorridoEm: resultado.dataConclusao ?? new Date(),
      observacao: resultado.status === 'concluida' ? 'Execução registrada pelo técnico' : 'Execução parcial registrada pelo técnico',
    });
    await this.agenda.sincronizarOs(id); // descrição do evento acompanha as observações
    return resultado;
  }

  // PATCH /ordens-servico/:id/concluir — Admin conclui com assinatura e dados de gás
  async concluir(
    id: string,
    data: { assinaturaBase64?: string; tipoGas?: string; quantidadeGasGramas?: number },
    user?: { id: string; role: string },
  ) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('O.S. não encontrada');
    if (os.status === 'cancelada') {
      throw new BadRequestException('Não é possível concluir uma O.S. cancelada');
    }
    const jaConcluida = os.status === 'concluida';
    if (!jaConcluida) await this.registrarHistorico(id, os.status, 'concluida', user, { ocorridoEm: os.dataConclusao ?? new Date() });

    const updated = await this.prisma.ordemServico.update({
      where: { id },
      data: {
        status: 'concluida',
        dataConclusao: os.dataConclusao ?? new Date(),
        ...(data.assinaturaBase64 !== undefined ? { assinaturaBase64: data.assinaturaBase64 } : {}),
        ...(data.tipoGas !== undefined ? { tipoGas: data.tipoGas } : {}),
        ...(data.quantidadeGasGramas !== undefined ? { quantidadeGasGramas: data.quantidadeGasGramas } : {}),
      },
      include: {
        itens: true,
        ambiente: { include: { cliente: { select: { razaoSocial: true, telefone: true, usuario: { select: { email: true } } } } } },
        tecnico: { select: { email: true, nome: true } },
      },
    });

    const clienteEmail = updated.ambiente.cliente.usuario?.email;
    if (clienteEmail && !jaConcluida) {
      const osNumero = updated.numero != null ? `OS-${String(updated.numero).padStart(4, '0')}` : `OS-${id.slice(0, 6).toUpperCase()}`;
      this.notificacoes.notificarOsConcluida({
        clienteEmail,
        clienteNome: updated.ambiente.cliente.razaoSocial,
        clienteTelefone: updated.ambiente.cliente.telefone,
        osNumero,
        ambienteNome: updated.ambiente.nome,
        tecnicoNome: updated.tecnico?.nome ?? null,
        dataConclusao: updated.dataConclusao?.toISOString() ?? new Date().toISOString(),
      }).catch(() => null);
    }

    return updated;
  }

  // POST /ordens-servico/evidencias/presigned-url (§API)
  // Emite URL pre-assinada S3 para upload direto pelo app móvel
  async presignedUrl(filename: string) {
    // TODO: integrar com AWS SDK S3 quando as credenciais estiverem configuradas
    // Retorna estrutura esperada pelo app mesmo sem credenciais em dev
    return {
      url: `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.S3_REGION}.amazonaws.com/${filename}`,
      expiresIn: 300,
    };
  }

  // GET /ordens-servico/meus — histórico do cliente autenticado
  async findMeus(usuarioId: string) {
    const cliente = await this.prisma.cliente.findFirst({
      where: { usuarioId, deletedAt: null },
    });
    if (!cliente) return [];

    return this.prisma.ordemServico.findMany({
      where: {
        ambiente: { clienteId: cliente.id },
      },
      include: {
        ambiente: { select: { nome: true } },
        tecnico: { select: { email: true, nome: true } },
        itens: { select: { id: true, statusItem: true } },
      },
      orderBy: { dataAgendamento: 'desc' },
    });
  }

  // GET /ordens-servico — listagem admin com filtros, busca e paginação
  async findAll(filters: {
    status?: OsStatus;
    tecnicoId?: string;
    clienteId?: string;
    dataInicio?: string;
    dataFim?: string;
    atrasadas?: boolean;
    prioridade?: string;
    q?: string;
    page?: number;
    perPage?: number;
    orderBy?: string;
  }) {
    const {
      status, tecnicoId, clienteId,
      dataInicio, dataFim, atrasadas, prioridade,
      q, page = 1, perPage = 20, orderBy = 'numero_desc',
    } = filters;

    const agora = new Date();
    const where: {
      status?: any; tecnicoId?: string | null; dataAgendamento?: any;
      ambiente?: any; OR?: any[];
    } = {};

    // Status / atrasadas (mutuamente exclusivos)
    if (atrasadas) {
      where.status = { in: ['aberta', 'agendada', 'em_andamento'] };
      where.dataAgendamento = { lt: inicioHojeBR() };
    } else if (status) {
      where.status = status;
    }

    if (tecnicoId === 'sem') where.tecnicoId = null;
    else if (tecnicoId) where.tecnicoId = tecnicoId;
    if (clienteId) where.ambiente = { clienteId };
    if (prioridade && PRIORIDADES_OS.includes(prioridade)) (where as any).prioridade = prioridade;

    // Date range (só se não for filtro "atrasadas")
    if (!atrasadas && (dataInicio || dataFim)) {
      where.dataAgendamento = {
        ...(dataInicio ? { gte: new Date(dataInicio) } : {}),
        ...(dataFim ? { lte: new Date(`${dataFim}T23:59:59`) } : {}),
      };
    }

    // Busca textual: ambiente, cliente
    if (q) {
      // Número da O.S. com ou sem sigla e zeros: "1013", "0123", "mc-1013", "mc1013"
      const m = /^\s*(?:([a-z]{1,6})[\s\-_.]*)?0*(\d{1,9})\s*$/i.exec(q);
      const porNumero: Prisma.OrdemServicoWhereInput[] = m
        ? [{ numero: Number(m[2]), ...(m[1] ? { tipoServico: { sigla: { equals: m[1], mode: 'insensitive' as const } } } : {}) }]
        : [];
      where.OR = [
        ...porNumero,
        { tipoServico: { nome: { contains: q, mode: 'insensitive' } } },
        { ambiente: { nome: { contains: q, mode: 'insensitive' } } },
        { ambiente: { cliente: { razaoSocial: { contains: q, mode: 'insensitive' } } } },
        { ambiente: { cliente: { nomeFantasia: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [data, total] = await Promise.all([
      this.prisma.ordemServico.findMany({
        where,
        include: {
          ambiente: {
            select: {
              nome: true,
              cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true, endereco: true, enderecosExtras: true } },
            },
          },
          tecnico:     { select: { id: true, email: true, nome: true } },
          itens:       { select: { id: true, statusItem: true } },
          tipoServico: { select: { sigla: true, nome: true, corHex: true } },
          dias:        { select: { data: true, horaInicio: true, horaFim: true }, orderBy: { data: 'asc' } },
        },
        orderBy: this.resolveOrderBy(orderBy),
        skip: (page - 1) * perPage,
        take: perPage,
      }),
      this.prisma.ordemServico.count({ where }),
    ]);

    const comTipos = await this.comTiposExtras(data);
    return { data: comTipos.map((o) => ({ ...o, enderecoServico: enderecoDaOs(o.ambiente.cliente, o.enderecoId) })), total, page, perPage };
  }

  // Valida e ordena os dias de trabalho; menos de 2 dias = O.S. de um dia só (sem lista)
  private normalizarDias(dias?: { data?: string; horaInicio?: string | null; horaFim?: string | null }[] | null) {
    if (!Array.isArray(dias)) return undefined;
    const lista = dias.map((d) => ({
      data: String(d?.data ?? '').slice(0, 10),
      horaInicio: d?.horaInicio ? String(d.horaInicio) : null,
      horaFim: d?.horaFim ? String(d.horaFim) : null,
    }));
    const datas = new Set<string>();
    for (const d of lista) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data) || Number.isNaN(new Date(d.data).getTime())) throw new BadRequestException('Data inválida em um dos dias de trabalho');
      if (datas.has(d.data)) throw new BadRequestException('Há dois dias de trabalho com a mesma data');
      datas.add(d.data);
      for (const h of [d.horaInicio, d.horaFim]) if (h && !/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) throw new BadRequestException('Horário inválido (use HH:MM)');
      if (d.horaInicio && d.horaFim && d.horaFim <= d.horaInicio) throw new BadRequestException(`A saída precisa ser depois da entrada (dia ${d.data.split('-').reverse().join('/')})`);
    }
    return lista.sort((a, b) => a.data.localeCompare(b.data));
  }

  // Grava os dias (substitui os anteriores, mantendo os que têm a mesma data para preservar os eventos da agenda)
  private async gravarDias(tx: any, osId: string, dias: { data: string; horaInicio: string | null; horaFim: string | null }[]) {
    const atuais: { id: string; data: Date }[] = await tx.ordemServicoDia.findMany({ where: { ordemServicoId: osId }, select: { id: true, data: true } });
    const novas = new Set(dias.map((d) => d.data));
    const remover = atuais.filter((a) => !novas.has(a.data.toISOString().slice(0, 10))).map((a) => a.id);
    if (remover.length) await tx.ordemServicoDia.deleteMany({ where: { id: { in: remover } } });
    for (const d of dias) {
      const ja = atuais.find((a) => a.data.toISOString().slice(0, 10) === d.data);
      if (ja) await tx.ordemServicoDia.update({ where: { id: ja.id }, data: { horaInicio: d.horaInicio, horaFim: d.horaFim } });
      else await tx.ordemServicoDia.create({ data: { ordemServicoId: osId, data: new Date(d.data), horaInicio: d.horaInicio, horaFim: d.horaFim } });
    }
  }

  // O endereço escolhido precisa existir no cadastro do cliente da O.S.
  private async validarEndereco(clienteId: string, enderecoId?: string | null): Promise<string | undefined> {
    if (!enderecoId) return undefined;
    const c = await this.prisma.cliente.findFirst({ where: { id: clienteId }, select: { enderecosExtras: true } });
    if (!lerEnderecos(c?.enderecosExtras).some((e) => e.id === enderecoId)) throw new BadRequestException('Endereço não encontrado no cadastro do cliente');
    return enderecoId;
  }

  // Sem repetidos e sem o próprio tipo principal
  private extrasValidos(principal: string | null | undefined, extras?: string[] | null): string[] {
    return [...new Set(extras ?? [])].filter((id) => id && id !== principal).slice(0, 8);
  }

  // Anexa os dados (sigla, nome, cor) dos tipos extras para as telas exibirem
  private async comTiposExtras<T extends { tiposServicoExtras?: string[] }>(lista: T[]): Promise<(T & { tiposServicoExtrasInfo: { id: string; sigla: string; nome: string; corHex: string }[] })[]> {
    const ids = [...new Set(lista.flatMap((o) => o.tiposServicoExtras ?? []))];
    const tipos = ids.length
      ? await this.prisma.tipoServico.findMany({ where: { id: { in: ids } }, select: { id: true, sigla: true, nome: true, corHex: true } })
      : [];
    const mapa = new Map(tipos.map((t) => [t.id, t]));
    return lista.map((o) => ({
      ...o,
      tiposServicoExtrasInfo: (o.tiposServicoExtras ?? []).map((id) => mapa.get(id)).filter((t): t is NonNullable<typeof t> => !!t),
    }));
  }

  /** `orderBy` no formato campo_asc|campo_desc (numero, cliente, status, tecnico, data, itens). Desempate sempre por número. */
  private resolveOrderBy(orderBy: string): object[] {
    const [campo, d] = orderBy.split('_');
    const dir: 'asc' | 'desc' = d === 'asc' ? 'asc' : 'desc';
    const mapa: Record<string, object> = {
      numero: { numero: dir },
      cliente: { ambiente: { cliente: { razaoSocial: dir } } },
      status: { status: dir },
      tecnico: { tecnico: { nome: dir } },
      data: { dataAgendamento: dir },
      itens: { itens: { _count: dir } },
    };
    return [mapa[campo] ?? { numero: 'desc' }, { numero: 'desc' }];
  }

  async findOne(id: string, user?: { id: string; role: string }) {
    const os = await this.prisma.ordemServico.findUnique({
      where: { id },
      include: {
        itens:       { include: { equipamento: { include: { ambiente: { select: { id: true, nome: true, localizacaoInterna: true } } } } } },
        ambiente:    { include: { cliente: true } },
        tecnico:     { select: { id: true, email: true, nome: true } },
        auxiliares:  { select: { tecnicoId: true, tecnico: { select: { id: true, nome: true, email: true } } } },
        tipoServico: true,
        dias:        { orderBy: { data: 'asc' } },
        historico:   { orderBy: { ocorridoEm: 'asc' } },
      },
    });

    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');

    // Cliente só enxerga O.S. dos próprios ambientes. Responde "não encontrada"
    // (e não "proibido") para não revelar que o id existe.
    if (user?.role === 'tecnico' && os.tecnicoId !== user.id && !os.auxiliares.some((a) => a.tecnicoId === user.id)) {
      throw new NotFoundException('Ordem de Serviço não encontrada');
    }
    if (user?.role === 'cliente' && os.ambiente.cliente.usuarioId !== user.id) {
      throw new NotFoundException('Ordem de Serviço não encontrada');
    }

    // o histórico interno (quem mexeu, observações) não vai para o portal do cliente
    const [comExtrasBase] = await this.comTiposExtras([os]);
    const comExtras = { ...comExtrasBase, enderecoServico: enderecoDaOs(os.ambiente.cliente, os.enderecoId) };
    if (user?.role === 'cliente') return { ...comExtras, historico: [] };
    // rastreio comercial (visita → orçamento → O.S. de execução): só para a equipe interna
    if (user?.role === 'tecnico') return comExtras;
    return { ...comExtras, rastreio: await this.rastreio(id) };
  }

  /** Orçamentos gerados por esta visita e o orçamento (e visita) que originou esta O.S. */
  private async rastreio(osId: string) {
    const resumo = { id: true, numero: true, titulo: true, status: true } as const;
    const [geradosPorEstaVisita, origem] = await Promise.all([
      this.prisma.orcamento.findMany({ where: { visitaOrigemId: osId }, orderBy: { numero: 'asc' }, select: { ...resumo, ordemServico: { select: { id: true, numero: true, status: true, tipoServico: { select: { sigla: true } } } } } }),
      this.prisma.orcamento.findFirst({ where: { ordemServicoId: osId }, select: { ...resumo, visitaOrigemId: true } }),
    ]);
    const visita = origem?.visitaOrigemId
      ? await this.prisma.ordemServico.findFirst({ where: { id: origem.visitaOrigemId }, select: { id: true, numero: true, status: true, tipoServico: { select: { sigla: true } } } })
      : null;
    return {
      orcamentosGerados: geradosPorEstaVisita,
      orcamentoOrigem: origem ? { id: origem.id, numero: origem.numero, titulo: origem.titulo, status: origem.status, visita } : null,
    };
  }

  // PATCH /ordens-servico/:id/triar — Admin despacha a O.S. para o técnico (§US07)
  // Define técnico e data de uma O.S. aberta (o status continua "aberta")
  async triar(id: string, dto: TriarOsDto, user?: { id: string; role: string }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');

    if (os.status !== 'aberta') {
      throw new BadRequestException(
        `Triagem só é permitida em O.S. com status "aberta". Status atual: "${os.status}"`,
      );
    }

    const tecnico = await this.prisma.usuario.findFirst({
      where: { id: dto.tecnicoId, tipo: 'tecnico' },
    });
    if (!tecnico) throw new NotFoundException('Técnico não encontrado');

    const updated = await this.prisma.ordemServico.update({
      where: { id },
      data: {
        tecnicoId: dto.tecnicoId,
        dataAgendamento: new Date(dto.dataAgendamento),
      },
      include: {
        ambiente: { include: { cliente: true } },
        tecnico: { select: { id: true, email: true, nome: true } },
        itens: { select: { id: true, statusItem: true } },
      },
    });

    await this.registrarHistorico(id, os.status, 'aberta', user, { observacao: 'Triagem: técnico e data definidos' });
    await this.agenda.sincronizarOs(id);

    const osNumero = updated.numero != null ? `OS-${String(updated.numero).padStart(4, '0')}` : `OS-${id.slice(0, 6).toUpperCase()}`;
    this.notificacoes.notificarOsAgendada({
      tecnicoEmail: tecnico.email,
      tecnicoNome: tecnico.nome,
      osNumero,
      clienteNome: updated.ambiente.cliente.razaoSocial,
      ambienteNome: updated.ambiente.nome,
      dataAgendamento: dto.dataAgendamento,
    }).catch(() => null);
    void this.avisarEquipe(id, 'Nova O.S. para você', await this.descricaoParaAviso(id));

    return updated;
  }

  // PATCH /ordens-servico/:id/cancelar — Admin cancela
  /** Cancelamento sempre leva motivo; quando a causa é da empresa (ou "outro"), a explicação é obrigatória para ficar documentado. */
  private validarCancelamento(motivo?: string, detalhe?: string | null) {
    if (!motivo || !MOTIVOS_CANCELAMENTO[motivo]) throw new BadRequestException('Informe o motivo do cancelamento');
    const texto = (detalhe ?? '').trim();
    if ((respDoMotivo(motivo) === 'empresa' || motivo === 'outro') && texto.length < 5) {
      throw new BadRequestException('Explique o que aconteceu (mínimo de 5 caracteres) para documentar o cancelamento');
    }
    if (texto.length > 2000) throw new BadRequestException('Explicação muito longa (máximo 2000 caracteres)');
    return { motivo, detalhe: texto || null };
  }

  private obsCancelamento(c: { motivo: string; detalhe: string | null }) {
    return `Cancelada: ${MOTIVOS_CANCELAMENTO[c.motivo].label}${c.detalhe ? ` — ${c.detalhe}` : ''}`;
  }

  async cancelar(id: string, user?: { id: string; role: string }, dto?: { motivo?: string; detalhe?: string | null }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    if (os.status === 'concluida') {
      throw new BadRequestException('Não é possível cancelar uma O.S. já concluída');
    }
    const c = this.validarCancelamento(dto?.motivo, dto?.detalhe);

    const cancelada = await this.prisma.ordemServico.update({
      where: { id },
      data: { status: 'cancelada', cancelamentoMotivo: c.motivo, cancelamentoDetalhe: c.detalhe, canceladaEm: new Date() },
    });
    await this.registrarHistorico(id, os.status, 'cancelada', user, { observacao: this.obsCancelamento(c) });
    void this.avisarEquipe(id, 'O.S. cancelada', `${await this.descricaoParaAviso(id)} foi cancelada.`);
    return cancelada;
  }

  // GET /ordens-servico/cancelamentos?de&ate — cancelamentos por motivo e por responsável (empresa x cliente)
  async relatorioCancelamentos(de?: string, ate?: string) {
    const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const ok = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00-03:00`).getTime());
    const d1 = ok(de) ? de! : new Date(Date.now() - 3 * 3600_000 - 89 * 86_400_000).toISOString().slice(0, 10);
    const d2 = ok(ate) ? ate! : hoje;
    const lista = await this.prisma.ordemServico.findMany({
      where: { status: 'cancelada', canceladaEm: { gte: new Date(`${d1}T00:00:00-03:00`), lt: new Date(new Date(`${d2}T00:00:00-03:00`).getTime() + 86_400_000) } },
      select: { id: true, numero: true, cancelamentoMotivo: true, cancelamentoDetalhe: true, canceladaEm: true, tipoServico: { select: { sigla: true } }, tecnico: { select: { nome: true } }, ambiente: { select: { cliente: { select: { razaoSocial: true, nomeFantasia: true } } } } },
      orderBy: { canceladaEm: 'desc' },
    });
    const porMotivo = new Map<string, number>();
    const porResp = { empresa: 0, cliente: 0, outro: 0, semMotivo: 0 };
    for (const o of lista) {
      const m = o.cancelamentoMotivo ?? 'sem_motivo';
      porMotivo.set(m, (porMotivo.get(m) ?? 0) + 1);
      const r = respDoMotivo(o.cancelamentoMotivo);
      if (r) porResp[r]++; else porResp.semMotivo++;
    }
    return {
      periodo: { de: d1, ate: d2 },
      total: lista.length,
      porResponsavel: porResp,
      porMotivo: Array.from(porMotivo, ([codigo, qtd]) => ({ codigo, label: MOTIVOS_CANCELAMENTO[codigo]?.label ?? 'Sem motivo registrado (antes desta função)', resp: respDoMotivo(codigo), qtd })).sort((a, b) => b.qtd - a.qtd),
      ordens: lista.map((o) => ({
        id: o.id, numero: o.numero, sigla: o.tipoServico?.sigla ?? 'OS', motivo: o.cancelamentoMotivo, detalhe: o.cancelamentoDetalhe, canceladaEm: o.canceladaEm,
        cliente: o.ambiente.cliente.nomeFantasia || o.ambiente.cliente.razaoSocial, tecnico: o.tecnico?.nome ?? null,
      })),
    };
  }

  // Registra no histórico a mudança de status (quando aconteceu, quem registrou e por quê)
  // ── Avisos do técnico responsável (recusa / alerta) ──
  /** Só o técnico responsável da O.S. registra. Recusa = algo tornou IMPOSSÍVEL realizar; alerta = dado possivelmente incorreto. */
  async registrarAviso(id: string, dto: { tipo: string; categoria?: string; mensagem: string }, user: { id: string }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id }, select: { id: true, tecnicoId: true, status: true, numero: true } });
    if (!os || os.tecnicoId !== user.id) throw new NotFoundException('Ordem de Serviço não encontrada');
    if (dto.tipo !== 'recusa' && dto.tipo !== 'alerta' && dto.tipo !== 'continuacao') throw new BadRequestException('Tipo de aviso inválido');
    if (os.status === 'cancelada' || (dto.tipo !== 'continuacao' && os.status === 'concluida')) throw new BadRequestException('Esta O.S. já foi encerrada');
    const mensagem = (dto.mensagem ?? '').trim();
    if (mensagem.length < (dto.tipo === 'alerta' ? 3 : 10)) throw new BadRequestException(dto.tipo === 'recusa' ? 'Explique o motivo da recusa (mín. 10 caracteres)' : dto.tipo === 'continuacao' ? 'Explique o que faltou concluir e por quê (mín. 10 caracteres)' : 'Descreva o alerta');
    if (dto.tipo === 'continuacao') {
      const aberto = await this.prisma.ordemServicoAviso.findFirst({ where: { ordemServicoId: id, tipo: 'continuacao', resolvidoEm: null }, select: { id: true } });
      if (aberto) throw new BadRequestException('Você já informou que esta O.S. não foi concluída');
    }
    const categoria = dto.tipo === 'alerta' && ['endereco', 'cliente', 'horario', 'outro'].includes(dto.categoria ?? '') ? dto.categoria! : null;
    const u = await this.prisma.usuario.findUnique({ where: { id: user.id }, select: { nome: true, email: true } });
    const aviso = await this.prisma.ordemServicoAviso.create({
      data: { ordemServicoId: id, tipo: dto.tipo, categoria, mensagem: mensagem.slice(0, 2000), usuarioId: user.id, usuarioNome: (u?.nome ?? u?.email ?? null)?.slice(0, 150) ?? null },
    });
    const rotulo = dto.tipo === 'recusa' ? 'Recusa' : dto.tipo === 'continuacao' ? 'Serviço não concluído' : 'Alerta';
    await this.registrarHistorico(id, os.status, os.status, user, { observacao: `${rotulo} (responsável): ${mensagem.slice(0, 200)}` });
    return aviso;
  }

  /** O técnico desmarca o "não concluída" enquanto o admin ainda não tratou. */
  async removerContinuacao(id: string, user: { id: string }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id }, select: { tecnicoId: true, status: true } });
    if (!os || os.tecnicoId !== user.id) throw new NotFoundException('Ordem de Serviço não encontrada');
    const { count } = await this.prisma.ordemServicoAviso.deleteMany({ where: { ordemServicoId: id, tipo: 'continuacao', resolvidoEm: null } });
    if (count) await this.registrarHistorico(id, os.status, os.status, user, { observacao: 'Responsável desfez o aviso de serviço não concluído' });
    return { removidos: count };
  }

  private numeroFmt(n: number | null | undefined, id: string) { return n != null ? `OS-${String(n).padStart(4, '0')}` : `OS-${id.slice(0, 6).toUpperCase()}`; }

  /** Admin cria a extensão da O.S. primária (não concluída), registrando se a programação original estava correta e por que há nova O.S. */
  async criarExtensao(
    id: string,
    dto: { dataAgendamento: string; horaInicio?: string; horaFim?: string; tecnicoId?: string; dias?: { data: string; horaInicio?: string | null; horaFim?: string | null }[]; avaliacao: string; motivo: string },
    user: { id: string; role: string },
  ) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id }, include: { itens: { select: { equipamentoId: true, statusItem: true } }, auxiliares: { select: { tecnicoId: true } }, ambiente: { select: { id: true } } } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    if (os.status === 'cancelada') throw new BadRequestException('Não é possível estender uma O.S. cancelada');
    if (!['tempo_correto', 'tempo_insuficiente', 'escopo_maior'].includes(dto.avaliacao)) throw new BadRequestException('Informe se a O.S. original foi programada com o tempo correto');
    const motivo = (dto.motivo ?? '').trim();
    if (motivo.length < 10) throw new BadRequestException('Explique por que foi necessária uma nova O.S. (mín. 10 caracteres)');
    if (!dto.dataAgendamento) throw new BadRequestException('Informe a data da extensão');

    const pendentes = os.itens.filter((i) => i.equipamentoId && i.statusItem !== 'concluido').map((i) => i.equipamentoId!);
    const todos = os.itens.filter((i) => i.equipamentoId).map((i) => i.equipamentoId!);
    const equipamentosIds = pendentes.length ? pendentes : todos.length ? todos : undefined;
    const tecnicoId = dto.tecnicoId ?? os.tecnicoId ?? undefined;
    const origemNum = this.numeroFmt(os.numero, os.id);

    const nova = await this.create(
      {
        ambienteId: os.ambienteId,
        tecnicoId,
        origem: 'manual_admin' as OsOrigem,
        tipo: os.tipo,
        tipoServicoId: os.tipoServicoId ?? undefined,
        tiposServicoExtras: os.tiposServicoExtras ?? [],
        enderecoId: os.enderecoId ?? undefined,
        equipamentosIds,
        auxiliaresIds: tecnicoId && tecnicoId === os.tecnicoId ? os.auxiliares.map((a) => a.tecnicoId) : undefined,
        dataAgendamento: dto.dataAgendamento,
        horaInicio: dto.horaInicio,
        horaFim: dto.horaFim,
        dias: dto.dias,
        prioridade: os.prioridade,
        observacoesGerais: `Extensão da ${origemNum} (serviço não concluído). ${motivo}`.slice(0, 2000),
      } as CreateOrdemServicoDto,
      user,
    );
    if (!nova) throw new BadRequestException('Não foi possível criar a extensão');
    await this.prisma.ordemServico.update({ where: { id: nova.id }, data: { osOrigemId: os.id, extensaoAvaliacao: dto.avaliacao, extensaoMotivo: motivo.slice(0, 2000) } });

    const u = await this.prisma.usuario.findUnique({ where: { id: user.id }, select: { nome: true, email: true } });
    await this.prisma.ordemServicoAviso.updateMany({ where: { ordemServicoId: os.id, tipo: 'continuacao', resolvidoEm: null }, data: { resolvidoEm: new Date(), resolvidoPorNome: (u?.nome ?? u?.email ?? null)?.slice(0, 150) ?? null } });
    const novaNum = this.numeroFmt(nova.numero, nova.id);
    await this.registrarHistorico(os.id, os.status, os.status, user, { observacao: `Extensão criada: ${novaNum}` });
    await this.registrarHistorico(nova.id, null, nova.status, user, { observacao: `Extensão da ${origemNum}` });
    return { id: nova.id, numero: nova.numero };
  }

  /** Ligações de extensão: de qual O.S. esta é continuação e quais extensões ela já tem. */
  async extensoesDe(id: string) {
    const os = await this.prisma.ordemServico.findUnique({
      where: { id },
      select: {
        extensaoAvaliacao: true, extensaoMotivo: true,
        osOrigem: { select: { id: true, numero: true, status: true } },
        extensoes: { select: { id: true, numero: true, status: true, dataAgendamento: true, extensaoAvaliacao: true, extensaoMotivo: true }, orderBy: { numero: 'asc' } },
      },
    });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    return os;
  }

  /** Avisos da O.S.: equipe interna (admin) vê todos; o técnico responsável vê os que ele mesmo registrou. */
  async listarAvisos(id: string, user: { id: string; role: string }) {
    if (user.role === 'tecnico') {
      const os = await this.prisma.ordemServico.findUnique({ where: { id }, select: { tecnicoId: true } });
      if (!os || os.tecnicoId !== user.id) return [];
    } else if (user.role !== 'admin') return [];
    return this.prisma.ordemServicoAviso.findMany({ where: { ordemServicoId: id }, orderBy: { criadoEm: 'desc' } });
  }

  async resolverAviso(id: string, avisoId: string, user: { id: string }, resolvido: boolean) {
    const a = await this.prisma.ordemServicoAviso.findFirst({ where: { id: avisoId, ordemServicoId: id }, select: { id: true } });
    if (!a) throw new NotFoundException('Aviso não encontrado');
    const u = resolvido ? await this.prisma.usuario.findUnique({ where: { id: user.id }, select: { nome: true, email: true } }) : null;
    return this.prisma.ordemServicoAviso.update({ where: { id: avisoId }, data: resolvido ? { resolvidoEm: new Date(), resolvidoPorNome: (u?.nome ?? u?.email ?? null)?.slice(0, 150) ?? null } : { resolvidoEm: null, resolvidoPorNome: null } });
  }

  /** Quantos avisos em aberto por O.S. (para a lista do admin). */
  async avisosAbertosPorOs(ids: string[]) {
    if (!ids.length) return {} as Record<string, { recusa: number; alerta: number; continuacao: number }>;
    const rows = await this.prisma.ordemServicoAviso.findMany({ where: { ordemServicoId: { in: ids }, resolvidoEm: null }, select: { ordemServicoId: true, tipo: true } });
    const out: Record<string, { recusa: number; alerta: number; continuacao: number }> = {};
    for (const r of rows) { const o = (out[r.ordemServicoId] ??= { recusa: 0, alerta: 0, continuacao: 0 }); if (r.tipo === 'recusa') o.recusa++; else if (r.tipo === 'continuacao') o.continuacao++; else o.alerta++; }
    return out;
  }


  private async registrarHistorico(
    osId: string,
    de: string | null,
    para: string,
    user?: { id: string; role?: string },
    extra?: { ocorridoEm?: Date; observacao?: string | null },
  ) {
    try {
      let nome: string | null = null;
      if (user?.id) {
        const u = await this.prisma.usuario.findUnique({ where: { id: user.id }, select: { nome: true, email: true } });
        nome = u?.nome ?? u?.email ?? null;
      }
      await this.prisma.ordemServicoHistorico.create({
        data: {
          ordemServicoId: osId,
          deStatus: de,
          paraStatus: para,
          ocorridoEm: extra?.ocorridoEm ?? new Date(),
          usuarioId: user?.id ?? null,
          usuarioNome: nome,
          observacao: extra?.observacao?.trim() || null,
        },
      });
    } catch (e) {
      // o histórico nunca deve impedir a mudança de status em si
      console.error('Falha ao registrar histórico da O.S.', e);
    }
  }

  private lerDataOcorrencia(v?: string | null): Date | undefined {
    if (!v) return undefined;
    const d = new Date(v);
    if (isNaN(d.getTime())) throw new BadRequestException('Data inválida');
    return d;
  }

  // PATCH /ordens-servico/:id/status — Admin altera status manualmente
  async alterarStatus(id: string, status: OsStatus, user?: { id: string; role: string }, extra?: { dataOcorrencia?: string; observacao?: string; cancelamentoMotivo?: string; cancelamentoDetalhe?: string | null }) {
    if ((status as string) === 'agendada') status = 'aberta'; // status unificado
    const canc = status === 'cancelada' ? this.validarCancelamento(extra?.cancelamentoMotivo, extra?.cancelamentoDetalhe) : null;
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');

    // Admin muda o status livremente. O técnico só INICIA o atendimento das próprias O.S.;
    // encerrar passa por /sincronizar (checklist + assinatura) ou pelo admin.
    if (user?.role === 'tecnico') {
      if (!(await this.tecnicoAtende(os, user.id))) throw new NotFoundException('Ordem de Serviço não encontrada');
      if (status !== 'em_andamento' || !['aberta', 'agendada', 'em_andamento'].includes(os.status)) {
        throw new BadRequestException('O técnico só pode iniciar o atendimento; para encerrar, registre a execução e a assinatura.');
      }
    }
    const informada = this.lerDataOcorrencia(extra?.dataOcorrencia);
    const agora = informada ?? new Date();
    const atualizada = await this.prisma.ordemServico.update({
      where: { id },
      data: {
        status,
        // Mantém as datas coerentes com o status (cockpit, MTTR, financeiro e PMOC dependem delas)
        // — a data informada pelo admin (quando de fato aconteceu) vale sobre a do registro
        dataConclusao: status === 'concluida' ? (informada ?? os.dataConclusao ?? agora) : null,
        ...(status === 'em_andamento' && (informada || !os.dataInicio) ? { dataInicio: agora } : {}),
        // cancelada: guarda o motivo; qualquer outro status (reabertura) limpa
        ...(canc ? { cancelamentoMotivo: canc.motivo, cancelamentoDetalhe: canc.detalhe, canceladaEm: agora } : { cancelamentoMotivo: null, cancelamentoDetalhe: null, canceladaEm: null }),
      },
    });
    await this.registrarHistorico(id, os.status, status, user, { ocorridoEm: agora, observacao: canc ? this.obsCancelamento(canc) : extra?.observacao });
    return atualizada;
  }

  // PATCH /ordens-servico/bulk-status — Altera status de múltiplas O.S. de uma vez
  async bulkAlterarStatus(ids: string[], status: OsStatus, user?: { id: string; role: string }, extra?: { dataOcorrencia?: string; observacao?: string; cancelamentoMotivo?: string; cancelamentoDetalhe?: string | null }) {
    if ((status as string) === 'agendada') status = 'aberta'; // status unificado
    const canc = status === 'cancelada' ? this.validarCancelamento(extra?.cancelamentoMotivo, extra?.cancelamentoDetalhe) : null;
    const informada = this.lerDataOcorrencia(extra?.dataOcorrencia);
    const agora = informada ?? new Date();
    const antes = await this.prisma.ordemServico.findMany({ where: { id: { in: ids } }, select: { id: true, status: true } });
    const { count } = await this.prisma.ordemServico.updateMany({
      where: { id: { in: ids } },
      data: {
        status, ...(status !== 'concluida' ? { dataConclusao: null } : {}),
        ...(canc ? { cancelamentoMotivo: canc.motivo, cancelamentoDetalhe: canc.detalhe, canceladaEm: agora } : { cancelamentoMotivo: null, cancelamentoDetalhe: null, canceladaEm: null }),
      },
    });
    // Mantém as datas coerentes com o status
    if (status === 'concluida') {
      await this.prisma.ordemServico.updateMany({
        where: { id: { in: ids }, ...(informada ? {} : { dataConclusao: null }) },
        data: { dataConclusao: agora },
      });
    }
    if (status === 'em_andamento') {
      await this.prisma.ordemServico.updateMany({
        where: { id: { in: ids }, ...(informada ? {} : { dataInicio: null }) },
        data: { dataInicio: agora },
      });
    }
    for (const o of antes) await this.registrarHistorico(o.id, o.status, status, user, { ocorridoEm: agora, observacao: canc ? this.obsCancelamento(canc) : extra?.observacao });
    return { atualizadas: count };
  }

  /**
   * Triagem em bloco: define o técnico responsável de várias O.S. de uma vez.
   * O status não muda (inclusive concluídas, para lançamento retroativo).
   * Com `dataAgendamento`, todas passam para essa data; sem ela cada uma mantém a sua.
   */
  async atribuirTecnicoLote(dto: AtribuirTecnicoLoteDto, user?: { id: string; role: string }) {
    const ids = Array.from(new Set(dto.ids));
    const tecnico = await this.prisma.usuario.findFirst({ where: { id: dto.tecnicoId, tipo: 'tecnico' }, select: { id: true } });
    if (!tecnico) throw new NotFoundException('Técnico não encontrado');
    const oss = await this.prisma.ordemServico.findMany({ where: { id: { in: ids } }, select: { id: true, status: true, tecnicoId: true } });
    if (!oss.length) throw new NotFoundException('Nenhuma das O.S. foi encontrada');
    const data = dto.dataAgendamento ? new Date(dto.dataAgendamento) : undefined;
    const abertas = oss.filter((o) => o.status === 'aberta').map((o) => o.id);
    const idsOk = oss.map((o) => o.id);

    await this.prisma.$transaction(async (tx) => {
      await tx.ordemServico.updateMany({ where: { id: { in: idsOk } }, data: { tecnicoId: dto.tecnicoId, ...(data ? { dataAgendamento: data } : {}) } });
      // o novo responsável não fica também como auxiliar da mesma O.S.
      await tx.ordemServicoAuxiliar.deleteMany({ where: { ordemServicoId: { in: idsOk }, tecnicoId: dto.tecnicoId } });
    });
    for (const o of oss) {
      if (o.status === 'aberta') await this.registrarHistorico(o.id, 'aberta', 'aberta', user, { observacao: 'Triagem em bloco' });
      await this.agenda.sincronizarOs(o.id);
    }
    const mudaram = oss.filter((o) => o.tecnicoId !== dto.tecnicoId).length;
    if (mudaram) {
      void this.push.notificar([dto.tecnicoId], { titulo: 'Novas O.S. para você', corpo: `${mudaram} O.S. foram atribuídas a você.`, url: '/minhas-os' });
    }
    return { atribuidas: oss.length, agendadas: abertas.length, ignoradas: ids.length - oss.length };
  }

  // PATCH /ordens-servico/:id/financeiro — Admin registra valores da O.S.
  async atualizarFinanceiro(id: string, data: { valorMaoObra?: number; valorPecas?: number }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    return this.prisma.ordemServico.update({ where: { id }, data });
  }

  // DELETE /ordens-servico/:id — exclusão definitiva com confirmação de senha
  async excluir(id: string, senha: string, adminId: string) {
    await this.confirmarSenha(adminId, senha);

    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('O.S. não encontrada');

    await this.apagarOs([id]);
    return { message: 'O.S. excluída permanentemente' };
  }

  // POST /ordens-servico/excluir-lote — exclusão definitiva de várias O.S., com a senha do admin
  async excluirLote(ids: string[], senha: string, adminId: string) {
    const lista = Array.from(new Set((ids ?? []).filter((i) => typeof i === 'string')));
    if (lista.length === 0) throw new BadRequestException('Selecione ao menos uma O.S.');
    if (lista.length > 200) throw new BadRequestException('Máximo de 200 O.S. por vez');
    await this.confirmarSenha(adminId, senha);

    // só considera O.S. do próprio tenant (o filtro automático cuida disso); ids inexistentes são ignorados
    const existentes = await this.prisma.ordemServico.findMany({ where: { id: { in: lista } }, select: { id: true } });
    const alvo = existentes.map((o) => o.id);
    await this.apagarOs(alvo);
    return { excluidas: alvo.length, ignoradas: lista.length - alvo.length };
  }

  // POST /ordens-servico/unir — junta várias O.S. do mesmo cliente e dia em uma visita: os equipamentos
  // vão para a O.S. de menor número (cada um mantém checklist e observações) e as demais são removidas,
  // com seus eventos da agenda. Só O.S. ainda sem execução. A senha do admin confirma a operação.
  async unir(ids: string[], senha: string, adminId: string) {
    const lista = Array.from(new Set((ids ?? []).filter((i) => typeof i === 'string')));
    if (lista.length < 2) throw new BadRequestException('Selecione ao menos duas O.S. para unir');
    if (lista.length > 200) throw new BadRequestException('Máximo de 200 O.S. por vez');
    await this.confirmarSenha(adminId, senha);

    const oss = await this.prisma.ordemServico.findMany({
      where: { id: { in: lista } },
      include: { itens: true, ambiente: { select: { clienteId: true } } },
      orderBy: [{ numero: 'asc' }],
    });
    if (oss.length !== lista.length) throw new BadRequestException('Alguma O.S. não foi encontrada');
    const dia = (d: Date) => d.toISOString().slice(0, 10);
    const [destino, ...outras] = oss;
    for (const o of oss) {
      if (!['aberta', 'agendada'].includes(o.status)) throw new BadRequestException('Só é possível unir O.S. abertas ou agendadas');
      if (o.itens.some((i) => i.statusItem !== 'pendente')) throw new BadRequestException('Há O.S. com equipamento já executado; não podem ser unidas');
      if (o.ambiente.clienteId !== destino.ambiente.clienteId) throw new BadRequestException('Todas as O.S. precisam ser do mesmo cliente');
      if (dia(o.dataAgendamento) !== dia(destino.dataAgendamento)) throw new BadRequestException('Todas as O.S. precisam ter a mesma data');
      if ((o.tipoServicoId ?? null) !== (destino.tipoServicoId ?? null)) throw new BadRequestException('Todas as O.S. precisam ser do mesmo tipo de serviço');
      if ((o.tecnicoId ?? null) !== (destino.tecnicoId ?? null)) throw new BadRequestException('Todas as O.S. precisam ter o mesmo técnico');
    }
    const equipamentoIds = oss.flatMap((o) => o.itens.map((i) => i.equipamentoId));
    if (new Set(equipamentoIds).size !== equipamentoIds.length) throw new BadRequestException('Há equipamento repetido nas O.S. selecionadas');

    const equipamentos = await this.prisma.equipamento.findMany({ where: { id: { in: equipamentoIds } }, select: { ambienteId: true } });
    const ambientes = new Set(equipamentos.map((e) => e.ambienteId));
    const ambienteId = ambientes.size === 1
      ? [...ambientes][0]
      : await ambienteVarios(this.prisma, destino.ambiente.clienteId, destino.empresaId ?? null);
    const obs = oss.map((o) => o.observacoesGerais?.trim()).filter((t): t is string => !!t);

    await this.prisma.$transaction(async (tx) => {
      const idsOutras = outras.map((o) => o.id);
      await tx.ordemServicoItem.updateMany({ where: { ordemServicoId: { in: idsOutras } }, data: { ordemServicoId: destino.id } });
      await tx.ordemServico.update({
        where: { id: destino.id },
        data: {
          ambienteId,
          horaInicio: destino.horaInicio ?? outras.find((o) => o.horaInicio)?.horaInicio ?? null,
          horaFim: destino.horaFim ?? outras.find((o) => o.horaFim)?.horaFim ?? null,
          observacoesGerais: obs.length ? Array.from(new Set(obs)).join('\n') : null,
        },
      });
      await tx.auditoriaConflitoSincronizacao.deleteMany({ where: { ordemServicoId: { in: idsOutras } } });
      await tx.ordemServico.deleteMany({ where: { id: { in: idsOutras } } });
    });
    await this.agenda.sincronizarOs(destino.id);
    return { destinoId: destino.id, unidas: oss.length, equipamentos: equipamentoIds.length };
  }

  private async confirmarSenha(adminId: string, senha: string) {
    if (!senha) throw new UnauthorizedException('Informe a sua senha para confirmar');
    const admin = await this.prisma.usuario.findUnique({ where: { id: adminId } });
    if (!admin) throw new UnauthorizedException('Admin não encontrado');
    const senhaOk = await bcrypt.compare(senha, admin.senhaHash);
    if (!senhaOk) throw new UnauthorizedException('Senha incorreta');
  }

  private async apagarOs(ids: string[]) {
    if (ids.length === 0) return;
    await this.prisma.$transaction(async (tx) => {
      const doPlano = await tx.ordemServico.findMany({ where: { id: { in: ids }, planoId: { not: null } }, select: { planoId: true } });
      const planoIds = Array.from(new Set(doPlano.map((o) => o.planoId as string)));
      // conflitos não têm cascade, precisam ser deletados antes
      await tx.auditoriaConflitoSincronizacao.deleteMany({ where: { ordemServicoId: { in: ids } } });
      // itens têm onDelete: Cascade, mas deleta explicitamente para segurança
      await tx.ordemServicoItem.deleteMany({ where: { ordemServicoId: { in: ids } } });
      await tx.ordemServico.deleteMany({ where: { id: { in: ids } } });
      // plano que ficou sem nenhuma O.S. some junto (senão o motor voltaria a gerar tudo de novo)
      for (const planoId of planoIds) {
        const restantes = await tx.ordemServico.count({ where: { planoId } });
        if (restantes === 0) await tx.planoManutencao.deleteMany({ where: { id: planoId } });
      }
    });
  }

  // PATCH /ordens-servico/:id — Admin, edição geral de campos básicos
  async update(id: string, dto: {
    dataAgendamento?: string;
    observacoesGerais?: string | null;
    prioridade?: string;
    tecnicoId?: string | null;
    tipo?: string;
    tipoServicoId?: string | null;
    tiposServicoExtras?: string[];
    enderecoId?: string | null;
    dias?: { data: string; horaInicio?: string | null; horaFim?: string | null }[];
    horaInicio?: string | null;
    horaFim?: string | null;
    ambienteId?: string;
    clienteId?: string;
    auxiliaresIds?: string[];
    modeloChecklistId?: string | null;
    semChecklist?: boolean;
    equipamentosIds?: string[];
  }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id } });
    if (!os) throw new NotFoundException('O.S. não encontrada');
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (dto.auxiliaresIds !== undefined && (!Array.isArray(dto.auxiliaresIds) || dto.auxiliaresIds.length > 20 || !dto.auxiliaresIds.every((x) => typeof x === 'string' && UUID.test(x)))) {
      throw new BadRequestException('Lista de ajudantes inválida');
    }
    if (dto.modeloChecklistId && !UUID.test(dto.modeloChecklistId)) throw new BadRequestException('Checklist inválido');
    if (dto.equipamentosIds !== undefined && (!Array.isArray(dto.equipamentosIds) || dto.equipamentosIds.length > 200 || !dto.equipamentosIds.every((x) => typeof x === 'string' && UUID.test(x)))) {
      throw new BadRequestException('Lista de equipamentos inválida');
    }
    const tecnicoFinal = dto.tecnicoId !== undefined ? dto.tecnicoId || null : os.tecnicoId;
    if (dto.auxiliaresIds?.length && !tecnicoFinal) throw new BadRequestException('Escolha o técnico responsável antes de adicionar ajudantes');

    // Dias de trabalho: com 2 ou mais dias a O.S. passa a ser de vários dias (data/hora da O.S. = as do 1º dia);
    // com 0 ou 1 dia volta a ser de um dia só.
    const diasOs = this.normalizarDias(dto.dias);
    if (diasOs && diasOs.length >= 1) {
      dto = { ...dto, dataAgendamento: diasOs[0].data, horaInicio: diasOs[0].horaInicio, horaFim: diasOs[0].horaFim };
    }

    // Troca de cliente/ambiente: os itens (equipamentos) acompanham o ambiente, então só dá para
    // trocar enquanto nada foi executado; depois disso a troca apagaria o trabalho do técnico.
    let novoAmbienteId: string | null = null;
    if (dto.ambienteId || dto.clienteId) {
      const alvo = dto.ambienteId ?? (await this.ambientePadrao(dto.clienteId!));
      if (alvo !== os.ambienteId) novoAmbienteId = alvo;
    }
    let novoAmbiente: { clienteId: string; equipamentos: { id: string }[] } | null = null;
    let snapshotAtual: any = null;
    if (novoAmbienteId) {
      novoAmbiente = await this.prisma.ambiente.findFirst({
        where: { id: novoAmbienteId, deletedAt: null },
        include: { equipamentos: { where: { deletedAt: null }, select: { id: true } } },
      });
      if (!novoAmbiente) throw new NotFoundException('Ambiente não encontrado');
      const itensAtuais = await this.prisma.ordemServicoItem.findMany({ where: { ordemServicoId: id } });
      if (itensAtuais.some((i) => i.statusItem !== 'pendente' || i.observacoesTecnicas)) {
        throw new BadRequestException('Esta O.S. já tem itens executados ou com observações; não é possível trocar o ambiente. Crie uma nova O.S.');
      }
      snapshotAtual = itensAtuais[0]?.checklistSnapshot ?? null;
    }

    // Endereço do serviço: trocar de cliente zera a escolha (a menos que venha uma nova); senão só muda se informado
    let enderecoNovo: string | null | undefined;
    if (dto.enderecoId !== undefined || novoAmbienteId) {
      const alvoAmb = await this.prisma.ambiente.findUnique({ where: { id: novoAmbienteId ?? os.ambienteId }, select: { clienteId: true } });
      enderecoNovo = dto.enderecoId
        ? ((await this.validarEndereco(alvoAmb?.clienteId ?? '', dto.enderecoId)) ?? null)
        : dto.enderecoId === undefined && !novoAmbienteId ? undefined : null;
      if (dto.enderecoId === undefined && novoAmbienteId && alvoAmb) {
        const clienteAntigo = await this.prisma.ambiente.findUnique({ where: { id: os.ambienteId }, select: { clienteId: true } });
        if (clienteAntigo?.clienteId === alvoAmb.clienteId) enderecoNovo = undefined; // mesmo cliente: mantém
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (novoAmbienteId && novoAmbiente) {
        await tx.ordemServicoItem.deleteMany({ where: { ordemServicoId: id } });
        const idsEscolhidos = dto.equipamentosIds ? Array.from(new Set(dto.equipamentosIds)) : null;
        const doNovo = idsEscolhidos
          ? await tx.equipamento.findMany({ where: { id: { in: idsEscolhidos }, deletedAt: null, ambiente: { clienteId: novoAmbiente.clienteId } }, select: { id: true } })
          : novoAmbiente.equipamentos;
        if (idsEscolhidos && doNovo.length !== idsEscolhidos.length) throw new BadRequestException('Há equipamento que não pertence a este cliente');
        if (doNovo.length > 0) {
          const snapshot = snapshotAtual ?? (await resolverChecklistItens(this.prisma, {
            tipo: (dto.tipo as any) ?? os.tipo,
            tipoServicoId: dto.tipoServicoId === undefined ? os.tipoServicoId ?? undefined : dto.tipoServicoId || undefined,
          }));
          await tx.ordemServicoItem.createMany({
            data: doNovo.map((eq) => ({
              ordemServicoId: id, equipamentoId: eq.id, statusItem: 'pendente' as const, checklistSnapshot: snapshot,
            })),
          });
        }
      }
      if (dto.equipamentosIds && !novoAmbienteId) {
        const desejados = new Set(dto.equipamentosIds);
        const amb = await tx.ambiente.findUnique({ where: { id: os.ambienteId }, select: { clienteId: true } });
        const doCliente = await tx.equipamento.findMany({ where: { deletedAt: null, ambiente: { clienteId: amb?.clienteId ?? '' } }, select: { id: true } });
        if (dto.equipamentosIds.some((e) => !doCliente.some((x) => x.id === e))) throw new BadRequestException('Há equipamento que não pertence ao cliente desta O.S.');
        const atuais = await tx.ordemServicoItem.findMany({ where: { ordemServicoId: id }, include: { equipamento: { select: { nome: true } } } });
        const remover = atuais.filter((i) => !desejados.has(i.equipamentoId));
        const emUso = remover.filter((i) => i.statusItem !== 'pendente' || i.observacoesTecnicas);
        if (emUso.length) throw new BadRequestException(`Não dá para retirar ${emUso.map((i) => i.equipamento?.nome ?? 'equipamento').join(', ')}: o técnico já executou ou anotou neste item.`);
        if (remover.length) await tx.ordemServicoItem.deleteMany({ where: { id: { in: remover.map((i) => i.id) } } });
        const jaTem = new Set(atuais.map((i) => i.equipamentoId));
        const novos = dto.equipamentosIds.filter((e) => !jaTem.has(e));
        if (novos.length) {
          const snapshot = atuais[0]?.checklistSnapshot ?? (dto.semChecklist ? [] : (Array.isArray(os.checklistPendente) ? os.checklistPendente : null)) ?? (await resolverChecklistItens(this.prisma, {
            tipo: (dto.tipo as any) ?? os.tipo,
            tipoServicoId: dto.tipoServicoId === undefined ? os.tipoServicoId ?? undefined : dto.tipoServicoId || undefined,
          }));
          await tx.ordemServicoItem.createMany({
            data: novos.map((eid) => ({ ordemServicoId: id, equipamentoId: eid, statusItem: 'pendente' as const, checklistSnapshot: snapshot as any })),
          });
        }
      }
      if (diasOs) {
        if (diasOs.length >= 2) await this.gravarDias(tx, id, diasOs);
        else await tx.ordemServicoDia.deleteMany({ where: { ordemServicoId: id } });
      }
      return tx.ordemServico.update({
      where: { id },
      data: {
        ...(novoAmbienteId ? { ambienteId: novoAmbienteId } : {}),
        ...(dto.dataAgendamento ? { dataAgendamento: new Date(dto.dataAgendamento) } : {}),
        ...(dto.observacoesGerais !== undefined ? { observacoesGerais: dto.observacoesGerais || null } : {}),
        ...(dto.tecnicoId !== undefined ? { tecnicoId: dto.tecnicoId || null } : {}),
        ...(dto.tipo ? { tipo: dto.tipo as any } : {}),
        ...(dto.prioridade && PRIORIDADES_OS.includes(dto.prioridade) ? { prioridade: dto.prioridade } : {}),
        ...(dto.tipoServicoId !== undefined ? { tipoServicoId: dto.tipoServicoId || null } : {}),
        ...(dto.tipoServicoId !== undefined || dto.tiposServicoExtras !== undefined
          ? { tiposServicoExtras: this.extrasValidos(dto.tipoServicoId !== undefined ? dto.tipoServicoId : os.tipoServicoId, dto.tiposServicoExtras ?? os.tiposServicoExtras) }
          : {}),
        ...(enderecoNovo !== undefined ? { enderecoId: enderecoNovo } : {}),
        ...(dto.horaInicio !== undefined ? { horaInicio: dto.horaInicio || null } : {}),
        ...(dto.horaFim !== undefined ? { horaFim: dto.horaFim || null } : {}),
      },
      include: {
        itens:       { include: { equipamento: { select: { nome: true } } } },
        ambiente:    { include: { cliente: { select: { razaoSocial: true, telefone: true } } } },
        tecnico:     { select: { nome: true } },
        tipoServico: { select: { sigla: true } },
      },
      });
    });

    // Ajudantes e checklist (só atinge o que o técnico ainda não começou)
    if (dto.auxiliaresIds !== undefined) await this.definirAuxiliares(id, dto.auxiliaresIds);
    const checklist = await this.aplicarChecklist(id, dto);

    await this.agenda.sincronizarOs(id);

    // Avisos no celular: nova atribuição, retirada da O.S. ou mudança de dia/horário
    const desc = await this.descricaoParaAviso(id);
    const url = `/minhas-os/${id}`;
    if (dto.tecnicoId !== undefined && (dto.tecnicoId || null) !== (os.tecnicoId ?? null)) {
      if (dto.tecnicoId) void this.push.notificar([dto.tecnicoId], { titulo: 'Nova O.S. para você', corpo: desc, url, tag: `os-${id}` });
      if (os.tecnicoId) void this.push.notificar([os.tecnicoId], { titulo: 'O.S. repassada', corpo: `${desc} foi passada para outro técnico.`, url: '/minhas-os', tag: `os-${id}` });
    } else if (
      (dto.dataAgendamento && new Date(dto.dataAgendamento).toISOString().slice(0, 10) !== os.dataAgendamento.toISOString().slice(0, 10)) ||
      (dto.horaInicio !== undefined && (dto.horaInicio || null) !== (os.horaInicio ?? null))
    ) {
      void this.avisarEquipe(id, 'O.S. reagendada', `${desc}: confira o novo dia/horário.`);
    }

    return { ...updated, checklistAplicado: checklist.aplicados, checklistPreservados: checklist.preservados };
  }

  /**
   * Troca o checklist dos equipamentos da O.S. Só atinge item ainda não iniciado (pendente, sem observação
   * e sem nada marcado); o que o técnico já preencheu fica como está.
   */
  private async aplicarChecklist(id: string, dto: { modeloChecklistId?: string | null; semChecklist?: boolean }) {
    if (!dto.semChecklist && !dto.modeloChecklistId) return { aplicados: 0, preservados: 0 };
    const snapshot = dto.semChecklist ? [] : await resolverChecklistItens(this.prisma, { modeloChecklistId: dto.modeloChecklistId! });
    const itens = await this.prisma.ordemServicoItem.findMany({
      where: { ordemServicoId: id },
      select: { id: true, statusItem: true, observacoesTecnicas: true, checklistSnapshot: true },
    });
    const comMarcas = (snap: unknown) => Array.isArray(snap) && snap.some((x: any) => x && (x.resultado || x.marcado));
    // Sem equipamento ainda: guarda para os que o técnico identificar na execução
    if (itens.length === 0) {
      await this.prisma.ordemServico.update({ where: { id }, data: { checklistPendente: (snapshot as any[]).length ? (snapshot as any) : Prisma.DbNull } });
      return { aplicados: 0, preservados: 0 };
    }
    const livres = itens.filter((i) => i.statusItem === 'pendente' && !i.observacoesTecnicas && !comMarcas(i.checklistSnapshot));
    if (livres.length) await this.prisma.ordemServicoItem.updateMany({ where: { id: { in: livres.map((i) => i.id) } }, data: { checklistSnapshot: snapshot } });
    return { aplicados: livres.length, preservados: itens.length - livres.length };
  }

  /** Equipamentos do cliente da O.S. que ainda não estão nela (para o técnico identificar o que atendeu). */
  async equipamentosDisponiveis(id: string, user: { id: string; role: string }) {
    await this.osAcessivel(id, user);
    const os = await this.prisma.ordemServico.findUniqueOrThrow({ where: { id }, select: { ambiente: { select: { clienteId: true } }, itens: { select: { equipamentoId: true } } } });
    const ja = os.itens.map((i) => i.equipamentoId);
    const lista = await this.prisma.equipamento.findMany({
      where: { deletedAt: null, ambiente: { clienteId: os.ambiente.clienteId, deletedAt: null }, ...(ja.length ? { id: { notIn: ja } } : {}) },
      select: { id: true, nome: true, tipoEquipamento: true, ambiente: { select: { nome: true } } },
      orderBy: [{ ambiente: { nome: 'asc' } }, { nome: 'asc' }],
      take: 500,
    });
    return lista.map((e) => ({ id: e.id, nome: e.nome, tipoEquipamento: e.tipoEquipamento, ambiente: e.ambiente.nome }));
  }

  /** O técnico (ou o admin) identifica na execução quais equipamentos atendeu; cada um entra com o checklist escolhido na O.S. */
  async adicionarEquipamentos(id: string, equipamentoIds: string[], user: { id: string; role: string }) {
    const ids = Array.from(new Set(equipamentoIds ?? []));
    if (!ids.length) throw new BadRequestException('Escolha ao menos um equipamento');
    const base = await this.osAcessivel(id, user);
    if (base.status === 'concluida' || base.status === 'cancelada') throw new BadRequestException('Esta O.S. já foi encerrada');
    const os = await this.prisma.ordemServico.findUniqueOrThrow({ where: { id }, include: { ambiente: { select: { clienteId: true } }, itens: { select: { equipamentoId: true, checklistSnapshot: true } } } });
    const validos = await this.prisma.equipamento.findMany({ where: { id: { in: ids }, deletedAt: null, ambiente: { clienteId: os.ambiente.clienteId } }, select: { id: true } });
    if (validos.length !== ids.length) throw new BadRequestException('Há equipamento que não pertence ao cliente desta O.S.');
    const jaTem = new Set(os.itens.map((i) => i.equipamentoId));
    const novos = ids.filter((e) => !jaTem.has(e));
    if (!novos.length) return { adicionados: 0 };
    const snapshot = os.itens[0]?.checklistSnapshot ?? (Array.isArray(os.checklistPendente) ? os.checklistPendente : null) ?? [];
    await this.prisma.ordemServicoItem.createMany({
      data: novos.map((eid) => ({ ordemServicoId: id, equipamentoId: eid, statusItem: 'pendente' as const, checklistSnapshot: snapshot as any })),
    });
    return { adicionados: novos.length };
  }

  // GET /ordens-servico/historico?ano=XXXX
  // Sem parâmetro: Jan-Dez do ano corrente.
  // Com ano=XXXX: Jan-Dez daquele ano.
  async historico(ano?: number) {
    const anoAlvo = ano && ano > 2000 && ano < 2100 ? ano : new Date().getFullYear();
    const dataInicio = `${anoAlvo}-01-01`;
    const dataFim    = `${anoAlvo}-12-31`;
    // SQL cru não passa pelo filtro automático de tenant
    const empresaId  = getTenantId() ?? null;

    const rows = await this.prisma.$queryRaw<
      { mes: string; status: string; total: bigint }[]
    >`
      SELECT
        TO_CHAR("data_agendamento", 'YYYY-MM') AS mes,
        status::text,
        COUNT(*)::bigint AS total
      FROM ordens_servico
      WHERE "data_agendamento" >= ${dataInicio}::date
        AND "data_agendamento" <= ${dataFim}::date
        AND (${empresaId}::uuid IS NULL OR "empresa_id" = ${empresaId}::uuid)
      GROUP BY mes, status
      ORDER BY mes ASC
    `;

    const byMes: Record<string, Record<string, number>> = {};
    for (const r of rows) {
      if (!byMes[r.mes]) byMes[r.mes] = {};
      byMes[r.mes][r.status] = Number(r.total);
    }

    const result: {
      mes: string; aberta: number; agendada: number;
      em_andamento: number; concluida: number; cancelada: number;
    }[] = [];

    for (let m = 1; m <= 12; m++) {
      const mes = `${anoAlvo}-${String(m).padStart(2, '0')}`;
      const counts = byMes[mes] ?? {};
      result.push({
        mes,
        // "agendada" foi unificada em "aberta" (registros antigos somam aqui)
        aberta:       (counts['aberta'] ?? 0) + (counts['agendada'] ?? 0),
        agendada:     0,
        em_andamento: counts['em_andamento'] ?? 0,
        concluida:    counts['concluida']    ?? 0,
        cancelada:    counts['cancelada']    ?? 0,
      });
    }

    return result;
  }

  // ── Técnicos auxiliares ────────────────────────────────────────────────

  // PATCH /ordens-servico/:id/auxiliares — Admin define quem ajuda o responsável (substitui a lista)
  async definirAuxiliares(id: string, tecnicoIds: string[]) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id }, select: { id: true, tecnicoId: true } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    const ids = [...new Set((tecnicoIds ?? []).filter((t) => t && t !== os.tecnicoId))];
    const validos = ids.length ? await this.prisma.usuario.findMany({ where: { id: { in: ids }, tipo: 'tecnico' }, select: { id: true } }) : [];
    if (validos.length !== ids.length) throw new BadRequestException('Há técnicos inválidos na lista de auxiliares');

    const atuais = await this.prisma.ordemServicoAuxiliar.findMany({ where: { ordemServicoId: id }, select: { tecnicoId: true } });
    const atuaisIds = new Set(atuais.map((a) => a.tecnicoId));
    const novos = ids.filter((t) => !atuaisIds.has(t));
    const sairam = [...atuaisIds].filter((t) => !ids.includes(t));
    if (sairam.length) await this.prisma.ordemServicoAuxiliar.deleteMany({ where: { ordemServicoId: id, tecnicoId: { in: sairam } } });
    if (novos.length) await this.prisma.ordemServicoAuxiliar.createMany({ data: novos.map((tecnicoId) => ({ ordemServicoId: id, tecnicoId })) });

    if (novos.length) void this.push.notificar(novos, { titulo: 'Você é auxiliar nesta O.S.', corpo: await this.descricaoParaAviso(id), url: `/minhas-os/${id}`, tag: `os-${id}` });
    return this.prisma.ordemServicoAuxiliar.findMany({
      where: { ordemServicoId: id },
      select: { tecnicoId: true, tecnico: { select: { id: true, nome: true, email: true } } },
    });
  }

  // ── Fotos da execução ──────────────────────────────────────────────────

  private async osAcessivel(id: string, user: { id: string; role: string }) {
    const os = await this.prisma.ordemServico.findUnique({ where: { id }, select: { id: true, status: true, tecnicoId: true } });
    if (!os) throw new NotFoundException('Ordem de Serviço não encontrada');
    if (user.role === 'tecnico' && !(await this.tecnicoAtende(os, user.id))) throw new NotFoundException('Ordem de Serviço não encontrada');
    return os;
  }

  // POST /ordens-servico/:id/fotos
  async adicionarFoto(
    id: string,
    dto: AdicionarFotoDto,
    user: { id: string; role: string },
  ) {
    const os = await this.osAcessivel(id, user);
    if (user.role === 'tecnico' && OS_ENCERRADA.includes(os.status)) {
      throw new BadRequestException('Esta O.S. já foi encerrada; não é possível anexar fotos.');
    }
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dto.dados ?? '');
    if (!m) throw new BadRequestException('Imagem inválida (use JPEG, PNG ou WebP)');
    const dados = Buffer.from(m[2], 'base64');
    if (dados.length > FOTO_MAX_BYTES) throw new BadRequestException(`Foto muito grande (máximo ${FOTO_MAX_BYTES / 1024 / 1024} MB)`);
    if (!bytesDeImagemValidos(dados, m[1])) throw new BadRequestException('O arquivo enviado não é uma imagem válida');
    if (dto.itemId) {
      const item = await this.prisma.ordemServicoItem.findFirst({ where: { id: dto.itemId, ordemServicoId: id }, select: { id: true } });
      if (!item) throw new BadRequestException('Equipamento não pertence a esta O.S.');
    }
    const momento = ['antes', 'depois', 'problema', 'outra'].includes(dto.momento ?? '') ? dto.momento! : 'outra';
    // Com bucket configurado, a imagem vai para lá e o banco guarda só a chave (senão, os bytes ficam no banco como antes)
    const fotoId = randomUUID();
    let chave: string | null = null;
    if (this.armazenamento?.ativo()) {
      const empresaId = getTenantId();
      if (!empresaId) throw new BadRequestException('Empresa não identificada');
      chave = chaveFoto(empresaId, fotoId);
      await this.armazenamento.guardar(chave, dados, m[1]);
    }
    // Trava por O.S.: duas fotos enviadas ao mesmo tempo não furam o limite
    let f: { id: string; itemId: string | null; checklistItemId: string | null; momento: string; legenda: string | null; criadoEm: Date };
    try {
    f = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))`;
      const total = await tx.ordemServicoFoto.count({ where: { ordemServicoId: id } });
      if (total >= FOTOS_MAX_POR_OS) throw new BadRequestException(`Limite de ${FOTOS_MAX_POR_OS} fotos por O.S.`);
      return tx.ordemServicoFoto.create({
      data: {
        id: fotoId,
        ordemServicoId: id,
        itemId: dto.itemId || null,
        checklistItemId: dto.checklistItemId?.slice(0, 60) || null,
        momento,
        legenda: dto.legenda?.slice(0, 200) || null,
        mime: m[1],
        dados: chave ? null : dados,
        storageKey: chave,
        criadoPor: user.id,
      },
      select: { id: true, itemId: true, checklistItemId: true, momento: true, legenda: true, criadoEm: true },
      });
    });
    } catch (e) {
      if (chave) await this.armazenamento.apagarSilencioso(chave); // não deixa objeto solto quando o banco recusa (ex.: limite de fotos)
      throw e;
    }
    return f;
  }

  // GET /ordens-servico/:id/fotos (sem os bytes; a imagem vem de /fotos/:fotoId/arquivo)
  async listarFotos(id: string, user: { id: string; role: string }) {
    await this.osAcessivel(id, user);
    return this.prisma.ordemServicoFoto.findMany({
      where: { ordemServicoId: id },
      orderBy: { criadoEm: 'asc' },
      select: { id: true, itemId: true, checklistItemId: true, momento: true, legenda: true, criadoEm: true },
    });
  }

  // GET /ordens-servico/fotos/:fotoId/arquivo
  async arquivoFoto(fotoId: string, user: { id: string; role: string }) {
    const f = await this.prisma.ordemServicoFoto.findUnique({ where: { id: fotoId }, select: { mime: true, dados: true, storageKey: true, ordemServicoId: true } });
    if (!f) throw new NotFoundException('Foto não encontrada');
    await this.osAcessivel(f.ordemServicoId, user);
    if (f.storageKey) return { mime: f.mime, dados: await this.armazenamento.ler(f.storageKey) };
    return { mime: f.mime, dados: Buffer.from(f.dados ?? []) };
  }

  // DELETE /ordens-servico/fotos/:fotoId
  async removerFoto(fotoId: string, user: { id: string; role: string }) {
    const f = await this.prisma.ordemServicoFoto.findUnique({ where: { id: fotoId }, select: { id: true, ordemServicoId: true } });
    if (!f) throw new NotFoundException('Foto não encontrada');
    const os = await this.osAcessivel(f.ordemServicoId, user);
    if (user.role === 'tecnico' && OS_ENCERRADA.includes(os.status)) throw new BadRequestException('Esta O.S. já foi encerrada.');
    await this.prisma.ordemServicoFoto.delete({ where: { id: fotoId } });
    return { ok: true };
  }

  // ── Última visita do equipamento (para "igual ao último") ─────────────

  // GET /ordens-servico/equipamento/:equipamentoId/ultimo
  async ultimoChecklistDoEquipamento(equipamentoId: string, user: { id: string; role: string }) {
    const eq = await this.prisma.equipamento.findFirst({ where: { id: equipamentoId }, select: { id: true } }); // garante a empresa
    if (!eq) throw new NotFoundException('Equipamento não encontrado');
    // Técnico só vê o histórico de equipamentos que estão em O.S. dele (responsável ou auxiliar)
    if (user.role === 'tecnico') {
      const meu = await this.prisma.ordemServicoItem.findFirst({
        where: { equipamentoId, ordemServico: { OR: [{ tecnicoId: user.id }, { auxiliares: { some: { tecnicoId: user.id } } }] } },
        select: { id: true },
      });
      if (!meu) throw new NotFoundException('Equipamento não encontrado');
    }
    const item = await this.prisma.ordemServicoItem.findFirst({
      where: { equipamentoId, statusItem: 'concluido', ordemServico: { status: 'concluida' } },
      orderBy: { ordemServico: { dataConclusao: 'desc' } },
      select: { checklistSnapshot: true, ordemServico: { select: { id: true, numero: true, dataConclusao: true, tipoServico: { select: { sigla: true } } } } },
    });
    if (!item) return null;
    return {
      osId: item.ordemServico.id,
      osNumero: this.osNumeroFormatado(item.ordemServico),
      data: item.ordemServico.dataConclusao,
      checklist: item.checklistSnapshot,
    };
  }
}
