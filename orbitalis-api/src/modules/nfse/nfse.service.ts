import { baixarLogo } from './logo';
import { escolherIbsCbs, INICIO_IBS_CBS } from './ibscbs';
import { gerarDanfse } from './danfse';
import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getTenantId } from '../../common/tenant.context';
import { apenasDigitos, cnpjValido, cpfValido } from '../../common/documento';
import { PrismaService } from '../../prisma/prisma.service';
import { calcularTotais } from '../orcamentos/orcamento-totais';
import { calcularTributos, type Tributos } from './tributos';
import { cifrar, decifrar, usaChaveAntiga, lerPfx, type CertificadoLido } from './certificado';
import {
  dataBrasilia, desescapar, hosts, montarCancelamento, montarDps, usaIndDest, valorXml, type Ambiente, type Prestador,
} from './dps';
import { GovClient, type RespostaGov } from './gov-client';
import type { CancelarNotaDto, ConfiguracaoFiscalDto, CriarNotaDto, EnviarCertificadoDto } from './dto/nfse.dto';

const DPS_DUPLICADA = 'E0014';
const MAX_COLISOES = 5;
const JA_CANCELADA = /j[aá] (foi |est[aá] )?cancelad|cancelamento.*j[aá]/i;
/** dhEmi não pode ficar à frente do relógio do governo: ficamos um pouco atrás do nosso. */
const FOLGA_RELOGIO_MS = 60_000;

export interface ErroGov { codigo: string; mensagem: string; detalhe?: string }

const num = (v: unknown) => Number(v ?? 0);
const centavos = (v: number) => Math.round(v * 100);

function errosDoGov(status: number, json: Record<string, any>): ErroGov[] {
  const lista = (json.erros ?? json.Erros ?? json.erro ?? []) as Array<Record<string, any>> | Record<string, any>;
  const erros = (Array.isArray(lista) ? lista : [lista])
    .filter((e) => e && typeof e === 'object')
    .map((e) => ({
      codigo: String(e.Codigo ?? e.codigo ?? ''),
      mensagem: String(e.Descricao ?? e.descricao ?? e.Mensagem ?? ''),
      ...(e.Complemento ? { detalhe: String(e.Complemento) } : {}),
    }));
  if (erros.length) return erros;
  const { xmlAssinado: _x, ...resto } = json;
  return [{ codigo: `HTTP ${status}`, mensagem: (typeof resto.raw === 'string' ? resto.raw : JSON.stringify(resto)).slice(0, 500) }];
}

@Injectable()
export class NfseService {
  constructor(private readonly prisma: PrismaService, private readonly gov: GovClient) {}

  // ───────────── configuração fiscal ─────────────

  private async cfgBruta() {
    return this.prisma.configuracaoFiscal.findFirst();
  }

  /** Configuração para a tela (nunca devolve o certificado nem a senha). */
  async obterConfig() {
    const [cfg, emp] = await Promise.all([this.cfgBruta(), this.prisma.configuracaoEmpresa.findFirst({ select: { cnpj: true, codigoIbge: true, cidade: true, uf: true } })]);
    const { certificado, certificadoSenha, ...resto } = cfg ?? ({} as any);
    return {
      cnpj: resto.cnpj ?? (emp?.cnpj ? apenasDigitos(emp.cnpj) : null),
      inscricaoMunicipal: resto.inscricaoMunicipal ?? null,
      codigoIbge: resto.codigoIbge ?? emp?.codigoIbge ?? null,
      cidade: emp?.cidade ?? null,
      uf: emp?.uf ?? null,
      opcaoSimples: resto.opcaoSimples ?? '3',
      apuracaoSimples: resto.apuracaoSimples ?? '1',
      aliquotaSimples: num(resto.aliquotaSimples),
      serie: resto.serie ?? 1,
      ambiente: resto.ambiente ?? 'restrita',
      codTribNacPadrao: resto.codTribNacPadrao ?? null,
      nbsPadrao: resto.nbsPadrao ?? null,
      infoComplementar: resto.infoComplementar ?? null,
      ibsCbsAntecipar: resto.ibsCbsAntecipar ?? false,
      regimeEspecial: resto.regimeEspecial ?? '0',
      issAliquota: resto.issAliquota == null ? null : num(resto.issAliquota),
      pisAliquota: resto.pisAliquota == null ? 0.65 : num(resto.pisAliquota),
      cofinsAliquota: resto.cofinsAliquota == null ? 3 : num(resto.cofinsAliquota),
      irrfAliquota: resto.irrfAliquota == null ? 1.5 : num(resto.irrfAliquota),
      csllAliquota: resto.csllAliquota == null ? 1 : num(resto.csllAliquota),
      inssAliquota: resto.inssAliquota == null ? 11 : num(resto.inssAliquota),
      ultimoNumero: await this.ultimoNumero(resto.ambiente ?? 'restrita', resto.serie ?? 1),
      certificado: certificado
        ? { presente: true, validade: resto.certValidade, titular: resto.certTitular, vencido: resto.certValidade ? new Date(resto.certValidade) < new Date() : false }
        : { presente: false },
    };
  }

  /** Resumo para a tela de notas (quem só tem o módulo financeiro não lê a configuração completa). */
  async statusEmissao() {
    const cfg = await this.cfgBruta();
    const hoje = dataBrasilia(new Date());
    // O que falta para a NFS-e informar IBS/CBS (a partir de 01/01/2027, optantes do Simples)
    const servicos = await this.prisma.servico.findMany({ where: { ativo: true, deletedAt: null, codTribNac: { not: null } }, select: { nome: true, codTribNac: true, nbs: true } });
    const dia = hoje > INICIO_IBS_CBS ? hoje : INICIO_IBS_CBS;
    const semNbs: string[] = [];
    const semTabela: string[] = [];
    for (const sv of servicos) {
      const nbs = (sv.nbs ?? '').replace(/\D/g, '') || (cfg?.nbsPadrao ?? '');
      if (nbs.length !== 9) semNbs.push(sv.nome);
      else if (!escolherIbsCbs(nbs, sv.codTribNac!, dia)) semTabela.push(sv.nome);
    }
    return {
      configurada: !!cfg?.certificado, ambiente: (cfg?.ambiente ?? 'restrita') as Ambiente,
      // Para a tela de emissão calcular a prévia de ISS e retenções
      regime: {
        normal: cfg?.opcaoSimples === '1',
        issAliquota: cfg?.issAliquota == null ? null : num(cfg.issAliquota),
        pis: num(cfg?.pisAliquota ?? 0.65), cofins: num(cfg?.cofinsAliquota ?? 3), irrf: num(cfg?.irrfAliquota ?? 1.5),
        csll: num(cfg?.csllAliquota ?? 1), inss: num(cfg?.inssAliquota ?? 11),
      },
      ibsCbs: { inicio: INICIO_IBS_CBS, ativo: !!cfg?.ibsCbsAntecipar || hoje >= INICIO_IBS_CBS, antecipar: !!cfg?.ibsCbsAntecipar, semNbs: semNbs.slice(0, 20), semTabela: semTabela.slice(0, 20), nbsPadrao: !!cfg?.nbsPadrao },
    };
  }

  /** Último número de DPS usado na série/ambiente (0 se nenhum). */
  private async ultimoNumero(ambiente: string, serie: number): Promise<number> {
    const r = await this.prisma.$queryRaw<{ valor: number }[]>(Prisma.sql`SELECT valor FROM contadores_empresa WHERE empresa_id = ${getTenantId()}::uuid AND nome = ${`dps_${ambiente}_${serie}`}`);
    return r[0]?.valor ?? 0;
  }

  async salvarConfig(dto: ConfiguracaoFiscalDto) {
    const dados: Prisma.ConfiguracaoFiscalUncheckedUpdateInput = {};
    for (const k of ['cnpj', 'inscricaoMunicipal', 'codigoIbge', 'opcaoSimples', 'apuracaoSimples', 'serie', 'ambiente', 'codTribNacPadrao', 'nbsPadrao', 'infoComplementar', 'ibsCbsAntecipar', 'regimeEspecial'] as const) {
      if (dto[k] !== undefined) (dados as any)[k] = dto[k];
    }
    if (dto.aliquotaSimples !== undefined) dados.aliquotaSimples = dto.aliquotaSimples;
    for (const k of ['issAliquota', 'pisAliquota', 'cofinsAliquota', 'irrfAliquota', 'csllAliquota', 'inssAliquota'] as const) {
      if (dto[k] !== undefined) (dados as any)[k] = dto[k];
    }
    if (dto.cnpj && !cnpjValido(dto.cnpj)) throw new BadRequestException('CNPJ inválido');
    const atual = await this.cfgBruta();
    if (atual) await this.prisma.configuracaoFiscal.update({ where: { id: atual.id }, data: dados });
    else await this.prisma.configuracaoFiscal.create({ data: dados as Prisma.ConfiguracaoFiscalUncheckedCreateInput });
    if (dto.ultimoNumero !== undefined) {
      const cfg = (await this.cfgBruta())!;
      const atualUlt = await this.ultimoNumero(cfg.ambiente, cfg.serie);
      if (dto.ultimoNumero < atualUlt) throw new BadRequestException(`O último número só pode avançar (hoje está em ${atualUlt}), para não repetir notas já emitidas.`);
      await this.prisma.$executeRaw(Prisma.sql`
        INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${getTenantId()}::uuid, ${`dps_${cfg.ambiente}_${cfg.serie}`}, ${dto.ultimoNumero})
        ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = GREATEST(contadores_empresa.valor, EXCLUDED.valor)`);
    }
    return this.obterConfig();
  }

  async enviarCertificado(dto: EnviarCertificadoDto) {
    const pfx = Buffer.from(dto.arquivoBase64.replace(/^data:[^,]*,/, ''), 'base64');
    const cert = lerPfx(pfx, dto.senha);
    if (cert.validade < new Date()) throw new BadRequestException('O certificado está vencido.');
    const atual = await this.cfgBruta();
    const cnpjCfg = atual?.cnpj ?? null;
    if (cert.cnpj && cnpjCfg && cert.cnpj !== cnpjCfg) {
      throw new BadRequestException(`O certificado é do CNPJ ${cert.cnpj}, diferente do CNPJ configurado (${cnpjCfg}).`);
    }
    const dados = {
      certificado: new Uint8Array(cifrar(pfx)),
      certificadoSenha: cifrar(Buffer.from(dto.senha, 'utf8')).toString('base64'),
      certValidade: cert.validade,
      certTitular: cert.titular.slice(0, 255),
      ...(!cnpjCfg && cert.cnpj ? { cnpj: cert.cnpj } : {}),
    };
    if (atual) await this.prisma.configuracaoFiscal.update({ where: { id: atual.id }, data: dados });
    else await this.prisma.configuracaoFiscal.create({ data: dados });
    return this.obterConfig();
  }

  async removerCertificado() {
    const atual = await this.cfgBruta();
    if (atual) await this.prisma.configuracaoFiscal.update({ where: { id: atual.id }, data: { certificado: null, certificadoSenha: null, certValidade: null, certTitular: null } });
    return this.obterConfig();
  }

  private async carregarEmissor() {
    const cfg = await this.cfgBruta();
    const emp = await this.prisma.configuracaoEmpresa.findFirst({ select: { cnpj: true, codigoIbge: true } });
    const cnpj = cfg?.cnpj ?? (emp?.cnpj ? apenasDigitos(emp.cnpj) : null);
    const ibge = cfg?.codigoIbge ?? emp?.codigoIbge ?? null;
    if (!cnpj || !cnpjValido(cnpj)) throw new BadRequestException('Informe o CNPJ da empresa em Configurações → Fiscal.');
    if (!ibge) throw new BadRequestException('Informe o código IBGE do município em Configurações → Fiscal.');
    if (!cfg) throw new BadRequestException('Configure os dados fiscais da empresa antes de emitir.');
    const prestador: Prestador = {
      cnpj, codigoIbge: ibge, inscricaoMunicipal: cfg.inscricaoMunicipal,
      opcaoSimples: cfg.opcaoSimples as Prestador['opcaoSimples'], apuracaoSimples: cfg.apuracaoSimples as Prestador['apuracaoSimples'],
      aliquotaSimples: num(cfg.aliquotaSimples).toFixed(2), regimeEspecial: cfg.regimeEspecial,
    };
    return { cfg, prestador, ambiente: cfg.ambiente as Ambiente };
  }

  /** Certificado A1 aberto + dados do emissor, para outros módulos fiscais (ex.: notas de compra na SEFAZ). */
  async certificadoFiscal() {
    const { cfg, prestador, ambiente } = await this.carregarEmissor();
    return { cert: this.carregarCertificado(cfg), cnpj: prestador.cnpj, uf: prestador.codigoIbge.slice(0, 2), ambiente, cfgId: cfg.id };
  }

  private carregarCertificado(cfg: { id?: string; certificado: Uint8Array | null; certificadoSenha: string | null }): CertificadoLido {
    if (!cfg.certificado || !cfg.certificadoSenha) throw new BadRequestException('Envie o certificado digital A1 em Configurações → Fiscal.');
    const blobPfx = Buffer.from(cfg.certificado);
    const blobSenha = Buffer.from(cfg.certificadoSenha, 'base64');
    const pfx = decifrar(blobPfx);
    const senha = decifrar(blobSenha).toString('utf8');
    // Migração automática para a chave própria: nenhum cliente precisa reenviar o certificado.
    if (cfg.id && (usaChaveAntiga(blobPfx) || usaChaveAntiga(blobSenha))) {
      void this.prisma.configuracaoFiscal
        .update({ where: { id: cfg.id }, data: { certificado: new Uint8Array(cifrar(pfx)), certificadoSenha: cifrar(Buffer.from(senha, 'utf8')).toString('base64') } })
        .catch(() => undefined);
    }
    const cert = lerPfx(pfx, senha);
    if (cert.validade < new Date()) throw new BadRequestException('O certificado digital está vencido. Envie um novo em Configurações → Fiscal.');
    return cert;
  }

  // ───────────── notas ─────────────

  private fmt<T extends { valor: any; competencia: Date; xmlNfse?: string | null }>(n: T) {
    const { xmlNfse, ...resto } = n as any;
    const trib = ((n as any).tributos ?? null) as Tributos | null;
    return { ...resto, valor: num(n.valor), desconto: num((n as any).desconto ?? 0), tributos: trib, valorLiquido: trib ? trib.liquidoCentavos / 100 : num(n.valor) - num((n as any).desconto ?? 0), competencia: n.competencia.toISOString().slice(0, 10), temXml: !!xmlNfse };
  }

  async listar(f: { status?: string; q?: string; orcamentoId?: string; ordemServicoId?: string; pagina?: number; limite?: number }) {
    const limite = Math.min(Math.max(Math.floor(f.limite ?? 50) || 50, 10), 200);
    const pagina = Math.max(Math.floor(f.pagina ?? 1) || 1, 1);
    const q = f.q?.trim();
    const where: Prisma.NotaFiscalServicoWhereInput = {
      ...(f.status && f.status !== 'todas' ? { status: f.status } : {}),
      ...(f.orcamentoId ? { orcamentoId: f.orcamentoId } : {}),
      ...(f.ordemServicoId ? { ordemServicoId: f.ordemServicoId } : {}),
      ...(q ? { OR: [{ tomadorNome: { contains: q, mode: 'insensitive' } }, { descricao: { contains: q, mode: 'insensitive' } }, { numeroNfse: { contains: q } }, { tomadorDoc: { contains: apenasDigitos(q) || '§' } }] } : {}),
    };
    const [itens, total] = await Promise.all([
      this.prisma.notaFiscalServico.findMany({ where, orderBy: { criadoEm: 'desc' }, skip: (pagina - 1) * limite, take: limite }),
      this.prisma.notaFiscalServico.count({ where }),
    ]);
    return { itens: itens.map((n) => this.fmt(n)), total, pagina, limite };
  }

  private async obter(id: string) {
    const n = await this.prisma.notaFiscalServico.findFirst({ where: { id } });
    if (!n) throw new NotFoundException('Nota fiscal não encontrada');
    return n;
  }

  async buscar(id: string) { return this.fmt(await this.obter(id)); }

  /** Dados sugeridos para emitir a nota de um orçamento: tomador, serviços, valor líquido de desconto e código de serviço. */
  async sugestaoOrcamento(orcamentoId: string) {
    const orc = await this.prisma.orcamento.findFirst({ where: { id: orcamentoId }, include: { itens: { orderBy: { ordem: 'asc' } }, cliente: true } });
    if (!orc) throw new NotFoundException('Orçamento não encontrado');
    const servicos = orc.itens.filter((i) => i.categoria === 'servico');
    const t = calcularTotais(orc.itens, orc.descontoTipo, num(orc.desconto), num(orc.frete));
    const subServ = servicos.reduce((s, i) => s + num(i.quantidade) * num(i.precoUnitario), 0);
    const valor = t.subtotal > 0 ? Math.round((subServ - (t.descontoValor * subServ) / t.subtotal) * 100) / 100 : 0;
    const ids = servicos.map((i) => i.servicoId).filter((v): v is string => !!v);
    const catalogo = ids.length ? await this.prisma.servico.findMany({ where: { id: { in: ids } }, select: { id: true, codTribNac: true, nbs: true } }) : [];
    const comCodigo = servicos.map((i) => catalogo.find((c) => c.id === i.servicoId)).find((c) => c?.codTribNac);
    const cfg = await this.cfgBruta();
    const jaEmitidas = await this.prisma.notaFiscalServico.findMany({ where: { orcamentoId, status: { in: ['autorizada', 'pendente', 'desconhecido'] } }, select: { valor: true } });
    return {
      clienteId: orc.clienteId,
      tomador: { nome: orc.cliente.razaoSocial, documento: orc.cliente.documento },
      descricao: servicos.map((i) => `${i.descricao}${num(i.quantidade) !== 1 ? ` (${num(i.quantidade)} ${i.unidade})` : ''}`).join('; ').slice(0, 2000),
      valor,
      codTribNac: comCodigo?.codTribNac ?? cfg?.codTribNacPadrao ?? null,
      nbs: comCodigo?.nbs?.replace(/\D/g, '').slice(0, 9) || cfg?.nbsPadrao || null,
      jaEmitido: Math.round(jaEmitidas.reduce((s, n) => s + num(n.valor), 0) * 100) / 100,
      aviso: orc.itens.some((i) => i.categoria !== 'servico') ? 'Peças e materiais não entram na NFS-e (são mercadoria, vão em NF-e): o valor sugerido considera só os serviços.' : null,
    };
  }

  async criar(dto: CriarNotaDto, usuarioId: string | null) {
    const { cfg } = await this.carregarEmissor();
    const cliente = await this.prisma.cliente.findFirst({ where: { id: dto.clienteId, deletedAt: null } });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    const doc = apenasDigitos(dto.tomadorDocumento ?? cliente.documento);
    if (!(doc.length === 11 ? cpfValido(doc) : doc.length === 14 ? cnpjValido(doc) : false)) {
      throw new BadRequestException(doc ? 'CPF/CNPJ do tomador inválido.' : 'Informe o CPF ou CNPJ do tomador para emitir a NFS-e.');
    }
    // cliente sem documento: o que foi digitado aqui já vale no cadastro (se a pessoa quiser)
    if (dto.salvarDocumentoNoCliente && !apenasDigitos(cliente.documento)) {
      const dono = await this.prisma.cliente.findFirst({ where: { documento: doc, deletedAt: null, NOT: { id: cliente.id } }, select: { razaoSocial: true } });
      if (dono) throw new ConflictException(`Esse CPF/CNPJ já está no cadastro de outro cliente (${dono.razaoSocial}).`);
      await this.prisma.cliente.update({ where: { id: cliente.id }, data: { documento: doc } });
    }
    if (dto.orcamentoId) {
      const o = await this.prisma.orcamento.findFirst({ where: { id: dto.orcamentoId }, select: { clienteId: true } });
      if (!o) throw new NotFoundException('Orçamento não encontrado');
      if (o.clienteId !== dto.clienteId) throw new BadRequestException('O orçamento é de outro cliente');
    }
    const hoje = dataBrasilia(new Date());
    const competencia = dto.competencia?.slice(0, 10) ?? hoje;
    if (competencia > hoje) throw new BadRequestException('A data da prestação não pode ser futura.');
    const ambiente = cfg.ambiente;
    if (dto.desconto && dto.desconto >= dto.valor) throw new BadRequestException('O desconto precisa ser menor que o valor do serviço.');
    const campos = [dto.tomadorCep, dto.tomadorLogradouro, dto.tomadorNumero, dto.tomadorBairro, dto.tomadorCodMunicipio];
    if (campos.some(Boolean) && !campos.every(Boolean)) {
      throw new BadRequestException('Endereço do tomador incompleto: informe CEP, logradouro, número, bairro e município (ou deixe tudo em branco).');
    }
    const regimeNormal = cfg.opcaoSimples === '1';
    const issAliq = !regimeNormal ? null : dto.issAliquota !== undefined ? dto.issAliquota : cfg.issAliquota == null ? null : num(cfg.issAliquota);
    const tributos = calcularTributos({
      valorCentavos: centavos(dto.valor), descontoCentavos: centavos(dto.desconto ?? 0),
      issAliquota: issAliq, issRetido: !!dto.issRetido, regimeNormal,
      pisAliquota: num(cfg.pisAliquota), cofinsAliquota: num(cfg.cofinsAliquota), irrfAliquota: num(cfg.irrfAliquota),
      csllAliquota: num(cfg.csllAliquota), inssAliquota: num(cfg.inssAliquota),
      retPisCofins: !!dto.retPisCofins, retIrrf: !!dto.retIrrf, retCsll: !!dto.retCsll, retInss: !!dto.retInss,
    });
    if (!regimeNormal && (dto.retPisCofins || dto.retIrrf || dto.retCsll || dto.retInss)) {
      throw new BadRequestException('Retenções de PIS/COFINS, IRRF, CSLL e INSS valem para empresas fora do Simples Nacional. No Simples, só o ISS pode ser retido.');
    }
    const nDps = await this.proximoDps(ambiente, cfg.serie);
    const nota = await this.prisma.notaFiscalServico.create({
      data: {
        ambiente, serie: cfg.serie, nDps,
        clienteId: cliente.id, orcamentoId: dto.orcamentoId ?? null, ordemServicoId: dto.ordemServicoId ?? null,
        tomadorDoc: doc, tomadorNome: (dto.tomadorNome?.trim() || cliente.razaoSocial || '').slice(0, 300),
        tomadorEmail: (dto.tomadorEmail !== undefined ? dto.tomadorEmail : cliente.email)?.slice(0, 80) ?? null,
        tomadorTelefone: (dto.tomadorTelefone !== undefined ? dto.tomadorTelefone : apenasDigitos(cliente.celular || cliente.telefone).slice(0, 20)) || null,
        tomadorIm: dto.tomadorIm ?? null, tomadorCep: dto.tomadorCep ?? null, tomadorLogradouro: dto.tomadorLogradouro ?? null, tomadorNumero: dto.tomadorNumero ?? null,
        tomadorComplemento: dto.tomadorComplemento ?? null, tomadorBairro: dto.tomadorBairro ?? null, tomadorCidade: dto.tomadorCidade ?? null,
        tomadorUf: dto.tomadorUf?.toUpperCase() ?? null, tomadorCodMunicipio: dto.tomadorCodMunicipio ?? null,
        localPrestacaoIbge: dto.localPrestacaoIbge ?? null, desconto: dto.desconto ?? 0,
        tributos: tributos as unknown as Prisma.InputJsonValue,
        codTribNac: dto.codTribNac, nbs: dto.nbs ?? null, descricao: dto.descricao.trim(), valor: dto.valor,
        competencia: new Date(`${competencia}T00:00:00Z`), criadoPorId: usuarioId,
      },
    });
    return this.fmt(nota);
  }

  /** Próximo número de DPS da série (nunca repete). */
  private async proximoDps(ambiente: string, serie: number): Promise<number> {
    const empresaId = getTenantId();
    const rows = await this.prisma.$queryRaw<{ valor: number }[]>(Prisma.sql`
      INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${empresaId}::uuid, ${`dps_${ambiente}_${serie}`}, 1)
      ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = contadores_empresa.valor + 1 RETURNING valor`);
    return rows[0].valor;
  }

  private async salvar(id: string, data: Prisma.NotaFiscalServicoUncheckedUpdateInput) {
    return this.prisma.notaFiscalServico.update({ where: { id }, data });
  }

  private async marcarAutorizada(id: string, chave: string, xmlNfse: string | undefined) {
    return this.salvar(id, {
      status: 'autorizada', chaveAcesso: chave, xmlNfse: xmlNfse ?? null, erros: Prisma.JsonNull,
      numeroNfse: xmlNfse ? (valorXml(xmlNfse, 'nNFSe') ?? null) : null,
      emitidaEm: (xmlNfse && valorXml(xmlNfse, 'dhProc') ? new Date(valorXml(xmlNfse, 'dhProc')!) : new Date()),
    });
  }

  /** A NFS-e que o governo já gerou para esta DPS, se for desta nota (mesmo valor e tomador). */
  private async jaEmitida(nota: Awaited<ReturnType<NfseService['obter']>>, sefin: string, cert: CertificadoLido) {
    const busca = await this.gov.consultar(sefin, `/SefinNacional/dps/${nota.dpsId}`, cert);
    if (!busca.alcancou) return 'inacessivel' as const;
    if (busca.status === 404) return 'nao-achou' as const;
    const chave = String(busca.json.chaveAcesso ?? '');
    if (busca.status !== 200 || !chave) return 'inacessivel' as const;
    const nfse = await this.gov.consultar(sefin, `/SefinNacional/nfse/${chave}`, cert);
    const xml = nfse.alcancou ? (nfse.json.nfseXml as string | undefined) : undefined;
    if (!xml) return { chave };
    const mesmoValor = valorXml(xml, 'vServ') === num(nota.valor).toFixed(2);
    const mesmoTomador = xml.includes(`>${nota.tomadorDoc}<`);
    return mesmoValor && mesmoTomador ? { chave, xml } : ('nao-e-nossa' as const);
  }

  async emitir(id: string) {
    let nota = await this.obter(id);
    if (nota.status === 'autorizada' || nota.status === 'cancelada') return this.fmt(nota);
    const { cfg, prestador, ambiente } = await this.carregarEmissor();
    if (nota.ambiente !== ambiente) throw new ConflictException(`Esta nota foi criada no ambiente "${nota.ambiente}", mas o ambiente atual é "${ambiente}". Exclua-a e crie de novo.`);
    const cert = this.carregarCertificado(cfg);
    if (cert.cnpj && cert.cnpj !== apenasDigitos(prestador.cnpj)) throw new BadRequestException(`O certificado é do CNPJ ${cert.cnpj}, diferente do CNPJ da empresa.`);
    const { sefin } = hosts[ambiente];

    if (nota.status === 'desconhecido') {
      const achada = await this.jaEmitida(nota, sefin, cert);
      if (typeof achada === 'object') return this.fmt(await this.marcarAutorizada(nota.id, achada.chave, achada.xml));
      if (achada === 'inacessivel') throw new BadGatewayException('O governo não respondeu. Tente novamente em instantes.');
    }
    let indDest: boolean | undefined;
    let semIM = false;
    for (let colisoes = 0; ; colisoes++) {
      const emitidaEm = new Date(Date.now() - FOLGA_RELOGIO_MS);
      const hojeBr = dataBrasilia(emitidaEm);
      const competencia = nota.competencia.toISOString().slice(0, 10);
      let ibscbs: { cIndOp: string; cClassTrib: string } | null = null;
      if (cfg.ibsCbsAntecipar || hojeBr >= INICIO_IBS_CBS) {
        const nbsNota = (nota.nbs ?? '').replace(/\D/g, '');
        if (nbsNota.length !== 9) throw new BadRequestException('A partir de 01/01/2027 a NFS-e leva IBS/CBS e isso exige o NBS do serviço. Informe o NBS na nota (ou no serviço do catálogo).');
        ibscbs = escolherIbsCbs(nbsNota, nota.codTribNac, competencia > hojeBr ? hojeBr : competencia);
        if (!ibscbs) throw new BadRequestException(`O NBS ${nbsNota} não tem indicador de operação de IBS/CBS para o serviço ${nota.codTribNac}. Escolha outro NBS ou confirme com o contador.`);
      }
      const { id: dpsId, xml } = montarDps({
        ambiente, prestador: semIM ? { ...prestador, inscricaoMunicipal: null } : prestador, serie: nota.serie, numero: nota.nDps, emitidaEm, competencia: competencia > hojeBr ? hojeBr : competencia,
        tomador: {
          documento: nota.tomadorDoc, nome: nota.tomadorNome, email: nota.tomadorEmail, telefone: nota.tomadorTelefone, inscricaoMunicipal: nota.tomadorIm,
          endereco: nota.tomadorCep && nota.tomadorLogradouro && nota.tomadorNumero && nota.tomadorBairro && nota.tomadorCodMunicipio
            ? { codMunicipio: nota.tomadorCodMunicipio, cep: nota.tomadorCep, logradouro: nota.tomadorLogradouro, numero: nota.tomadorNumero, complemento: nota.tomadorComplemento, bairro: nota.tomadorBairro }
            : null,
        },
        tributos: (nota.tributos as unknown as Tributos | null) ?? null,
        descontoCentavos: centavos(num(nota.desconto)), localPrestacaoIbge: nota.localPrestacaoIbge,
        codTribNac: nota.codTribNac, nbs: nota.nbs, descricao: nota.descricao, valorCentavos: centavos(num(nota.valor)), infoComplementar: cfg.infoComplementar, indDest, ibscbs,
      });
      nota = await this.salvar(nota.id, { dpsId, status: 'desconhecido' });
      const r = await this.gov.enviarDps(sefin, xml, cert);
      if (!r.alcancou || r.status >= 500) throw new BadGatewayException('O governo não respondeu. A nota ficou em "Aguardando confirmação": use "Tentar de novo" para conferir sem duplicar.');
      const chave = String(r.json.chaveAcesso ?? '');
      if (r.status < 300 && chave) return this.fmt(await this.marcarAutorizada(nota.id, chave, r.json.nfseXml as string | undefined));

      const erros = errosDoGov(r.status, r.json);
      // O governo troca o pacote do leiaute (indDest) em datas diferentes por ambiente: se recusou por isso, reenvia uma vez no outro formato.
      if (indDest === undefined && erros.some((e) => /indDest/.test(`${e.mensagem} ${e.detalhe ?? ''}`))) {
        indDest = !usaIndDest(ambiente, emitidaEm);
        colisoes--;
        continue;
      }
      // E0120: o município não tem cadastro no CNC NFS-e, então a IM não deve ir na DPS. Reenvia uma vez sem ela.
      if (!semIM && prestador.inscricaoMunicipal && erros.some((e) => e.codigo === 'E0120')) {
        semIM = true;
        colisoes--;
        continue;
      }
      if (!erros.some((e) => e.codigo === DPS_DUPLICADA)) return this.fmt(await this.salvar(nota.id, { status: 'rejeitada', erros: erros as any }));

      // Esse número de DPS já tem NFS-e: nossa (resposta perdida) ou emitida em outro lugar (portal, outro sistema).
      const achada = await this.jaEmitida(nota, sefin, cert);
      if (achada === 'inacessivel') throw new BadGatewayException('O governo não respondeu. Tente novamente em instantes.');
      if (typeof achada === 'object') return this.fmt(await this.marcarAutorizada(nota.id, achada.chave, achada.xml));
      if (colisoes >= MAX_COLISOES) return this.fmt(await this.salvar(nota.id, { status: 'rejeitada', erros: erros as any }));
      nota = await this.salvar(nota.id, { nDps: await this.proximoDps(ambiente, nota.serie) });
    }
  }

  async cancelar(id: string, dto: CancelarNotaDto) {
    const nota = await this.obter(id);
    if (nota.status === 'cancelada') return this.fmt(nota);
    if (nota.status !== 'autorizada' || !nota.chaveAcesso) throw new ConflictException('Só é possível cancelar notas autorizadas.');
    const { cfg, prestador, ambiente } = await this.carregarEmissor();
    const cert = this.carregarCertificado(cfg);
    const xml = montarCancelamento({ ambiente: nota.ambiente as Ambiente, prestador, chaveAcesso: nota.chaveAcesso, em: new Date(Date.now() - FOLGA_RELOGIO_MS), codigoMotivo: dto.codigo ?? '2', motivo: dto.motivo });
    const r = await this.gov.enviarEvento(hosts[nota.ambiente as Ambiente].sefin, nota.chaveAcesso, xml, cert);
    void ambiente;
    if (!r.alcancou || r.status >= 500) throw new BadGatewayException('O governo não respondeu. Tente novamente.');
    const ok = () => this.salvar(nota.id, { status: 'cancelada', canceladaEm: new Date(), cancelamentoMotivo: dto.motivo.slice(0, 255), errosCancelamento: Prisma.JsonNull });
    if (r.status < 300) return this.fmt(await ok());
    const erros = errosDoGov(r.status, r.json);
    if (erros.some((e) => JA_CANCELADA.test(`${e.mensagem} ${e.detalhe ?? ''}`))) return this.fmt(await ok());
    return this.fmt(await this.salvar(nota.id, { errosCancelamento: erros as any }));
  }

  async excluir(id: string) {
    const nota = await this.obter(id);
    if (nota.status !== 'pendente' && nota.status !== 'rejeitada') throw new ConflictException('Só dá para excluir notas que não foram emitidas (pendentes ou rejeitadas).');
    await this.prisma.notaFiscalServico.delete({ where: { id } });
    return { ok: true };
  }

  async xml(id: string) {
    const nota = await this.obter(id);
    if (!nota.xmlNfse) throw new NotFoundException('XML indisponível para esta nota');
    return { nome: `nfse-${nota.numeroNfse ?? nota.nDps}.xml`, xml: nota.xmlNfse };
  }

  /** DANFSE: tenta o do governo (instável); se não vier, gera o PDF a partir do XML autorizado. */
  async pdf(id: string): Promise<{ nome: string; pdf: Buffer }> {
    const nota = await this.obter(id);
    if (!nota.chaveAcesso) throw new NotFoundException('A nota ainda não foi autorizada');
    const nome = `nfse-${nota.numeroNfse ?? nota.nDps}.pdf`;
    try {
      const { cfg } = await this.carregarEmissor();
      const cert = this.carregarCertificado(cfg);
      const r: RespostaGov = await this.gov.consultar(hosts[nota.ambiente as Ambiente].adn, `/danfse/${nota.chaveAcesso}`, cert);
      if (r.alcancou && r.status === 200 && r.pdf) return { nome, pdf: r.pdf };
    } catch { /* cai no PDF gerado aqui */ }
    if (!nota.xmlNfse) throw new BadGatewayException('O PDF do governo não está disponível agora e a nota não tem XML guardado.');
    const emp = await this.prisma.configuracaoEmpresa.findFirst({ select: { logoUrl: true, nomeEmpresa: true } });
    return { nome, pdf: await gerarDanfse(nota.xmlNfse, { chave: nota.chaveAcesso, cancelada: nota.status === 'cancelada', logo: await baixarLogo(emp?.logoUrl), nomeEmpresa: emp?.nomeEmpresa }) };
  }

  /** Útil nos testes e na tela: texto limpo de um campo da nota. */
  static campo(xml: string, tag: string) { return desescapar(valorXml(xml, tag) ?? ''); }
}
