import { normalizarImpressao } from '../orcamentos/orcamento-impressao';
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { getTenantId } from '../../common/tenant.context';

/** Documentos com numeração sequencial por empresa (nome = chave em contadores_empresa). */
export const NUMERACOES = [
  { nome: 'ordem_servico', rotulo: 'Ordens de serviço' },
  { nome: 'orcamento', rotulo: 'Orçamentos' },
  { nome: 'venda', rotulo: 'Vendas' },
  { nome: 'produto', rotulo: 'Produtos' },
  { nome: 'servico', rotulo: 'Serviços' },
  { nome: 'fornecedor', rotulo: 'Fornecedores' },
  { nome: 'inventario', rotulo: 'Inventários' },
  { nome: 'lancamento', rotulo: 'Lançamentos financeiros' },
  { nome: 'devolucao', rotulo: 'Devoluções de venda' },
  { nome: 'pedido_compra', rotulo: 'Pedidos de compra' },
  { nome: 'locacao', rotulo: 'Locações' },
];

const DEFAULT_ID = '00000000-0000-0000-0000-000000000001';

type UpsertDto = {
  nomeEmpresa?: string;
  nomeFantasia?: string;
  logoUrl?: string;
  corPrimaria?: string;
  cnpj?: string;
  telefone?: string;
  endereco?: string;
  email?: string | null;
  site?: string | null;
  instrucoesOs?: string | null;
  observacoesOrcamento?: string | null;
  orcamentoIntroducao?: string | null;
  orcamentoImpressao?: unknown;
  agrupamentoOsPadrao?: string;
  cidade?: string | null;
  uf?: string | null;
  codigoIbge?: string | null;
  responsavelTecnicoId?: string | null;
  mttrLimiteHoras?: number | null;
  mtbfLimiteDias?: number | null;
  custoHoraParada?: number | null;
};

const INCLUDE_RESPONSAVEL = {
  responsavelTecnico: { select: { id: true, nome: true, email: true, crea: true } },
} as const;

const UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

/** Valida e normaliza cidade/UF/IBGE (vazio limpa o campo). */
function normalizarLocalizacao(d: { cidade?: string | null; uf?: string | null; codigoIbge?: string | null }) {
  const out: { cidade?: string | null; uf?: string | null; codigoIbge?: string | null } = {};
  if (d.cidade !== undefined) {
    const v = (d.cidade ?? '').trim();
    if (v.length > 120) throw new BadRequestException('Cidade: no máximo 120 caracteres');
    out.cidade = v || null;
  }
  if (d.uf !== undefined) {
    const v = (d.uf ?? '').trim().toUpperCase();
    if (v && !UFS.has(v)) throw new BadRequestException('UF inválida');
    out.uf = v || null;
  }
  if (d.codigoIbge !== undefined) {
    const v = (d.codigoIbge ?? '').trim();
    if (v && !/^\d{7}$/.test(v)) throw new BadRequestException('O código IBGE do município tem 7 dígitos');
    out.codigoIbge = v || null;
  }
  return out;
}

@Injectable()
export class ConfiguracaoEmpresaService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const config = await this.prisma.configuracaoEmpresa.findFirst({ include: INCLUDE_RESPONSAVEL });
    return config ? { ...config, orcamentoImpressao: normalizarImpressao(config.orcamentoImpressao) } : {
      id: null,
      nomeEmpresa: 'Orbitalis',
      nomeFantasia: null,
      logoUrl: null,
      corPrimaria: '#0505ad',
      cnpj: null,
      telefone: null,
      endereco: null,
      email: null,
      site: null,
      instrucoesOs: null,
      observacoesOrcamento: null,
      orcamentoIntroducao: null,
      orcamentoImpressao: normalizarImpressao(null),
      agrupamentoOsPadrao: 'cliente',
      cidade: null,
      uf: null,
      codigoIbge: null,
      updatedAt: new Date(),
      responsavelTecnicoId: null,
      responsavelTecnico: null,
      mttrLimiteHoras: null,
      mtbfLimiteDias: null,
      custoHoraParada: null,
    };
  }

  async upsert(data: UpsertDto) {
    const { responsavelTecnicoId, cidade, uf, codigoIbge, email, site, instrucoesOs, observacoesOrcamento, orcamentoIntroducao, orcamentoImpressao, agrupamentoOsPadrao, ...rest } = data;
    // campos de texto opcionais: vazio limpa
    const textos: { email?: string | null; site?: string | null; instrucoesOs?: string | null; observacoesOrcamento?: string | null; orcamentoIntroducao?: string | null } = {};
    if (email !== undefined) textos.email = (email ?? '').trim().slice(0, 255) || null;
    if (site !== undefined) textos.site = (site ?? '').trim().slice(0, 255) || null;
    if (instrucoesOs !== undefined) textos.instrucoesOs = (instrucoesOs ?? '').trim().slice(0, 2000) || null;
    if (observacoesOrcamento !== undefined) textos.observacoesOrcamento = (observacoesOrcamento ?? '').trim().slice(0, 4000) || null;
    if (orcamentoIntroducao !== undefined) textos.orcamentoIntroducao = (orcamentoIntroducao ?? '').trim().slice(0, 4000) || null;
    if (agrupamentoOsPadrao !== undefined && !['cliente', 'ambiente'].includes(agrupamentoOsPadrao)) {
      throw new BadRequestException("Agrupamento deve ser 'cliente' ou 'ambiente'");
    }
    const local = normalizarLocalizacao({ cidade, uf, codigoIbge });
    const existing = await this.prisma.configuracaoEmpresa.findFirst();

    const updateData: any = { ...rest, ...local, ...textos };
    // O logo só entra por arquivo (data URL). Um link antigo já gravado continua valendo até ser trocado ou removido.
    if (rest.logoUrl !== undefined) {
      const logo = (rest.logoUrl ?? '').trim();
      if (logo && !/^data:image\/(png|jpe?g|webp|svg\+xml|gif);base64,/i.test(logo) && logo !== existing?.logoUrl) {
        throw new BadRequestException('Envie o logo como arquivo (PNG, JPG, WebP ou SVG).');
      }
      if (logo.length > 1_500_000) throw new BadRequestException('O arquivo do logo ficou grande demais. Use uma imagem menor.');
      updateData.logoUrl = logo || null;
    }
    if (orcamentoImpressao !== undefined) updateData.orcamentoImpressao = normalizarImpressao(orcamentoImpressao) as any;
    if (agrupamentoOsPadrao !== undefined) updateData.agrupamentoOsPadrao = agrupamentoOsPadrao;
    if (responsavelTecnicoId !== undefined) {
      updateData.responsavelTecnicoId = responsavelTecnicoId || null;
    }

    if (existing) {
      return this.prisma.configuracaoEmpresa.update({
        where: { id: existing.id },
        data: updateData,
        include: INCLUDE_RESPONSAVEL,
      });
    }
    return this.prisma.configuracaoEmpresa.create({
      data: {
        id: DEFAULT_ID,
        nomeEmpresa: data.nomeEmpresa ?? 'Orbitalis',
        nomeFantasia: data.nomeFantasia ?? null,
        logoUrl: data.logoUrl ?? null,
        corPrimaria: data.corPrimaria ?? '#0505ad',
        cnpj: data.cnpj ?? null,
        telefone: data.telefone ?? null,
        endereco: data.endereco ?? null,
        email: textos.email ?? null,
        site: textos.site ?? null,
        instrucoesOs: textos.instrucoesOs ?? null,
        observacoesOrcamento: textos.observacoesOrcamento ?? null,
        orcamentoIntroducao: textos.orcamentoIntroducao ?? null,
        orcamentoImpressao: orcamentoImpressao !== undefined ? (normalizarImpressao(orcamentoImpressao) as any) : undefined,
        agrupamentoOsPadrao: agrupamentoOsPadrao ?? 'cliente',
        cidade: local.cidade ?? null,
        uf: local.uf ?? null,
        codigoIbge: local.codigoIbge ?? null,
        responsavelTecnicoId: responsavelTecnicoId || null,
      },
      include: INCLUDE_RESPONSAVEL,
    });
  }

  private empresaAtual() {
    const id = getTenantId();
    if (!id) throw new BadRequestException('Empresa não identificada');
    return id;
  }

  /** Último número usado e próximo de cada documento. */
  async numeracao() {
    const empresaId = this.empresaAtual();
    const rows = await this.prisma.$queryRaw<{ nome: string; valor: number }[]>(
      Prisma.sql`SELECT nome, valor FROM contadores_empresa WHERE empresa_id = ${empresaId}::uuid`,
    );
    const mapa = new Map(rows.map((r) => [r.nome, r.valor]));
    return NUMERACOES.map((n) => ({ nome: n.nome, rotulo: n.rotulo, ultimo: mapa.get(n.nome) ?? 0, proximo: (mapa.get(n.nome) ?? 0) + 1 }));
  }

  /** Define o próximo número. Só para frente: voltar poderia repetir números já usados. */
  async definirNumeracao(nome: string, proximo: number) {
    const empresaId = this.empresaAtual();
    if (!NUMERACOES.some((n) => n.nome === nome)) throw new BadRequestException('Documento inválido');
    const alvo = proximo - 1;
    const rows = await this.prisma.$queryRaw<{ valor: number }[]>(Prisma.sql`
      INSERT INTO contadores_empresa (empresa_id, nome, valor) VALUES (${empresaId}::uuid, ${nome}, ${alvo})
      ON CONFLICT (empresa_id, nome) DO UPDATE SET valor = GREATEST(contadores_empresa.valor, ${alvo})
      RETURNING valor`);
    if (rows[0].valor !== alvo) {
      throw new BadRequestException(`O próximo número precisa ser maior que ${rows[0].valor}, o último já usado`);
    }
    return this.numeracao();
  }
}
