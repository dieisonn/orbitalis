import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ProdutosService } from '../produtos/produtos.service';
import { diaUtc, dividirValor, hojeBR, r2 } from '../financeiro/datas';
import { normalizarCpfCnpj } from '../../common/documento';
import { custoTotalItem, ItemNfe, lerNfe, NfeLida, ratearDespesas } from './nfe-xml';
import { GerarCompraDto, ImportarXmlDto } from './dto/nota-compra.dto';

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (s: string) => new Set(semAcento(s).split(' ').filter((t) => t.length > 1));
const num = (v: unknown) => Number(v ?? 0);

const SEM_XML = { id: true, empresaId: true, chave: true, numero: true, serie: true, emitenteCnpj: true, emitenteNome: true, dataEmissao: true, valorTotal: true, origem: true, situacao: true, manifestacao: true, fornecedorId: true, compraGeradaEm: true, criadoEm: true } as const;

@Injectable()
export class NotasCompraService {
  constructor(private readonly prisma: PrismaService, private readonly produtos: ProdutosService) {}

  private fmt<T extends { valorTotal: unknown }>(n: T) { return { ...n, valorTotal: num(n.valorTotal) }; }

  private async fornecedorPorDocumento(doc: string | null | undefined) {
    if (!doc) return null;
    return this.prisma.fornecedor.findFirst({ where: { cpfCnpj: doc, deletedAt: null }, select: { id: true, razaoSocial: true, nomeFantasia: true, cpfCnpj: true } });
  }

  /** Grava (ou atualiza) a nota pela chave. Um resumo nunca rebaixa uma nota que já tem o XML completo, e compra gerada não muda. */
  async gravarNota(n: NfeLida, xml: string, origem: 'xml' | 'sefaz', nsu?: string): Promise<{ id: string; nova: boolean; jaCompra: boolean }> {
    const existente = await this.prisma.notaCompra.findFirst({ where: { chave: n.chave }, select: { id: true, situacao: true, xml: true } });
    if (existente?.situacao === 'compra_gerada') return { id: existente.id, nova: false, jaCompra: true };
    const forn = await this.fornecedorPorDocumento(n.emitente.cnpj ?? n.emitente.cpf);
    const data = {
      numero: n.numero, serie: n.serie, emitenteCnpj: n.emitente.cnpj ?? n.emitente.cpf, emitenteNome: n.emitente.nome.slice(0, 255),
      dataEmissao: n.dataEmissao, valorTotal: n.valorTotal, fornecedorId: forn?.id ?? null, ...(nsu ? { nsu } : {}),
    };
    if (existente) {
      const temXml = !!existente.xml || !n.resumo;
      const situacao = existente.situacao === 'ignorada' || existente.situacao === 'cancelada' ? existente.situacao : temXml ? 'pendente' : 'sem_xml';
      await this.prisma.notaCompra.update({ where: { id: existente.id }, data: { ...data, ...(n.resumo ? {} : { xml }), situacao } });
      return { id: existente.id, nova: false, jaCompra: false };
    }
    const criada = await this.prisma.notaCompra.create({ data: { chave: n.chave, ...data, origem, situacao: n.resumo ? 'sem_xml' : 'pendente', xml: n.resumo ? null : xml } });
    return { id: criada.id, nova: true, jaCompra: false };
  }

  /** Importa um ou mais XMLs (procNFe ou resumo). Cada arquivo é tratado à parte: um erro não derruba os outros. */
  async importar(dto: ImportarXmlDto) {
    const cnpjEmpresa = (await this.prisma.configuracaoFiscal.findFirst({ select: { cnpj: true } }))?.cnpj ?? null;
    const resultados: { nome: string; ok: boolean; id?: string; chave?: string; numero?: string | null; aviso?: string; erro?: string }[] = [];
    for (const [i, a] of dto.arquivos.entries()) {
      const nome = a.nome || `arquivo ${i + 1}`;
      try {
        const n = lerNfe(a.xml);
        const g = await this.gravarNota(n, a.xml, 'xml');
        if (g.jaCompra) throw new ConflictException(`A NF ${n.numero} já virou compra`);
        const id = g.id;
        const aviso = cnpjEmpresa && n.destinatarioDoc && n.destinatarioDoc !== cnpjEmpresa ? 'O destinatário desta nota não é o CNPJ da sua empresa.' : n.resumo ? 'Só o resumo foi importado: falta o XML completo para gerar a compra.' : undefined;
        resultados.push({ nome, ok: true, id, chave: n.chave, numero: n.numero, aviso });
      } catch (e: any) {
        resultados.push({ nome, ok: false, erro: e?.response?.message ?? e?.message ?? 'Falha ao importar' });
      }
    }
    return { resultados, importadas: resultados.filter((r) => r.ok).length, falhas: resultados.filter((r) => !r.ok).length };
  }

  async listar(q?: string, situacao?: string, de?: string, ate?: string, paginaP?: number, limiteP?: number) {
    const limite = [20, 50, 100].includes(Number(limiteP)) ? Number(limiteP) : 50;
    const pagina = Math.max(1, Math.floor(Number(paginaP)) || 1);
    const termo = q?.trim();
    const dig = termo?.replace(/\D/g, '');
    const where = {
        ...(situacao && ['sem_xml', 'pendente', 'compra_gerada', 'ignorada', 'cancelada'].includes(situacao) ? { situacao } : {}),
        ...(de || ate ? { dataEmissao: { ...(de ? { gte: new Date(`${de.slice(0, 10)}T00:00:00-03:00`) } : {}), ...(ate ? { lte: new Date(`${ate.slice(0, 10)}T23:59:59-03:00`) } : {}) } } : {}),
        ...(termo ? { OR: [
          { emitenteNome: { contains: termo, mode: 'insensitive' as const } },
          { numero: { contains: termo } },
          ...(dig && dig.length >= 3 ? [{ chave: { contains: dig } }, { emitenteCnpj: { contains: dig } }] : []),
        ] } : {}),
    };
    const [total, notas] = await Promise.all([this.prisma.notaCompra.count({ where }), this.prisma.notaCompra.findMany({
      where,
      orderBy: [{ dataEmissao: 'desc' }, { criadoEm: 'desc' }],
      skip: (pagina - 1) * limite,
      take: limite,
      select: SEM_XML,
    })]);
    const contagem = await this.prisma.notaCompra.groupBy({ by: ['situacao'], _count: { _all: true } });
    return { notas: notas.map((n) => this.fmt(n)), total, pagina, limite, contagem: Object.fromEntries(contagem.map((c) => [c.situacao, c._count._all])) };
  }

  private async achar(id: string) {
    const n = await this.prisma.notaCompra.findFirst({ where: { id } });
    if (!n) throw new NotFoundException('Nota não encontrada');
    return n;
  }

  async xml(id: string) {
    const n = await this.achar(id);
    if (!n.xml) throw new NotFoundException('Esta nota ainda não tem o XML completo');
    return { nome: `NFe-${n.chave}.xml`, xml: n.xml };
  }

  async ignorar(id: string, ignorar: boolean) {
    const n = await this.achar(id);
    if (n.situacao === 'compra_gerada') throw new BadRequestException('Esta nota já virou compra');
    if (n.situacao === 'cancelada') throw new BadRequestException('Esta nota foi cancelada pelo fornecedor');
    await this.prisma.notaCompra.update({ where: { id }, data: { situacao: ignorar ? 'ignorada' : n.xml ? 'pendente' : 'sem_xml' } });
    return { ok: true };
  }

  async excluir(id: string) {
    const n = await this.achar(id);
    if (n.situacao === 'compra_gerada') throw new BadRequestException('Nota já virou compra: não pode ser excluída');
    await this.prisma.notaCompra.delete({ where: { id } });
    return { ok: true };
  }

  /** Dados da nota + sugestões de vínculo para a tela "Gerar compra". */
  async detalhar(id: string) {
    const n = await this.achar(id);
    const { xml, ...base } = n;
    if (!xml) return { nota: this.fmt(base), itens: [], duplicatas: [], fornecedor: null, emitente: null, aviso: 'Falta o XML completo desta nota. Importe o arquivo XML para continuar.' };
    const lida = lerNfe(xml);
    const itens = ratearDespesas(lida);
    const cnpj = lida.emitente.cnpj ?? lida.emitente.cpf;
    const [forn, vinculos, produtos, cfg, mk] = await Promise.all([
      this.fornecedorPorDocumento(cnpj),
      this.prisma.vinculoProdutoFornecedor.findMany({ where: { cnpj: cnpj ?? '§' } }),
      this.prisma.produto.findMany({ where: { deletedAt: null }, select: { id: true, nome: true, codigoBarras: true, codigoInterno: true, unidade: true, precoCusto: true, precoVenda: true, controlaEstoque: true }, take: 30000 }),
      this.prisma.configuracaoFiscal.findFirst({ select: { cnpj: true } }),
      this.prisma.markupRegra.findFirst({ where: { categoria: '' }, select: { percentual: true } }),
    ]);
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const porEan = new Map(produtos.filter((p) => p.codigoBarras).map((p) => [p.codigoBarras!, p]));
    const porNome = new Map(produtos.map((p) => [semAcento(p.nome), p]));
    const tok = produtos.map((p) => ({ p, t: tokens(p.nome) }));
    const resumoProduto = (p: (typeof produtos)[number]) => ({ id: p.id, nome: p.nome, unidade: p.unidade, precoCusto: num(p.precoCusto), precoVenda: num(p.precoVenda), controlaEstoque: p.controlaEstoque });

    const itensOut = itens.map((it) => {
      let sugestao: { produto: ReturnType<typeof resumoProduto>; fator: number; origem: 'vinculo' | 'ean' | 'codigo' | 'nome' | 'parecido' } | null = null;
      const v = vinculos.find((x) => x.codigo === it.codigo);
      if (v && porId.get(v.produtoId)) sugestao = { produto: resumoProduto(porId.get(v.produtoId)!), fator: num(v.fator), origem: 'vinculo' };
      else if (it.ean && porEan.get(it.ean)) sugestao = { produto: resumoProduto(porEan.get(it.ean)!), fator: 1, origem: 'ean' };
      else {
        const igual = porNome.get(semAcento(it.nome));
        if (igual) sugestao = { produto: resumoProduto(igual), fator: 1, origem: 'nome' };
        else {
          const alvo = tokens(it.nome);
          let melhor: { p: (typeof produtos)[number]; s: number } | null = null;
          for (const { p, t } of tok) {
            if (!alvo.size || !t.size) continue;
            let comum = 0; for (const x of alvo) if (t.has(x)) comum++;
            const s = comum / Math.max(alvo.size, t.size);
            if (s >= 0.7 && (!melhor || s > melhor.s)) melhor = { p, s };
          }
          if (melhor) sugestao = { produto: resumoProduto(melhor.p), fator: 1, origem: 'parecido' };
        }
      }
      const custoTotal = custoTotalItem(it);
      return { ...it, custoTotal, custoUnitario: it.quantidade > 0 ? r2(custoTotal / it.quantidade) : 0, sugestao };
    });
    return {
      nota: this.fmt(base),
      emitente: lida.emitente,
      fornecedor: forn,
      itens: itensOut,
      duplicatas: lida.duplicatas,
      totais: lida.totais,
      infCpl: lida.infCpl,
      markupPadrao: num(mk?.percentual),
      aviso: cfg?.cnpj && lida.destinatarioDoc && lida.destinatarioDoc !== cfg.cnpj ? 'O destinatário desta nota não é o CNPJ da sua empresa.' : null,
    };
  }

  /** Gera a compra: fornecedor, produtos novos, entrada no estoque (custo atualizado) e contas a pagar — tudo ou nada. */
  async gerarCompra(id: string, dto: GerarCompraDto, usuarioId: string) {
    for (let tentativa = 1; ; tentativa++) {
      try { return await this.executarCompra(id, dto, usuarioId); }
      catch (e) { if (e instanceof ConflictException && /saldo mudou/i.test(String((e as any).message)) && tentativa < 3) continue; throw e; }
    }
  }

  private async executarCompra(id: string, dto: GerarCompraDto, usuarioId: string) {
    const nota = await this.achar(id);
    if (nota.situacao === 'compra_gerada') throw new ConflictException('Esta nota já virou compra');
    if (nota.situacao === 'cancelada') throw new BadRequestException('Esta nota foi cancelada pelo fornecedor');
    if (!nota.xml) throw new BadRequestException('Falta o XML completo desta nota');
    const lida: NfeLida = lerNfe(nota.xml);
    const itens = ratearDespesas(lida);
    const cnpj = lida.emitente.cnpj ?? lida.emitente.cpf;
    const porIndice = new Map(dto.itens.map((i) => [i.indice, i]));
    const vistos = new Set<number>();
    for (const i of dto.itens) { if (vistos.has(i.indice)) throw new BadRequestException(`Item ${i.indice} repetido`); vistos.add(i.indice); if (!itens.some((x) => x.indice === i.indice)) throw new BadRequestException(`Item ${i.indice} não existe na nota`); }
    const escolhidos = dto.itens.filter((i) => i.acao !== 'ignorar');
    if (!escolhidos.length && dto.pagamento.forma === 'nenhum') throw new BadRequestException('Escolha ao menos um item para dar entrada ou gere o pagamento');

    const total = nota.valorTotal ? num(nota.valorTotal) : lida.valorTotal;
    const pag = dto.pagamento;
    if (pag.forma === 'prazo' && !pag.parcelas?.length) throw new BadRequestException('Informe as parcelas do pagamento a prazo');
    if (pag.forma === 'avista' && !(total > 0 || pag.valorAvista)) throw new BadRequestException('Valor da nota inválido para pagamento à vista');

    return this.prisma.$transaction(async (tx) => {
      // trava a nota: só um pedido consegue transformá-la em compra
      const travou = await tx.notaCompra.updateMany({ where: { id, situacao: { not: 'compra_gerada' } }, data: { situacao: 'compra_gerada', compraGeradaEm: new Date() } });
      if (travou.count !== 1) throw new ConflictException('Esta nota já virou compra');

      // fornecedor: o escolhido, o do mesmo CNPJ ou um novo com os dados da nota
      let fornecedorId = dto.fornecedorId ?? null;
      if (fornecedorId) { const f = await tx.fornecedor.findFirst({ where: { id: fornecedorId, deletedAt: null }, select: { id: true } }); if (!f) throw new BadRequestException('Fornecedor não encontrado'); }
      else {
        const f = cnpj ? await tx.fornecedor.findFirst({ where: { cpfCnpj: cnpj, deletedAt: null }, select: { id: true } }) : null;
        if (f) fornecedorId = f.id;
        else {
          const e = lida.emitente;
          const tipoPessoa = e.cnpj ? 'J' : 'F';
          let doc: string | null = null;
          try { doc = normalizarCpfCnpj(cnpj, tipoPessoa); } catch { doc = null; }
          fornecedorId = (await tx.fornecedor.create({ data: {
            tipoPessoa: doc ? tipoPessoa : 'J', razaoSocial: (e.nome || 'Fornecedor sem nome').slice(0, 255), nomeFantasia: e.fantasia?.slice(0, 255) ?? null, cpfCnpj: doc,
            inscricaoEstadual: e.ie?.slice(0, 30) ?? null, telefone: e.fone?.slice(0, 30) ?? null, cep: e.cep && e.cep.length === 8 ? `${e.cep.slice(0, 5)}-${e.cep.slice(5)}` : null,
            logradouro: e.logradouro?.slice(0, 255) ?? null, numeroEndereco: e.numero?.slice(0, 20) ?? null, bairro: e.bairro?.slice(0, 120) ?? null, cidade: e.cidade?.slice(0, 120) ?? null, uf: e.uf?.slice(0, 2).toUpperCase() ?? null,
          } })).id;
        }
      }

      const documento = `NF ${nota.numero ?? ''}`.trim().slice(0, 60);
      let entradas = 0, criados = 0;
      for (const escolha of escolhidos) {
        const it: ItemNfe = itens.find((x) => x.indice === escolha.indice)!;
        const fator = escolha.fator ?? 1;
        const qtd = Math.round(it.quantidade * fator * 1000) / 1000;
        if (!(qtd > 0)) throw new BadRequestException(`Item ${it.indice}: quantidade inválida`);
        const custoUnit = escolha.custoUnitario ?? r2(custoTotalItem(it) / qtd);
        let produtoId = escolha.produtoId;
        let controla = true;
        if (escolha.acao === 'vincular') {
          if (!produtoId) throw new BadRequestException(`Item ${it.indice}: escolha o produto do estoque`);
          const p = await tx.produto.findFirst({ where: { id: produtoId, deletedAt: null }, select: { id: true, controlaEstoque: true } });
          if (!p) throw new BadRequestException(`Item ${it.indice}: produto não encontrado`);
          controla = p.controlaEstoque;
        } else {
          const nv = escolha.novo;
          const nome = (nv?.nome ?? it.nome).trim();
          if (!nome) throw new BadRequestException(`Item ${it.indice}: informe o nome do produto novo`);
          const cod = nv?.codigoInterno?.trim() || null;
          if (cod) { const dup = await tx.produto.findFirst({ where: { codigoInterno: cod, deletedAt: null }, select: { nome: true } }); if (dup) throw new ConflictException(`O código "${cod}" já está no produto "${dup.nome}"`); }
          const p = await tx.produto.create({ data: {
            nome: nome.slice(0, 255), codigoInterno: cod, codigoBarras: it.ean, categoria: nv?.categoria?.trim() || null, unidade: (nv?.unidade?.trim() || it.unidade || 'un').slice(0, 20),
            ncm: it.ncm?.slice(0, 10) ?? null, precoCusto: custoUnit, precoVenda: escolha.precoVenda ?? 0, controlaEstoque: true, fornecedorPadraoId: fornecedorId,
          } });
          produtoId = p.id; criados++;
        }
        if (controla) {
          await this.produtos.aplicarMovimentoTx(tx, produtoId!, { tipo: 'entrada', quantidade: qtd, custoUnitario: custoUnit, fornecedorId: fornecedorId ?? undefined, documento } as any, 'compra', usuarioId, { notaCompraId: id });
          entradas++;
        } else {
          await tx.produto.update({ where: { id: produtoId! }, data: { precoCusto: custoUnit } });
        }
        if (escolha.acao === 'vincular' && escolha.precoVenda !== undefined) await tx.produto.update({ where: { id: produtoId! }, data: { precoVenda: escolha.precoVenda } });
        if (escolha.lembrarVinculo !== false && cnpj && it.codigo) {
          const v = await tx.vinculoProdutoFornecedor.findFirst({ where: { cnpj, codigo: it.codigo.slice(0, 60) }, select: { id: true } });
          if (v) await tx.vinculoProdutoFornecedor.update({ where: { id: v.id }, data: { produtoId: produtoId!, fator } });
          else await tx.vinculoProdutoFornecedor.create({ data: { cnpj, codigo: it.codigo.slice(0, 60), produtoId: produtoId!, fator } });
        }
      }

      // contas a pagar
      let lancamentos = 0;
      if (pag.forma !== 'nenhum') {
        const categoria = await tx.categoriaFinanceira.findFirst({ where: { tipo: 'despesa', nome: 'Compra de materiais' }, select: { id: true } });
        const fornNome = (lida.emitente.fantasia || lida.emitente.nome || '').slice(0, 80);
        const base = `Compra NF ${nota.numero ?? ''}${fornNome ? ` — ${fornNome}` : ''}`.slice(0, 230);
        const parcelas = pag.forma === 'avista'
          ? [{ vencimento: hojeBR(), valor: pag.valorAvista ?? total }]
          : pag.parcelas!.map((p) => ({ vencimento: p.vencimento.slice(0, 10), valor: p.valor }));
        const grupoId = parcelas.length > 1 ? (await import('crypto')).randomUUID() : null;
        let contaId: string | null = null;
        if (pag.forma === 'avista') {
          contaId = pag.contaId ?? (await tx.contaFinanceira.findFirst({ where: { ativa: true }, orderBy: { criadoEm: 'asc' }, select: { id: true } }))?.id ?? (await tx.contaFinanceira.create({ data: { nome: 'Caixa', tipo: 'caixa' } })).id;
        }
        for (const [i, p] of parcelas.entries()) {
          await tx.lancamento.create({ data: {
            tipo: 'pagar', descricao: parcelas.length > 1 ? `${base} (${i + 1}/${parcelas.length})` : base, valor: p.valor, vencimento: diaUtc(p.vencimento),
            fornecedorId, documento, categoriaId: categoria?.id ?? null, notaCompraId: id, grupoId, parcela: parcelas.length > 1 ? i + 1 : null, totalParcelas: parcelas.length > 1 ? parcelas.length : null,
            criadoPorId: usuarioId, ...(pag.forma === 'avista' ? { status: 'pago', pagoEm: diaUtc(hojeBR()), valorPago: p.valor, contaId } : {}),
          } });
          lancamentos++;
        }
      }

      await tx.notaCompra.update({ where: { id }, data: { fornecedorId } });
      return { ok: true, entradas, produtosCriados: criados, lancamentos, fornecedorId };
    }, { timeout: 60_000, maxWait: 10_000 });
  }
}
