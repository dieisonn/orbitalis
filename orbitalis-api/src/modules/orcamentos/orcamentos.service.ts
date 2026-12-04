import { gerarOrcamentoPdf } from './orcamento-pdf';
import { randomUUID } from 'crypto';
import { ArmazenamentoService, chaveAnexo } from '../armazenamento/armazenamento.service';
import { getTenantId } from '../../common/tenant.context';
import { baixarLogo } from '../nfse/logo';
import { normalizarImpressao } from './orcamento-impressao';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OrcamentoStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AnexoOrcamentoDto, CreateOrcamentoDto } from './dto/create-orcamento.dto';
import { ProdutosService } from '../produtos/produtos.service';
import { runWithTenant } from '../../common/tenant.context';
import { calcularTotais } from './orcamento-totais';
import { AgendaService } from '../agenda/agenda.service';
import { resolverChecklistItens } from '../../common/checklist-resolver';

const TIPOS_ANEXO = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
const ORDEM_ITENS: Prisma.OrcamentoItemOrderByWithRelationInput[] = [{ ordem: 'asc' }, { descricao: 'asc' }];
// 3 MB: o site (Vercel) só repassa requisições de até 4,5 MB e o arquivo viaja em base64 (+33%)
const MAX_ANEXO_BYTES = 3 * 1024 * 1024;
const MAX_ANEXOS = 20;

// Dados que o cliente pode ver pelo link público (sem informações internas da operação)
const INCLUDE_PUBLICO = {
  cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true, documento: true, endereco: true, telefone: true, celular: true, email: true, cidade: true, uf: true } },
  criadoPor: { select: { id: true, nome: true, email: true } },
  itens: {
    orderBy: ORDEM_ITENS,
    select: { id: true, descricao: true, quantidade: true, unidade: true, precoUnitario: true, observacao: true, categoria: true, produtoId: true, servicoId: true },
  },
  parcelas: { orderBy: { numero: 'asc' as const }, select: { id: true, numero: true, vencimento: true, valor: true } },
} as const;

// Visão do admin: inclui como a O.S. será/foi gerada, itens completos e anexos (sem o conteúdo do arquivo)
const INCLUDE_FULL = {
  ...INCLUDE_PUBLICO,
  itens: { orderBy: ORDEM_ITENS },
  ambiente: { select: { id: true, nome: true } },
  tipoServico: { select: { id: true, sigla: true, nome: true, corHex: true } },
  modeloChecklist: { select: { id: true, nome: true } },
  ordemServico: { select: { id: true, numero: true, status: true } },
  venda: { select: { id: true, numero: true, status: true } },
  anexos: { orderBy: { criadoEm: 'asc' as const }, select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true } },
} as const;

// O link público mostra a proposta; ids, vínculos e anotações internas ficam de fora
function paraPublico<T extends Record<string, any>>(orc: T) {
  const {
    empresaId, criadoPorId, clienteId, ambienteId, tipoServicoId, modeloChecklistId, ordemServicoId, visitaOrigemId, observacoesInternas, ...visivel
  } = orc;
  void empresaId; void criadoPorId; void clienteId; void ambienteId;
  void tipoServicoId; void modeloChecklistId; void ordemServicoId; void visitaOrigemId; void observacoesInternas;
  return comTotais(visivel);
}

/** Acrescenta `totais` (subtotal, desconto, frete, total) calculados dos itens. */
function comTotais<T extends { itens?: { quantidade: any; precoUnitario: any }[]; descontoTipo?: string; desconto?: any; frete?: any }>(orc: T) {
  return { ...orc, totais: calcularTotais(orc.itens ?? [], orc.descontoTipo, orc.desconto, orc.frete) };
}

@Injectable()
export class OrcamentosService {
  private readonly logger = new Logger(OrcamentosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agenda: AgendaService,
    private readonly produtos: ProdutosService,
    private readonly armazenamento: ArmazenamentoService,
  ) {}

  async listar(clienteId?: string, status?: OrcamentoStatus) {
    const lista = await this.prisma.orcamento.findMany({
      where: {
        ...(clienteId ? { clienteId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
        ordemServico: { select: { id: true, numero: true } },
        itens: { select: { quantidade: true, precoUnitario: true } },
      },
      orderBy: { criadoEm: 'desc' },
      take: 1000, // teto de segurança: a tela lista os mais recentes; use filtros para o restante
    });
    // a lista traz só o total (não os itens)
    return lista.map(({ itens, ...o }) => ({
      ...o,
      _count: { itens: itens.length },
      total: calcularTotais(itens, o.descontoTipo, Number(o.desconto), Number(o.frete)).total,
    }));
  }

  /**
   * Lista paginada no banco, com busca (número, título, cliente), filtro de status e ordenação.
   * Só o total (valor) não existe como coluna: ordenar por ele carrega até 5.000 propostas do filtro e ordena em memória.
   */
  async listarPaginado(f: { q?: string; status?: OrcamentoStatus; clienteId?: string }, pagina: number, limite: number, ordem?: string, dir?: string) {
    const lim = Math.min(Math.max(Math.floor(limite) || 50, 10), 200);
    const pag = Math.max(Math.floor(pagina) || 1, 1);
    const q = f.q?.trim();
    const num = q && /^#?\d{1,9}$/.test(q) ? Number(q.replace('#', '')) : null;
    const where: Prisma.OrcamentoWhereInput = {
      ...(f.clienteId ? { clienteId: f.clienteId } : {}),
      ...(f.status && Object.values(OrcamentoStatus).includes(f.status) ? { status: f.status } : {}),
      ...(q
        ? {
            OR: [
              ...(num !== null ? [{ numero: num }] : []),
              { titulo: { contains: q, mode: 'insensitive' as const } },
              { cliente: { OR: [{ razaoSocial: { contains: q, mode: 'insensitive' as const } }, { nomeFantasia: { contains: q, mode: 'insensitive' as const } }] } },
            ],
          }
        : {}),
    };
    const sentido: Prisma.SortOrder = dir === 'asc' ? 'asc' : 'desc';
    const include = {
      cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } },
      ordemServico: { select: { id: true, numero: true } },
      itens: { select: { quantidade: true, precoUnitario: true } },
    } satisfies Prisma.OrcamentoInclude;
    const comTotal = (lista: Array<Prisma.OrcamentoGetPayload<{ include: typeof include }>>) =>
      lista.map(({ itens, ...o }) => ({
        ...o,
        _count: { itens: itens.length },
        total: calcularTotais(itens, o.descontoTipo, Number(o.desconto), Number(o.frete)).total,
      }));

    if (ordem === 'total') {
      const todos = comTotal(await this.prisma.orcamento.findMany({ where, include, orderBy: { criadoEm: 'desc' }, take: 5000 }));
      todos.sort((a, b) => (sentido === 'asc' ? 1 : -1) * (a.total - b.total) || b.numero - a.numero);
      return { itens: todos.slice((pag - 1) * lim, pag * lim), total: todos.length, pagina: pag, limite: lim };
    }
    const orderBy: Prisma.OrcamentoOrderByWithRelationInput[] =
      ordem === 'titulo' ? [{ titulo: sentido }, { numero: 'desc' }]
      : ordem === 'cliente' ? [{ cliente: { razaoSocial: sentido } }, { numero: 'desc' }]
      : ordem === 'itens' ? [{ itens: { _count: sentido } }, { numero: 'desc' }]
      : ordem === 'data' ? [{ criadoEm: sentido }]
      : ordem === 'status' ? [{ status: sentido }, { numero: 'desc' }]
      : [{ numero: ordem === 'numero' ? sentido : 'desc' }];
    const [total, lista] = await Promise.all([
      this.prisma.orcamento.count({ where }),
      this.prisma.orcamento.findMany({ where, include, orderBy, skip: (pag - 1) * lim, take: lim }),
    ]);
    return { itens: comTotal(lista), total, pagina: pag, limite: lim };
  }

  async buscarPorId(id: string) {
    const orc = await this.prisma.orcamento.findUnique({
      where: { id },
      include: INCLUDE_FULL,
    });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    const visitaOrigem = orc.visitaOrigemId
      ? await this.prisma.ordemServico.findUnique({
          where: { id: orc.visitaOrigemId },
          select: { id: true, numero: true, dataConclusao: true, tipoServico: { select: { sigla: true } } },
        })
      : null;
    return { ...comTotais(orc), visitaOrigem };
  }

  async buscarPorToken(token: string) {
    const orc = await this.prisma.orcamento.findUnique({
      where: { tokenPublico: token },
      include: INCLUDE_PUBLICO,
    });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    // A página de aprovação mostra a marca da empresa (logo e contato)
    const { impressao, ...empresa } = await this.empresaDoOrcamento(orc.empresaId);
    void impressao;
    return { ...paraPublico(orc), empresa };
  }

  /** Dados públicos da empresa dona do orçamento (nome, contato e logo) para a página de aprovação e o PDF. */
  private async empresaDoOrcamento(empresaId: string | null) {
    const cfg = empresaId ? await this.prisma.configuracaoEmpresa.findFirst({ where: { empresaId } }) : await this.prisma.configuracaoEmpresa.findFirst();
    // Empresa que ainda não preencheu Configurações: usa o nome do cadastro (nunca um "Empresa" genérico)
    const cadastro = cfg?.nomeEmpresa || !empresaId ? null : await this.prisma.empresa.findUnique({ where: { id: empresaId }, select: { nomeEmpresa: true, nomeFantasia: true } });
    return {
      nome: cfg?.nomeEmpresa ?? cadastro?.nomeEmpresa ?? 'Empresa', fantasia: cfg?.nomeFantasia ?? cadastro?.nomeFantasia ?? null, cnpj: cfg?.cnpj ?? null, telefone: cfg?.telefone ?? null,
      email: cfg?.email ?? null, site: cfg?.site ?? null, endereco: cfg?.endereco ?? null, cidade: cfg?.cidade ?? null, uf: cfg?.uf ?? null,
      impressao: normalizarImpressao(cfg?.orcamentoImpressao),
      logoUrl: cfg?.logoUrl ?? null, corPrimaria: cfg?.corPrimaria ?? null,
    };
  }

  /** PDF da proposta, para baixar e enviar. */
  async arquivoPdf(id: string, empresaId?: string | null) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, include: INCLUDE_PUBLICO });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    return this.montarPdf(orc, empresaId ?? orc.empresaId);
  }

  async arquivoPdfPublico(token: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { tokenPublico: token }, include: INCLUDE_PUBLICO });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    return this.montarPdf(orc, orc.empresaId);
  }

  private async montarPdf(orc: any, empresaId: string | null) {
    const emp = await this.empresaDoOrcamento(empresaId);
    // Dados do cadastro de cada item (código, descrição, NCM), quando o item foi escolhido de lá
    const idsProd = [...new Set(orc.itens.map((i: any) => i.produtoId).filter(Boolean))] as string[];
    const idsServ = [...new Set(orc.itens.map((i: any) => i.servicoId).filter(Boolean))] as string[];
    const [prods, servs] = await Promise.all([
      idsProd.length ? this.prisma.produto.findMany({ where: { id: { in: idsProd } }, select: { id: true, codigoInterno: true, codigoBarras: true, descricao: true, ncm: true } }) : [],
      idsServ.length ? this.prisma.servico.findMany({ where: { id: { in: idsServ } }, select: { id: true, codigo: true, descricao: true } }) : [],
    ]);
    const pMap = new Map<string, any>(prods.map((p: any): [string, any] => [p.id, p]));
    const sMap = new Map<string, any>(servs.map((s: any): [string, any] => [s.id, s]));
    const itens = orc.itens.map((i: any) => {
      const p = i.produtoId ? pMap.get(i.produtoId) : null;
      const s = i.servicoId ? sMap.get(i.servicoId) : null;
      return { ...i, codigo: p ? p.codigoInterno || p.codigoBarras || null : s?.codigo ?? null, detalhe: p?.descricao ?? s?.descricao ?? null, ncm: p?.ncm ?? null };
    });
    // Anexos: imagens JPG/PNG podem sair no PDF (até 8, para o arquivo não ficar enorme); os demais saem só pelo nome
    const opcoes = emp.impressao;
    const anexosLista = opcoes.anexos
      ? await this.prisma.orcamentoAnexo.findMany({ where: { orcamentoId: orc.id }, orderBy: { criadoEm: 'asc' }, select: { id: true, nome: true, tipo: true, conteudo: true, storageKey: true } })
      : [];
    const anexos: { nome: string; imagem: Buffer | null }[] = [];
    let imagens = 0;
    for (const a of anexosLista) {
      let imagem: Buffer | null = null;
      if (opcoes.imagemAnexo && ['image/jpeg', 'image/png'].includes(a.tipo) && imagens < 8) {
        try { imagem = a.storageKey ? await this.armazenamento.ler(a.storageKey) : Buffer.from(a.conteudo ?? []); imagens++; } catch { imagem = null; }
      }
      anexos.push({ nome: a.nome, imagem });
    }
    const pdf = await gerarOrcamentoPdf({ ...orc, itens, anexos }, emp, await baixarLogo(emp.logoUrl), opcoes);
    const limpa = (t: string) => t.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim();
    const nome = `${limpa(emp.fantasia || emp.nome).slice(0, 60)} - ${limpa(orc.cliente.nomeFantasia || orc.cliente.razaoSocial).slice(0, 60)} - ORC-${String(orc.numero).padStart(4, '0')}.pdf`;
    return { pdf, nome };
  }

  /** Produtos e serviços do orçamento precisam existir na empresa (a consulta já é filtrada por tenant). */
  private async validarItensDoCadastro(itens: { produtoId?: string | null; servicoId?: string | null }[]) {
    const prod = [...new Set(itens.map((i) => i.produtoId).filter((x): x is string => !!x))];
    const serv = [...new Set(itens.map((i) => i.servicoId).filter((x): x is string => !!x))];
    if (prod.length && (await this.prisma.produto.count({ where: { id: { in: prod }, deletedAt: null } })) !== prod.length)
      throw new BadRequestException('Um dos produtos do orçamento não foi encontrado');
    if (serv.length && (await this.prisma.servico.count({ where: { id: { in: serv }, deletedAt: null } })) !== serv.length)
      throw new BadRequestException('Um dos serviços do orçamento não foi encontrado');
  }

  private itensData(itens: CreateOrcamentoDto['itens']) {
    return itens.map((item, i) => ({
      descricao: item.descricao,
      unidade: item.unidade ?? 'un',
      quantidade: item.quantidade,
      precoUnitario: item.precoUnitario,
      categoria: item.categoria ?? (item.produtoId ? 'peca' : 'servico'),
      produtoId: item.produtoId ?? null,
      servicoId: item.servicoId ?? null,
      observacao: item.observacao?.trim() || null,
      ordem: i,
    }));
  }

  /** A soma das parcelas precisa bater com o total (diferença de até 1 centavo é aceita). */
  private validarParcelas(parcelas: { valor: number }[] | undefined, total: number) {
    if (!parcelas?.length) return;
    const soma = Math.round(parcelas.reduce((t, p) => t + Number(p.valor), 0) * 100) / 100;
    if (Math.abs(soma - total) > 0.011)
      throw new BadRequestException(`A soma das parcelas (R$ ${soma.toFixed(2)}) precisa ser igual ao total do orçamento (R$ ${total.toFixed(2)})`);
  }

  private parcelasData(parcelas: { vencimento?: string | null; valor: number }[]) {
    // sem data (ainda não definida) vai para o fim, na ordem em que vieram
    return [...parcelas]
      .sort((a, b) => (a.vencimento && b.vencimento ? a.vencimento.localeCompare(b.vencimento) : a.vencimento ? -1 : b.vencimento ? 1 : 0))
      .map((p, i) => ({ numero: i + 1, vencimento: p.vencimento ? new Date(`${p.vencimento.slice(0, 10)}T12:00:00Z`) : null, valor: p.valor }));
  }

  async criar(dto: CreateOrcamentoDto, criadoPorId: string) {
    await this.validarAmbienteDoCliente(dto.ambienteId, dto.clienteId);
    await this.validarVisitaOrigem(dto.visitaOrigemId, dto.clienteId);
    await this.validarItensDoCadastro(dto.itens);
    const totais = calcularTotais(dto.itens, dto.descontoTipo, dto.desconto, dto.frete);
    this.validarParcelas(dto.parcelas, totais.total);
    // Textos padrão da empresa entram sozinhos quando não vêm no pedido (a tela já os mostra preenchidos para editar)
    const cfg = await this.prisma.configuracaoEmpresa.findFirst({ select: { orcamentoIntroducao: true, observacoesOrcamento: true } });
    const criado = await this.prisma.orcamento.create({
      data: {
        titulo: dto.titulo,
        introducao: dto.introducao ?? cfg?.orcamentoIntroducao ?? null,
        observacoes: dto.observacoes ?? cfg?.observacoesOrcamento ?? undefined,
        observacoesInternas: dto.observacoesInternas || null,
        validadeDias: dto.validadeDias ?? 30,
        clienteId: dto.clienteId,
        criadoPorId,
        ambienteId: dto.ambienteId ?? null,
        tipoOs: dto.tipoOs ?? 'corretiva',
        geraOs: dto.geraOs ?? true,
        tipoServicoId: dto.tipoServicoId ?? null,
        modeloChecklistId: dto.modeloChecklistId ?? null,
        visitaOrigemId: dto.visitaOrigemId ?? null,
        descontoTipo: dto.descontoTipo ?? 'valor',
        desconto: dto.desconto ?? 0,
        frete: dto.frete ?? 0,
        formaPagamento: dto.formaPagamento || null,
        condicaoPagamento: dto.condicaoPagamento ?? null,
        itens: { create: this.itensData(dto.itens) },
        ...(dto.parcelas?.length ? { parcelas: { create: this.parcelasData(dto.parcelas) } } : {}),
      },
      include: INCLUDE_FULL,
    });
    return { ...comTotais(criado), avisos: [] as string[] };
  }

  /** Cópia como rascunho: mesmos textos, itens e condições; número, link e datas novos. Sem parcelas, anexos, O.S. e visita de origem. */
  async duplicar(id: string, criadoPorId: string) {
    const o = await this.prisma.orcamento.findUnique({ where: { id }, include: { itens: { orderBy: { ordem: 'asc' } } } });
    if (!o) throw new NotFoundException('Orçamento não encontrado');
    const titulo = `${o.titulo} (cópia)`.slice(0, 255);
    const criado = await this.prisma.orcamento.create({
      data: {
        titulo,
        introducao: o.introducao,
        observacoes: o.observacoes,
        observacoesInternas: o.observacoesInternas,
        validadeDias: o.validadeDias,
        clienteId: o.clienteId,
        criadoPorId,
        ambienteId: o.ambienteId,
        tipoOs: o.tipoOs,
        geraOs: o.geraOs,
        tipoServicoId: o.tipoServicoId,
        modeloChecklistId: o.modeloChecklistId,
        descontoTipo: o.descontoTipo,
        desconto: o.desconto,
        frete: o.frete,
        formaPagamento: o.formaPagamento,
        condicaoPagamento: o.condicaoPagamento,
        itens: {
          create: o.itens.map((i, n) => ({
            descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, precoUnitario: i.precoUnitario,
            categoria: i.categoria, produtoId: i.produtoId, servicoId: i.servicoId, observacao: i.observacao, ordem: n,
          })),
        },
      },
      include: INCLUDE_FULL,
    });
    return { ...comTotais(criado), avisos: [] as string[] };
  }

  /**
   * Mantém a venda do orçamento: aprovado → existe (e fica ativa); qualquer outro status → cancelada.
   * Atualiza título, cliente e total conforme o orçamento.
   */
  async sincronizarVenda(orcamentoId: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { itens: true } });
    if (!orc) return;
    const existente = await this.prisma.venda.findFirst({ where: { orcamentoId } });
    if (orc.status !== 'aprovado') {
      if (existente && existente.status !== 'cancelada') await this.prisma.venda.update({ where: { id: existente.id }, data: { status: 'cancelada' } });
      return;
    }
    const total = calcularTotais(orc.itens, orc.descontoTipo, Number(orc.desconto), Number(orc.frete)).total;
    if (existente) {
      await this.prisma.venda.update({ where: { id: existente.id }, data: { status: 'ativa', titulo: orc.titulo, clienteId: orc.clienteId, total } });
    } else {
      await this.prisma.venda.create({ data: { clienteId: orc.clienteId, orcamentoId, titulo: orc.titulo, total } });
    }
  }

  /** Edita em qualquer status. O estoque já baixado é conciliado com os novos itens. */
  async atualizar(id: string, dto: Partial<CreateOrcamentoDto>, usuarioId: string | null = null) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, include: { itens: true, parcelas: true } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (dto.itens && (await this.prisma.devolucaoVenda.count({ where: { venda: { orcamentoId: id } } })) > 0)
      throw new BadRequestException('Esta venda já tem devolução registrada: os itens não podem mais ser alterados.');

    // Troca de cliente: só enquanto nada foi gerado a partir do orçamento (O.S., nota, conta a receber)
    const trocaCliente = !!dto.clienteId && dto.clienteId !== orc.clienteId;
    if (trocaCliente) {
      const [lanc, notas] = await Promise.all([
        this.prisma.lancamento.count({ where: { orcamentoId: id } }),
        this.prisma.notaFiscalServico.count({ where: { orcamentoId: id } }),
      ]);
      if (orc.ordemServicoId || lanc > 0 || notas > 0)
        throw new BadRequestException('Não dá para trocar o cliente: este orçamento já tem O.S., conta a receber ou nota fiscal. Duplique o orçamento e escolha o outro cliente.');
      const novo = await this.prisma.cliente.findFirst({ where: { id: dto.clienteId!, deletedAt: null }, select: { id: true } });
      if (!novo) throw new NotFoundException('Cliente não encontrado');
    }
    const clienteFinal = trocaCliente ? dto.clienteId! : orc.clienteId;
    // ambiente e visita de origem pertencem ao cliente: ao trocar, saem se não vierem do novo
    const ambienteDoPedido = dto.ambienteId !== undefined ? dto.ambienteId : (trocaCliente ? null : undefined);
    const visitaDoPedido = dto.visitaOrigemId !== undefined ? dto.visitaOrigemId : (trocaCliente ? null : undefined);
    await this.validarAmbienteDoCliente(ambienteDoPedido ?? undefined, clienteFinal);
    await this.validarVisitaOrigem(visitaDoPedido, clienteFinal);
    if (dto.itens) await this.validarItensDoCadastro(dto.itens);

    const itensNovos = dto.itens ?? orc.itens;
    const tipoDesc = dto.descontoTipo ?? (orc.descontoTipo as 'valor' | 'percentual');
    const desc = dto.desconto ?? Number(orc.desconto);
    const frete = dto.frete ?? Number(orc.frete);
    const totais = calcularTotais(itensNovos, tipoDesc, desc, frete);
    this.validarParcelas(dto.parcelas, totais.total);
    // parcelas antigas que já não fecham com o novo total saem (evita documento inconsistente)
    const parcelasAntigasInvalidas = !dto.parcelas && orc.parcelas.length > 0
      && Math.abs(orc.parcelas.reduce((t, p) => t + Number(p.valor), 0) - totais.total) > 0.011;

    // devolve ao estoque o que este orçamento já baixou; depois de gravar, baixa de novo conforme os novos itens
    const mexeNosItens = !!dto.itens;
    const avisosPrevios = mexeNosItens ? await this.reconciliarEstoque(id, usuarioId, true) : [];

    await this.prisma.orcamento.update({
      where: { id },
      data: {
        ...(trocaCliente ? { clienteId: clienteFinal } : {}),
        ...(ambienteDoPedido !== undefined ? { ambienteId: ambienteDoPedido } : {}),
        ...(visitaDoPedido !== undefined ? { visitaOrigemId: visitaDoPedido } : {}),
        ...(dto.tipoOs ? { tipoOs: dto.tipoOs } : {}),
        ...(dto.geraOs !== undefined ? { geraOs: dto.geraOs } : {}),
        ...(dto.tipoServicoId !== undefined ? { tipoServicoId: dto.tipoServicoId } : {}),
        ...(dto.modeloChecklistId !== undefined ? { modeloChecklistId: dto.modeloChecklistId } : {}),
        ...(dto.titulo    ? { titulo: dto.titulo }       : {}),
        ...(dto.introducao !== undefined ? { introducao: dto.introducao } : {}),
        ...(dto.observacoes !== undefined ? { observacoes: dto.observacoes } : {}),
        ...(dto.observacoesInternas !== undefined ? { observacoesInternas: dto.observacoesInternas || null } : {}),
        ...(dto.validadeDias ? { validadeDias: dto.validadeDias } : {}),
        ...(dto.descontoTipo ? { descontoTipo: dto.descontoTipo } : {}),
        ...(dto.desconto !== undefined ? { desconto: dto.desconto } : {}),
        ...(dto.frete !== undefined ? { frete: dto.frete } : {}),
        ...(dto.formaPagamento !== undefined ? { formaPagamento: dto.formaPagamento || null } : {}),
        ...(dto.condicaoPagamento !== undefined ? { condicaoPagamento: dto.condicaoPagamento } : {}),
        ...(dto.itens ? { itens: { deleteMany: {}, create: this.itensData(dto.itens) } } : {}),
        ...(dto.parcelas
          ? { parcelas: { deleteMany: {}, create: this.parcelasData(dto.parcelas) } }
          : parcelasAntigasInvalidas ? { parcelas: { deleteMany: {} } } : {}),
      },
    });

    const avisos = [...avisosPrevios, ...(mexeNosItens ? await this.reconciliarEstoque(id, usuarioId) : [])];
    await this.sincronizarVenda(id);
    const atual = await this.prisma.orcamento.findUniqueOrThrow({ where: { id }, include: INCLUDE_FULL });
    return { ...comTotais(atual), avisos: [...avisos, ...(parcelasAntigasInvalidas ? ['As parcelas foram removidas porque o total mudou. Gere-as novamente.'] : [])] };
  }

  /**
   * Troca manual de status (qualquer direção). Aprovar baixa o estoque dos produtos (a O.S. é criada à parte, com data e técnico);
   * sair de "aprovado" devolve o estoque.
   */
  async alterarStatus(id: string, status: OrcamentoStatus, usuarioId: string | null) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status === status) throw new BadRequestException('O orçamento já está com este status');
    if (status === 'aprovado') {
      // Aprovar vira venda: aí a data de pagamento passa a ser obrigatória (no orçamento ela pode ficar em aberto)
      const semData = await this.prisma.orcamentoParcela.count({ where: { orcamentoId: id, vencimento: null } });
      if (semData > 0) throw new BadRequestException('Informe a data de pagamento antes de aprovar: edite o orçamento e preencha o vencimento.');
    }
    await this.prisma.orcamento.update({
      where: { id },
      data: {
        status,
        aprovadoEm: status === 'aprovado' ? new Date() : null,
        rejeitadoEm: status === 'rejeitado' ? new Date() : null,
      },
    });
    const avisos = await this.reconciliarEstoque(id, usuarioId);
    await this.sincronizarVenda(id);
    const atual = await this.prisma.orcamento.findUniqueOrThrow({ where: { id }, include: INCLUDE_FULL });
    return { ...comTotais(atual), avisos };
  }

  /**
   * Concilia a baixa de estoque dos itens-produto com o status: aprovado → saiu a quantidade inteira; outro status → nada saiu.
   * Cada item guarda o quanto já baixou, então repetir a chamada não baixa duas vezes. Falta de saldo vira aviso (o orçamento segue válido).
   * `zerar` devolve tudo (usado antes de trocar os itens).
   */
  async reconciliarEstoque(orcamentoId: string, usuarioId: string | null, zerar = false): Promise<string[]> {
    const orc = await this.prisma.orcamento.findUnique({ where: { id: orcamentoId }, include: { itens: true } });
    if (!orc) return [];
    const comProduto = orc.itens.filter((i) => i.produtoId);
    if (!comProduto.length) return [];
    const controlam = new Set(
      (await this.prisma.produto.findMany({ where: { id: { in: comProduto.map((i) => i.produtoId as string) } }, select: { id: true, controlaEstoque: true } }))
        .filter((p) => p.controlaEstoque).map((p) => p.id),
    );
    const aprovado = orc.status === 'aprovado' && !zerar;
    const avisos: string[] = [];
    const rotulo = `Orçamento #${String(orc.numero).padStart(4, '0')}`;

    for (const it of comProduto) {
      // o que já voltou por devolução de venda não sai de novo
      const alvo = aprovado ? Math.max(0, Number(it.quantidade) - Number(it.estoqueDevolvido)) : 0;
      const diff = Math.round((alvo - Number(it.estoqueBaixado)) * 1000) / 1000;
      if (Math.abs(diff) < 0.0005) continue;
      // produto que não controla estoque não tem saldo para mexer
      if (!controlam.has(it.produtoId as string) && diff > 0) continue;
      for (let tentativa = 1; ; tentativa++) {
        try {
          await this.prisma.$transaction(async (tx) => {
            await this.produtos.aplicarMovimentoTx(
              tx, it.produtoId as string,
              { tipo: diff > 0 ? 'saida' : 'entrada', quantidade: Math.abs(diff), documento: rotulo, observacao: diff > 0 ? `Baixa pelo ${rotulo}` : `Devolução do ${rotulo}` },
              diff > 0 ? 'uso_orcamento' : 'devolucao', usuarioId, { orcamentoId },
            );
            await tx.orcamentoItem.update({ where: { id: it.id }, data: { estoqueBaixado: alvo } });
          });
          break;
        } catch (e) {
          if (e instanceof ConflictException && tentativa < 3) continue;
          if (e instanceof BadRequestException || e instanceof NotFoundException || e instanceof ConflictException) {
            avisos.push(`${it.descricao}: ${diff > 0 ? 'estoque não baixado' : 'estoque não devolvido'} (${e.message})`);
            break;
          }
          throw e;
        }
      }
    }
    return avisos;
  }

  async enviar(id: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status !== 'rascunho')
      throw new BadRequestException('Apenas rascunhos podem ser enviados');

    const atual = await this.prisma.orcamento.update({
      where: { id },
      data: { status: OrcamentoStatus.enviado },
      include: INCLUDE_FULL,
    });
    return comTotais(atual);
  }

  async aprovar(token: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { tokenPublico: token } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status !== 'enviado')
      throw new BadRequestException('Este orçamento não está disponível para aprovação');

    const validade = new Date(orc.criadoEm.getTime() + orc.validadeDias * 86_400_000);
    if (validade < new Date())
      throw new BadRequestException('Este orçamento está vencido. Solicite uma nova proposta.');

    // Aprovação atômica: duas requisições simultâneas não aprovam (nem geram O.S.) duas vezes
    const { count } = await this.prisma.orcamento.updateMany({
      where: { id: orc.id, status: 'enviado' },
      data: { status: OrcamentoStatus.aprovado, aprovadoEm: new Date() },
    });
    if (count === 0)
      throw new BadRequestException('Este orçamento não está disponível para aprovação');

    // Baixa o estoque dos produtos (no contexto da empresa do orçamento: o link público não tem login)
    const baixar = () => this.reconciliarEstoque(orc.id, null).catch((err) => {
      this.logger.warn(`Orçamento ${orc.id}: baixa de estoque falhou: ${err?.message ?? err}`);
      return [] as string[];
    });
    const avisosEstoque = await (orc.empresaId ? runWithTenant(orc.empresaId, baixar) : baixar());
    if (avisosEstoque.length) this.logger.warn(`Orçamento ${orc.id} aprovado com avisos de estoque: ${avisosEstoque.join(' | ')}`);

    // A venda nasce com a aprovação (no contexto da empresa do orçamento: o link público não tem login)
    const criarVenda = () => this.sincronizarVenda(orc.id).catch((err) => this.logger.warn(`Orçamento ${orc.id}: venda não criada: ${err?.message ?? err}`));
    await (orc.empresaId ? runWithTenant(orc.empresaId, criarVenda) : criarVenda());

    // A O.S. não é criada aqui: quem programa precisa definir data, hora, técnico e dias (botão "Criar O.S." no orçamento aprovado).

    const atualizado = await this.prisma.orcamento.findUnique({ where: { id: orc.id }, include: INCLUDE_PUBLICO });
    return atualizado ? paraPublico(atualizado) : atualizado;
  }

  /**
   * Gera a O.S. de um orçamento aprovado (idempotente: se já existe, devolve a existente).
   * A O.S. nasce "aberta" para o admin fazer a triagem (técnico + data), com o checklist
   * do caso e os valores de mão de obra/peças vindos dos itens do orçamento.
   */
  async gerarOs(id: string, ambienteIdEscolhido?: string) {
    const orc = await this.prisma.orcamento.findUnique({
      where: { id },
      include: { itens: true },
    });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status !== 'aprovado')
      throw new BadRequestException('Só é possível gerar O.S. de um orçamento aprovado');

    if (orc.ordemServicoId) {
      return this.prisma.ordemServico.findUnique({ where: { id: orc.ordemServicoId } });
    }

    // Ambiente: escolhido agora > definido no orçamento > único ambiente ativo do cliente
    let ambienteId = ambienteIdEscolhido ?? orc.ambienteId ?? null;
    if (!ambienteId) {
      const ambientes = await this.prisma.ambiente.findMany({
        where: { clienteId: orc.clienteId, deletedAt: null },
        select: { id: true },
        take: 2,
      });
      if (ambientes.length === 1) ambienteId = ambientes[0].id;
    }
    if (!ambienteId)
      throw new BadRequestException('Escolha o ambiente onde o serviço será executado para gerar a O.S.');

    await this.validarAmbienteDoCliente(ambienteId, orc.clienteId);
    const ambiente = await this.prisma.ambiente.findUnique({
      where: { id: ambienteId },
      include: { equipamentos: { where: { deletedAt: null }, select: { id: true } } },
    });
    if (!ambiente) throw new NotFoundException('Ambiente não encontrado');

    const checklist = await resolverChecklistItens(this.prisma, {
      modeloChecklistId: orc.modeloChecklistId,
      tipo: orc.tipoOs,
      tipoServicoId: orc.tipoServicoId,
    });

    // O desconto do orçamento é rateado entre mão de obra e peças (o frete não entra na O.S.)
    const t = calcularTotais(orc.itens, orc.descontoTipo, Number(orc.desconto), Number(orc.frete));
    const fator = t.subtotal > 0 ? (t.subtotal - t.descontoValor) / t.subtotal : 1;
    const total = (cat: string) =>
      Math.round(
        orc.itens
          .filter((i) => i.categoria === cat)
          .reduce((soma, i) => soma + Number(i.quantidade) * Number(i.precoUnitario), 0) * fator * 100,
      ) / 100;
    const valorMaoObra = total('servico');
    const valorPecas = total('peca');

    // Aberta e agendada provisoriamente para amanhã; a triagem define técnico e data reais
    const provisoria = new Date();
    provisoria.setDate(provisoria.getDate() + 1);
    provisoria.setHours(12, 0, 0, 0);

    const osCriada = await this.prisma.$transaction(async (tx) => {
      const os = await tx.ordemServico.create({
        data: {
          ambienteId: ambiente.id,
          status: 'aberta',
          tipo: orc.tipoOs,
          origem: 'orcamento_aprovado',
          dataAgendamento: provisoria,
          tipoServicoId: orc.tipoServicoId,
          valorMaoObra: valorMaoObra > 0 ? valorMaoObra : null,
          valorPecas: valorPecas > 0 ? valorPecas : null,
          observacoesGerais: `Gerada do orçamento #${String(orc.numero).padStart(4, '0')} — ${orc.titulo}`,
          empresaId: orc.empresaId,
        },
      });

      if (ambiente.equipamentos.length > 0) {
        await tx.ordemServicoItem.createMany({
          data: ambiente.equipamentos.map((eq) => ({
            ordemServicoId: os.id,
            equipamentoId: eq.id,
            statusItem: 'pendente' as const,
            checklistSnapshot: checklist,
          })),
        });
      }

      // Vincula só se ainda não houver O.S. (protege contra duas gerações simultâneas)
      const { count } = await tx.orcamento.updateMany({
        where: { id: orc.id, ordemServicoId: null },
        data: { ordemServicoId: os.id, ambienteId: ambiente.id },
      });
      if (count === 0) throw new BadRequestException('Este orçamento já gerou uma O.S.');

      return os;
    });
    await this.agenda.sincronizarOs(osCriada.id);
    return osCriada;
  }

  /** A visita de origem precisa ser uma O.S. do mesmo cliente, de um tipo de serviço marcado como visita. */
  private async validarVisitaOrigem(visitaId: string | null | undefined, clienteId: string) {
    if (!visitaId) return;
    const os = await this.prisma.ordemServico.findFirst({
      where: { id: visitaId, ambiente: { clienteId }, tipoServico: { ehVisita: true } },
      select: { id: true },
    });
    if (!os) throw new BadRequestException('Visita de origem inválida: escolha uma visita deste cliente');
  }

  /** Visitas concluídas dos últimos 180 dias, para escolher a origem ao criar um orçamento. */
  async visitasRecentes() {
    const desde = new Date(Date.now() - 180 * 86400_000);
    const visitas = await this.prisma.ordemServico.findMany({
      where: { tipoServico: { ehVisita: true }, status: 'concluida', dataConclusao: { gte: desde } },
      orderBy: { dataConclusao: 'desc' },
      take: 500,
      select: { id: true, numero: true, dataConclusao: true, ambiente: { select: { clienteId: true } }, tipoServico: { select: { sigla: true } } },
    });
    return visitas.map((v) => ({
      id: v.id,
      clienteId: v.ambiente.clienteId,
      numero: v.numero,
      sigla: v.tipoServico?.sigla ?? 'OS',
      dataConclusao: v.dataConclusao,
    }));
  }

  /**
   * Funil de conversão: das visitas concluídas no período, quantas geraram orçamento e quantas viraram serviço fechado
   * (orçamento aprovado). Vale para qualquer empresa: "visita" é o tipo de serviço marcado como tal na configuração.
   */
  async funil(de?: string, ate?: string) {
    const fim = ate ? new Date(`${ate}T23:59:59.999-03:00`) : new Date();
    const ini = de ? new Date(`${de}T00:00:00-03:00`) : new Date(fim.getTime() - 90 * 86400_000);
    const visitas = await this.prisma.ordemServico.findMany({
      where: { tipoServico: { ehVisita: true }, status: 'concluida', dataConclusao: { gte: ini, lte: fim } },
      orderBy: { dataConclusao: 'desc' },
      take: 1000,
      select: {
        id: true, numero: true, dataConclusao: true,
        tipoServico: { select: { sigla: true } },
        ambiente: { select: { cliente: { select: { id: true, razaoSocial: true, nomeFantasia: true } } } },
        tecnico: { select: { nome: true, email: true } },
      },
    });
    const tiposVisita = await this.prisma.tipoServico.count({ where: { ehVisita: true, ativo: true } });
    const orcs = visitas.length
      ? await this.prisma.orcamento.findMany({
          where: { visitaOrigemId: { in: visitas.map((v) => v.id) } },
          select: {
            id: true, numero: true, status: true, titulo: true, visitaOrigemId: true,
            descontoTipo: true, desconto: true, frete: true,
            itens: { select: { quantidade: true, precoUnitario: true } },
            ordemServico: { select: { id: true, numero: true, tipoServico: { select: { sigla: true } } } },
          },
        })
      : [];
    const valorDe = (o: (typeof orcs)[number]) => calcularTotais(o.itens, o.descontoTipo, Number(o.desconto), Number(o.frete)).total;

    const linhas = visitas.map((v) => {
      const doVisita = orcs.filter((o) => o.visitaOrigemId === v.id);
      const aprovado = doVisita.find((o) => o.status === 'aprovado');
      const aberto = doVisita.filter((o) => o.status === 'enviado' || o.status === 'rascunho');
      const resultado = aprovado ? 'fechada' : aberto.length ? 'em_aberto' : doVisita.length ? 'perdida' : 'sem_orcamento';
      return {
        id: v.id,
        numero: v.numero,
        sigla: v.tipoServico?.sigla ?? 'OS',
        dataConclusao: v.dataConclusao,
        cliente: v.ambiente.cliente,
        tecnico: v.tecnico ? (v.tecnico.nome ?? v.tecnico.email) : null,
        resultado,
        valor: aprovado ? valorDe(aprovado) : aberto.length ? Math.max(...aberto.map(valorDe)) : 0,
        orcamentos: doVisita.map((o) => ({
          id: o.id, numero: o.numero, status: o.status, titulo: o.titulo, valor: valorDe(o),
          ordemServico: o.ordemServico
            ? { id: o.ordemServico.id, numero: o.ordemServico.numero, sigla: o.ordemServico.tipoServico?.sigla ?? 'OS' }
            : null,
        })),
      };
    });
    const conta = (r: string) => linhas.filter((l) => l.resultado === r).length;
    const total = linhas.length;
    return {
      periodo: { de: ini.toISOString(), ate: fim.toISOString() },
      // 0 = nenhum tipo de serviço marcado como "visita": o funil fica vazio até marcar (Serviços → editar tipo)
      tiposVisita,
      totais: {
        visitas: total,
        comOrcamento: total - conta('sem_orcamento'),
        fechadas: conta('fechada'),
        emAberto: conta('em_aberto'),
        perdidas: conta('perdida'),
        semOrcamento: conta('sem_orcamento'),
        taxaConversao: total ? Math.round((conta('fechada') / total) * 100) : null,
        valorFechado: linhas.filter((l) => l.resultado === 'fechada').reduce((t, l) => t + l.valor, 0),
        valorEmAberto: linhas.filter((l) => l.resultado === 'em_aberto').reduce((t, l) => t + l.valor, 0),
      },
      visitas: linhas,
    };
  }

  /**
   * Para cada orçamento sem visita de origem (último ano), sugere a visita concluída mais recente do mesmo cliente
   * que aconteceu até 1 dia depois da criação do orçamento e no máximo 120 dias antes.
   */
  async sugerirVinculos() {
    const desde = new Date(Date.now() - 365 * 86400_000);
    const [orcs, visitas] = await Promise.all([
      this.prisma.orcamento.findMany({
        where: { visitaOrigemId: null, criadoEm: { gte: desde } },
        orderBy: { criadoEm: 'desc' }, take: 1000,
        select: { id: true, numero: true, titulo: true, status: true, criadoEm: true, clienteId: true,
          cliente: { select: { razaoSocial: true, nomeFantasia: true } } },
      }),
      this.prisma.ordemServico.findMany({
        where: { tipoServico: { ehVisita: true }, status: 'concluida', dataConclusao: { gte: new Date(desde.getTime() - 120 * 86400_000) } },
        orderBy: { dataConclusao: 'desc' }, take: 2000,
        select: { id: true, numero: true, dataConclusao: true, tipoServico: { select: { sigla: true } }, ambiente: { select: { clienteId: true } } },
      }),
    ]);
    const porCliente = new Map<string, typeof visitas>();
    for (const v of visitas) porCliente.set(v.ambiente.clienteId, [...(porCliente.get(v.ambiente.clienteId) ?? []), v]);
    const sugestoes: Array<Record<string, unknown>> = [];
    for (const o of orcs) {
      const limite = o.criadoEm.getTime() + 86400_000;
      const v = (porCliente.get(o.clienteId) ?? []).find((x) => x.dataConclusao && x.dataConclusao.getTime() <= limite && limite - x.dataConclusao.getTime() <= 120 * 86400_000);
      if (!v) continue;
      sugestoes.push({
        orcamentoId: o.id, numero: o.numero, titulo: o.titulo, status: o.status, criadoEm: o.criadoEm,
        cliente: o.cliente.nomeFantasia || o.cliente.razaoSocial,
        visita: { id: v.id, numero: v.numero, sigla: v.tipoServico?.sigla ?? 'OS', dataConclusao: v.dataConclusao },
      });
    }
    return { total: sugestoes.length, sugestoes };
  }

  async vincularVisitas(itens: { orcamentoId: string; visitaId: string }[]) {
    let vinculados = 0;
    for (const it of itens) {
      const orc = await this.prisma.orcamento.findFirst({ where: { id: it.orcamentoId, visitaOrigemId: null }, select: { clienteId: true } });
      if (!orc) continue;
      await this.validarVisitaOrigem(it.visitaId, orc.clienteId);
      const { count } = await this.prisma.orcamento.updateMany({ where: { id: it.orcamentoId, visitaOrigemId: null }, data: { visitaOrigemId: it.visitaId } });
      vinculados += count;
    }
    return { vinculados };
  }

  private async validarAmbienteDoCliente(ambienteId: string | null | undefined, clienteId: string) {
    if (!ambienteId) return;
    const ambiente = await this.prisma.ambiente.findFirst({
      where: { id: ambienteId, clienteId, deletedAt: null },
      select: { id: true },
    });
    if (!ambiente) throw new BadRequestException('O ambiente escolhido não pertence a este cliente');
  }

  async rejeitar(token: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { tokenPublico: token } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.status !== 'enviado')
      throw new BadRequestException('Este orçamento não está disponível para resposta');

    const { count } = await this.prisma.orcamento.updateMany({
      where: { id: orc.id, status: 'enviado' },
      data: { status: OrcamentoStatus.rejeitado, rejeitadoEm: new Date() },
    });
    if (count === 0) throw new BadRequestException('Este orçamento não está disponível para resposta');
    return this.prisma.orcamento.findUniqueOrThrow({ where: { id: orc.id }, include: INCLUDE_PUBLICO }).then(paraPublico);
  }

  async listarDoCliente(usuarioId: string | undefined) {
    // Sem usuário o Prisma ignoraria o filtro e devolveria o primeiro cliente do banco
    if (!usuarioId) return [];
    const cliente = await this.prisma.cliente.findFirst({ where: { usuarioId, deletedAt: null } });
    if (!cliente) return [];
    return this.prisma.orcamento.findMany({
      // Cliente só vê orçamentos já enviados (rascunho é interno)
      where: { clienteId: cliente.id, status: { not: 'rascunho' } },
      include: {
        itens: { select: { id: true, descricao: true, quantidade: true, unidade: true, precoUnitario: true, categoria: true }, orderBy: ORDEM_ITENS },
        parcelas: { orderBy: { numero: 'asc' }, select: { id: true, numero: true, vencimento: true, valor: true } },
        criadoPor: { select: { nome: true } },
      },
      orderBy: { criadoEm: 'desc' },
    }).then((lista) => lista.map(({ observacoesInternas, ...o }) => { void observacoesInternas; return comTotais(o); }));
  }

  /** Exclui em qualquer status, exceto se já gerou O.S. Devolve ao estoque o que o orçamento tinha baixado. */
  async excluir(id: string, usuarioId: string | null = null) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, include: { ordemServico: { select: { numero: true } } } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (orc.ordemServicoId)
      throw new BadRequestException(`Este orçamento gerou a O.S. #${String(orc.ordemServico?.numero ?? '').padStart(4, '0')}. Exclua ou cancele a O.S. antes de excluir o orçamento.`);

    if ((await this.prisma.devolucaoVenda.count({ where: { venda: { orcamentoId: id } } })) > 0)
      throw new BadRequestException('Esta venda tem devolução registrada e não pode ser excluída.');

    // contas a receber já recebidas seguram o orçamento (o dinheiro entrou); as demais saem junto
    if ((await this.prisma.lancamento.count({ where: { orcamentoId: id, status: 'pago' } })) > 0)
      throw new BadRequestException('Este orçamento tem contas a receber já recebidas. Estorne os recebimentos no Financeiro antes de excluir.');

    const avisos = await this.reconciliarEstoque(id, usuarioId, true);
    if (avisos.length)
      throw new BadRequestException(`Não foi possível devolver o estoque: ${avisos.join('; ')}. Nada foi excluído.`);
    await this.prisma.lancamento.deleteMany({ where: { orcamentoId: id } });
    await this.prisma.venda.deleteMany({ where: { orcamentoId: id } });
    await this.prisma.orcamento.delete({ where: { id } });
    return { ok: true };
  }

  // ─── Anexos (no bucket de arquivos, ou no banco se o bucket não estiver configurado; até 3 MB cada) ───
  async anexar(id: string, dto: AnexoOrcamentoDto) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, select: { id: true } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    if (!TIPOS_ANEXO.includes(dto.tipo)) throw new BadRequestException('Tipo de arquivo não permitido (use PDF, imagem, Word ou Excel)');
    if (!/^[A-Za-z0-9+/=\s]+$/.test(dto.conteudoBase64)) throw new BadRequestException('Arquivo inválido');
    const conteudo = Buffer.from(dto.conteudoBase64, 'base64');
    if (conteudo.length === 0) throw new BadRequestException('Arquivo vazio');
    if (conteudo.length > MAX_ANEXO_BYTES) throw new BadRequestException('Arquivo maior que 3 MB');
    if ((await this.prisma.orcamentoAnexo.count({ where: { orcamentoId: id } })) >= MAX_ANEXOS)
      throw new BadRequestException(`Limite de ${MAX_ANEXOS} anexos por orçamento`);
    const nome = dto.nome.replace(/[\\/\r\n"]/g, '_').slice(0, 255);
    const anexoId = randomUUID();
    let chave: string | null = null;
    if (this.armazenamento?.ativo()) {
      const empresaId = getTenantId();
      if (!empresaId) throw new BadRequestException('Empresa não identificada');
      chave = chaveAnexo(empresaId, anexoId);
      await this.armazenamento.guardar(chave, conteudo, dto.tipo);
    }
    try {
      return await this.prisma.orcamentoAnexo.create({
        data: { id: anexoId, orcamentoId: id, nome, tipo: dto.tipo, tamanho: conteudo.length, conteudo: chave ? null : conteudo, storageKey: chave },
        select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true },
      });
    } catch (e) {
      if (chave) await this.armazenamento.apagarSilencioso(chave);
      throw e;
    }
  }

  async baixarAnexo(id: string, anexoId: string) {
    // o orçamento é lido pelo cliente com filtro de empresa: garante que o anexo é da empresa
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, select: { id: true } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    const anexo = await this.prisma.orcamentoAnexo.findFirst({ where: { id: anexoId, orcamentoId: id } });
    if (!anexo) throw new NotFoundException('Anexo não encontrado');
    const conteudo = anexo.storageKey ? await this.armazenamento.ler(anexo.storageKey) : Buffer.from(anexo.conteudo ?? []);
    return { ...anexo, conteudo };
  }

  async removerAnexo(id: string, anexoId: string) {
    const orc = await this.prisma.orcamento.findUnique({ where: { id }, select: { id: true } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    const anexo = await this.prisma.orcamentoAnexo.findFirst({ where: { id: anexoId, orcamentoId: id }, select: { id: true } });
    if (!anexo) throw new NotFoundException('Anexo não encontrado');
    // o objeto no bucket é apagado pela rotina de limpeza (gatilho do banco registra a chave)
    await this.prisma.orcamentoAnexo.delete({ where: { id: anexoId } });
    return { ok: true };
  }
}
