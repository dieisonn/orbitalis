import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateModeloChecklistDto } from './dto/create-modelo-checklist.dto';
import {
  INSTALACAO_NOVA_ITENS, INSTALACAO_NOVA_NOME, VISITA_TECNICA_ITENS, VISITA_TECNICA_NOME,
} from './checklists-instalacao-visita';
import { ATENDIMENTO_CREDENCIADO_ITENS, ATENDIMENTO_CREDENCIADO_NOME } from './checklist-atendimento-credenciado';

const PMOC_SPLIT_HIWALL_ITENS = [
  { id: 'pmoc-01', descricao: 'Verificar e limpar filtros de ar da unidade interna', obrigatorio: true,  tipo: 'texto' },
  { id: 'pmoc-02', descricao: 'Limpar serpentina evaporadora (unidade interna)', obrigatorio: true,  tipo: 'texto' },
  { id: 'pmoc-03', descricao: 'Limpar serpentina condensadora (unidade externa)', obrigatorio: true,  tipo: 'texto' },
  { id: 'pmoc-04', descricao: 'Verificar e limpar bandeja de condensado', obrigatorio: true,  tipo: 'texto' },
  { id: 'pmoc-05', descricao: 'Verificar e limpar dreno de condensado / sifão', obrigatorio: true,  tipo: 'texto' },
  { id: 'pmoc-06', descricao: 'Temperatura de insuflamento (°C)', obrigatorio: true,  tipo: 'numero', unidade: '°C' },
  { id: 'pmoc-07', descricao: 'Temperatura de retorno (°C)', obrigatorio: true,  tipo: 'numero', unidade: '°C' },
  { id: 'pmoc-08', descricao: 'Corrente elétrica — unidade interna (A)', obrigatorio: true,  tipo: 'numero', unidade: 'A' },
  { id: 'pmoc-09', descricao: 'Tensão elétrica (V)', obrigatorio: true,  tipo: 'numero', unidade: 'V' },
  { id: 'pmoc-10', descricao: 'Verificar conexões elétricas e aperto de bornes', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Conforme', 'Reaperto realizado', 'Com defeito'] },
  { id: 'pmoc-11', descricao: 'Verificar estado e funcionamento do capacitor', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['OK', 'Substituído', 'Com defeito'] },
  { id: 'pmoc-12', descricao: 'Verificar estado das pás do ventilador (interna e externa)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['OK', 'Com deformação', 'Substituído'] },
  { id: 'pmoc-13', descricao: 'Verificar ruídos e vibrações anormais', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Sem ruídos', 'Ruído identificado e corrigido', 'Ruído persistente — aguardando peça'] },
  { id: 'pmoc-14', descricao: 'Pressão de sucção (bar)', obrigatorio: false, tipo: 'numero', unidade: 'bar' },
  { id: 'pmoc-15', descricao: 'Pressão de descarga (bar)', obrigatorio: false, tipo: 'numero', unidade: 'bar' },
  { id: 'pmoc-16', descricao: 'Verificar vazamento de fluido refrigerante', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Sem vazamento', 'Vazamento detectado e corrigido', 'Vazamento — carga necessária'] },
  { id: 'pmoc-17', descricao: 'Verificar isolamento térmico das tubulações', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Conforme', 'Degradado — recomendado substituição', 'Substituído'] },
  { id: 'pmoc-18', descricao: 'Verificar fixação e nivelamento das unidades', obrigatorio: false, tipo: 'texto' },
  { id: 'pmoc-19', descricao: 'Testar todos os modos de operação (frio, quente, ventilação)', obrigatorio: false, tipo: 'multipla_escolha', opcoes: ['Frio OK', 'Quente OK', 'Ventilação OK', 'Automático OK', 'Modo com falha'] },
  { id: 'pmoc-20', descricao: 'Registrar leituras e assinar laudo de manutenção', obrigatorio: true,  tipo: 'texto' },
];

const ANVISA_ITENS = [
  { id: 'anvisa-01', descricao: 'Verificar e limpar filtros de ar (classes G1, G2 ou F5)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Limpos e OK', 'Limpos com desgaste', 'Substituídos'] },
  { id: 'anvisa-02', descricao: 'Limpar e desinfetar serpentina evaporadora', obrigatorio: true,  tipo: 'texto' },
  { id: 'anvisa-03', descricao: 'Limpar e desinfetar bandeja de condensado', obrigatorio: true,  tipo: 'texto' },
  { id: 'anvisa-04', descricao: 'Verificar e eliminar água estagnada em bandejas e drenos', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Sem água estagnada', 'Removida', 'Tratada com biocida'] },
  { id: 'anvisa-05', descricao: 'Temperatura de insuflamento de ar (°C)', obrigatorio: true,  tipo: 'numero', unidade: '°C' },
  { id: 'anvisa-06', descricao: 'Temperatura ambiente do local atendido (°C)', obrigatorio: true,  tipo: 'numero', unidade: '°C' },
  { id: 'anvisa-07', descricao: 'Umidade relativa do ar (%)', obrigatorio: true,  tipo: 'numero', unidade: '%' },
  { id: 'anvisa-08', descricao: 'Concentração de CO₂ no ambiente (ppm)', obrigatorio: false, tipo: 'numero', unidade: 'ppm' },
  { id: 'anvisa-09', descricao: 'Verificar presença de odores, mofo ou contaminantes visíveis', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Não detectado', 'Detectado e tratado', 'Detectado — aguardando ação'] },
  { id: 'anvisa-10', descricao: 'Inspecionar dutos de ar (sujidade, biofilme, obstrução)', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Conforme', 'Limpeza realizada', 'Higienização com biocida'] },
  { id: 'anvisa-11', descricao: 'Limpar difusores, grelhas e registros de ar', obrigatorio: true,  tipo: 'texto' },
  { id: 'anvisa-12', descricao: 'Verificar estanqueidade e vedação do sistema', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Conforme', 'Vazamento corrigido', 'Vazamento pendente'] },
  { id: 'anvisa-13', descricao: 'Verificar funcionamento da entrada de ar externo (VAO/damper)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Operando normalmente', 'Ajustado', 'Com defeito', 'Não aplicável'] },
  { id: 'anvisa-14', descricao: 'Verificar funcionamento do exaustor / retorno de ar', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Operando normalmente', 'Com defeito', 'Não aplicável'] },
  { id: 'anvisa-15', descricao: 'Aplicar produto biocida nos componentes internos (se indicado)', obrigatorio: false, tipo: 'texto' },
  { id: 'anvisa-16', descricao: 'Registrar e assinar Relatório de Manutenção — RDC ANVISA 09/2003', obrigatorio: true,  tipo: 'texto' },
];

// Limpeza química de unidade EVAPORADORA: foco em limpeza e desinfecção (remoção de carga orgânica e biológica)
const LQ_RESULTADO = ['Realizada — sem resíduos', 'Realizada — sujidade residual', 'Não realizada'];
const LIMPEZA_QUIMICA_ITENS = [
  { id: 'lq-01', descricao: 'Filtros de ar: limpeza e desinfecção (remoção de poeira e carga orgânica/biológica)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Limpos e desinfetados', 'Limpos — substituição recomendada', 'Substituídos'] },
  { id: 'lq-02', descricao: 'Serpentina evaporadora: limpeza química e desinfecção (remoção de carga orgânica e biológica das aletas)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: LQ_RESULTADO },
  { id: 'lq-03', descricao: 'Bandeja de dreno: limpeza e desinfecção (remoção de lodo, biofilme e carga orgânica)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: LQ_RESULTADO },
  { id: 'lq-04', descricao: 'Carcaça e gabinete interno: limpeza e desinfecção (remoção de sujidade, mofo e carga biológica)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: LQ_RESULTADO },
  { id: 'lq-05', descricao: 'Ventiladores e turbinas: limpeza e desinfecção (remoção de carga orgânica e biológica das pás/rotor)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: LQ_RESULTADO },
  { id: 'lq-06', descricao: 'Inspeção do dreno (obstrução, caimento, sifão e conexões)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Livre', 'Desobstruído', 'Obstrução persistente'] },
  { id: 'lq-07', descricao: 'Teste de escoamento de condensado (verter água na bandeja e acompanhar o fluxo)', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Escoamento normal', 'Escoamento lento — corrigido', 'Escoamento comprometido — pendente'] },
  { id: 'lq-08', descricao: 'Produto(s) químico(s) utilizado(s): nome e princípio ativo (limpante e desinfetante)', obrigatorio: true,  tipo: 'texto' },
  { id: 'lq-09', descricao: 'Fabricante, lote e registro/notificação do produto na ANVISA', obrigatorio: false, tipo: 'texto' },
  { id: 'lq-10', descricao: 'Diluição aplicada e tempo de contato do produto', obrigatorio: true,  tipo: 'texto' },
  { id: 'lq-11', descricao: 'Enxágue e remoção dos resíduos químicos', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Enxaguado — sem resíduos', 'Enxaguado — resíduo visível', 'Não aplicável'] },
  { id: 'lq-12', descricao: 'Observações e ocorrências', obrigatorio: false, tipo: 'texto' },
];

const CORRETIVA_PADRAO_ITENS = [
  { id: 'corr-01', descricao: 'Defeito relatado pelo cliente', obrigatorio: true,  tipo: 'texto' },
  { id: 'corr-02', descricao: 'Diagnóstico realizado — causa identificada', obrigatorio: true,  tipo: 'texto' },
  { id: 'corr-03', descricao: 'Equipamento liga e opera após o reparo?', obrigatorio: true,  tipo: 'escolha_unica', opcoes: ['Sim', 'Parcialmente', 'Não — aguardando peça'] },
  { id: 'corr-04', descricao: 'Tensão elétrica (V)', obrigatorio: false, tipo: 'numero', unidade: 'V' },
  { id: 'corr-05', descricao: 'Corrente elétrica (A)', obrigatorio: false, tipo: 'numero', unidade: 'A' },
  { id: 'corr-06', descricao: 'Verificar vazamento de fluido refrigerante', obrigatorio: false, tipo: 'escolha_unica', opcoes: ['Sem vazamento', 'Vazamento corrigido', 'Vazamento — carga necessária'] },
  { id: 'corr-07', descricao: 'Peças substituídas (descrever)', obrigatorio: false, tipo: 'texto' },
  { id: 'corr-08', descricao: 'Teste final de funcionamento (temperaturas de insuflamento e retorno)', obrigatorio: true,  tipo: 'texto' },
  { id: 'corr-09', descricao: 'Recomendações ao cliente', obrigatorio: false, tipo: 'texto' },
];

@Injectable()
export class ModelosChecklistService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(page = 1, perPage = 20) {
    const skip = (page - 1) * perPage;
    const [data, total] = await Promise.all([
      this.prisma.modeloChecklist.findMany({
        include: { tipoServico: { select: { id: true, sigla: true, nome: true, corHex: true } } },
        orderBy: { nome: 'asc' },
        skip,
        take: perPage,
      }),
      this.prisma.modeloChecklist.count(),
    ]);
    return { data, total, page, perPage };
  }

  async seedPmocSplitHiwall() {
    const nome = 'PMOC Split Hi-Wall — Padrão ABRAVA';
    const existing = await this.prisma.modeloChecklist.findFirst({ where: { nome } });
    if (existing) return existing;
    return this.prisma.modeloChecklist.create({
      data: { nome, tipo: 'preventiva', itens: PMOC_SPLIT_HIWALL_ITENS as unknown as Prisma.InputJsonValue },
    });
  }

  async seedAnvisa() {
    const nome = 'ANVISA — Climatização em Serviços de Saúde (RDC 09/2003)';
    const existing = await this.prisma.modeloChecklist.findFirst({ where: { nome } });
    if (existing) return existing;
    return this.prisma.modeloChecklist.create({
      data: { nome, tipo: 'preventiva', itens: ANVISA_ITENS as unknown as Prisma.InputJsonValue },
    });
  }

  /**
   * Limpeza química (unidade evaporadora). Se a empresa tem o tipo de serviço "LQ" e nenhum outro
   * checklist já está ligado a ele, o modelo fica ligado ao LQ e passa a ser o padrão das O.S. de
   * limpeza química; do contrário é criado sem vínculo (escolha manual no plano), sem competir
   * com um checklist que a empresa já definiu para esse serviço.
   */
  async seedLimpezaQuimica() {
    const nome = 'Limpeza Química — Unidade evaporadora (limpeza e desinfecção)';
    const existing = await this.prisma.modeloChecklist.findFirst({ where: { nome } });
    if (existing) return existing;
    const lq = await this.prisma.tipoServico.findFirst({ where: { sigla: 'LQ' }, select: { id: true } });
    const jaLigado = lq
      ? await this.prisma.modeloChecklist.count({ where: { tipoServicoId: lq.id } })
      : 1;
    return this.prisma.modeloChecklist.create({
      data: {
        nome,
        tipo: 'preventiva',
        tipoServicoId: lq && jaLigado === 0 ? lq.id : null,
        itens: LIMPEZA_QUIMICA_ITENS as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /** Cria o modelo ligado ao tipo de serviço da sigla, se esse tipo existe e ainda não tem checklist próprio. */
  private async seedPorServico(nome: string, sigla: string, itens: unknown[]) {
    const existing = await this.prisma.modeloChecklist.findFirst({ where: { nome } });
    if (existing) return existing;
    const ts = await this.prisma.tipoServico.findFirst({ where: { sigla }, select: { id: true } });
    const jaLigado = ts ? await this.prisma.modeloChecklist.count({ where: { tipoServicoId: ts.id } }) : 1;
    return this.prisma.modeloChecklist.create({
      data: {
        nome,
        tipo: null, // serve para qualquer tipo de manutenção (inclusive "não se aplica")
        tipoServicoId: ts && jaLigado === 0 ? ts.id : null,
        itens: itens as unknown as Prisma.InputJsonValue,
      },
    });
  }

  seedInstalacaoNova() {
    return this.seedPorServico(INSTALACAO_NOVA_NOME, 'IN', INSTALACAO_NOVA_ITENS);
  }

  seedVisitaTecnica() {
    return this.seedPorServico(VISITA_TECNICA_NOME, 'VT', VISITA_TECNICA_ITENS);
  }

  seedAtendimentoCredenciado() {
    return this.seedPorServico(ATENDIMENTO_CREDENCIADO_NOME, 'AC', ATENDIMENTO_CREDENCIADO_ITENS);
  }

  /**
   * Empresas que já usam o tipo "AC" (Atendimento credenciado) e ainda não têm nenhum checklist ligado a ele
   * recebem o padrão. Não mexe em quem já ligou outro checklist ao AC e não cria o tipo onde ele não existe.
   */
  async garantirAtendimentoCredenciado() {
    const ac = await this.prisma.tipoServico.findFirst({ where: { sigla: 'AC' }, select: { id: true } });
    if (!ac) return null;
    if ((await this.prisma.modeloChecklist.count({ where: { tipoServicoId: ac.id } })) > 0) return null;
    return this.seedAtendimentoCredenciado();
  }

  async seedCorretiva() {
    const nome = 'Corretiva — Diagnóstico e reparo (padrão)';
    const existing = await this.prisma.modeloChecklist.findFirst({ where: { nome } });
    if (existing) return existing;
    return this.prisma.modeloChecklist.create({
      data: { nome, tipo: 'corretiva', itens: CORRETIVA_PADRAO_ITENS as unknown as Prisma.InputJsonValue },
    });
  }

  async findOne(id: string) {
    const m = await this.prisma.modeloChecklist.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Modelo de checklist não encontrado');
    return m;
  }

  create(dto: CreateModeloChecklistDto) {
    return this.prisma.modeloChecklist.create({
      data: {
        nome: dto.nome,
        tipo: dto.tipo ?? null,
        tipoServicoId: dto.tipoServicoId ?? null,
        itens: dto.itens as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async update(id: string, dto: CreateModeloChecklistDto) {
    await this.findOne(id);
    return this.prisma.modeloChecklist.update({
      where: { id },
      data: {
        nome: dto.nome,
        tipo: dto.tipo ?? null,
        tipoServicoId: dto.tipoServicoId ?? null,
        itens: dto.itens as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    return this.prisma.modeloChecklist.delete({ where: { id } });
  }
}
