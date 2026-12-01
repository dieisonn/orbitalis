import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { getTenantId } from '../../common/tenant.context';
import { NfseService } from '../nfse/nfse.service';
import { lerNfe } from './nfe-xml';
import { NotasCompraService } from './notas-compra.service';
import { SefazClient } from './sefaz-client';
import { lerEventoCancelamento, lerRetornoDistribuicao, lerRetornoEvento, montarDistribuicao, montarEventoManifestacao, TipoManifestacao } from './sefaz-xml';

const ESPERA_MS = 60 * 60 * 1000; // a SEFAZ pede 1 hora entre consultas quando não há nada novo (e bloqueia quem insiste)
const MAX_LOTES = 20; // 20 × 50 documentos por clique; o que sobrar vem no clique seguinte
const MANIFESTACOES: TipoManifestacao[] = ['ciencia', 'confirmada', 'desconhecida', 'nao_realizada'];

@Injectable()
export class SefazComprasService {
  private readonly log = new Logger(SefazComprasService.name);
  private readonly emAndamento = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly nfse: NfseService,
    private readonly notas: NotasCompraService,
    private readonly sefaz: SefazClient,
  ) {}

  /** Situação da busca automática para a tela. */
  async estado() {
    const cfg = await this.prisma.configuracaoFiscal.findFirst({ select: { nfeUltNsu: true, nfeBloqueadoAte: true, nfeSincronizadoEm: true, certificado: true, cnpj: true, ambiente: true } });
    const agora = new Date();
    return {
      certificado: !!cfg?.certificado, cnpj: cfg?.cnpj ?? null, ambiente: cfg?.ambiente ?? 'restrita',
      sincronizadoEm: cfg?.nfeSincronizadoEm ?? null,
      bloqueadoAte: cfg?.nfeBloqueadoAte && cfg.nfeBloqueadoAte > agora ? cfg.nfeBloqueadoAte : null,
    };
  }

  /** "Importar da SEFAZ": lê o que a SEFAZ guarda para o CNPJ (últimos ~90 dias na primeira vez) e grava as notas. */
  async sincronizar() {
    const empresaId = getTenantId() ?? '';
    if (this.emAndamento.has(empresaId)) throw new BadRequestException('Já existe uma busca em andamento. Aguarde terminar.');
    this.emAndamento.add(empresaId);
    try { return await this.executarSincronizacao(); } finally { this.emAndamento.delete(empresaId); }
  }

  private async executarSincronizacao() {
    const { cert, cnpj, uf, ambiente, cfgId } = await this.nfse.certificadoFiscal();
    const cfg = await this.prisma.configuracaoFiscal.findFirstOrThrow({ where: { id: cfgId } });
    const agora = new Date();
    if (cfg.nfeBloqueadoAte && cfg.nfeBloqueadoAte > agora) {
      const hh = new Date(cfg.nfeBloqueadoAte.getTime() - 3 * 3600_000).toISOString().slice(11, 16);
      throw new BadRequestException(`A SEFAZ só aceita nova consulta depois das ${hh} (horário de Brasília). Isso evita bloqueio do seu CNPJ.`);
    }

    let ultNsu = cfg.nfeUltNsu;
    let novas = 0, atualizadas = 0, canceladas = 0, ignoradas = 0, lotes = 0;
    let mensagem = '';
    let bloqueadoAte: Date | null = null;
    let restante = false;

    for (; lotes < MAX_LOTES; ) {
      const r = await this.sefaz.distribuir(ambiente, cert, montarDistribuicao({ ambiente, cnpj, uf, ultNsu }));
      if (!r.alcancou) { mensagem = `Não foi possível falar com a SEFAZ agora (${r.erro}). Tente de novo em alguns minutos.`; break; }
      let ret;
      try { ret = lerRetornoDistribuicao(r.corpo); }
      catch { throw new BadRequestException(`A SEFAZ respondeu algo inesperado (HTTP ${r.status}). Tente novamente mais tarde.`); }
      lotes++;

      if (ret.cStat === '137') { // nenhum documento novo
        ultNsu = ret.ultNsu || ultNsu; bloqueadoAte = new Date(Date.now() + ESPERA_MS);
        mensagem = 'Nenhuma nota nova na SEFAZ.'; break;
      }
      if (ret.cStat === '656') { // consumo indevido
        bloqueadoAte = new Date(Date.now() + ESPERA_MS);
        mensagem = 'A SEFAZ pediu para aguardar antes de consultar de novo. Tentaremos depois de 1 hora.'; break;
      }
      if (ret.cStat !== '138') throw new BadRequestException(`SEFAZ: ${ret.motivo || 'erro'} (código ${ret.cStat})`);

      for (const doc of ret.docs) {
        try {
          if (doc.schema.startsWith('resNFe') || doc.schema.startsWith('procNFe')) {
            const n = lerNfe(doc.xml);
            if (n.emitente.cnpj === cnpj) { ignoradas++; continue; } // nota que a própria empresa emitiu
            const g = await this.notas.gravarNota(n, doc.xml, 'sefaz', doc.nsu);
            if (g.jaCompra) continue;
            if (g.nova) novas++; else atualizadas++;
          } else if (doc.schema.startsWith('resEvento') || doc.schema.startsWith('procEventoNFe')) {
            const chave = lerEventoCancelamento(doc.xml);
            if (chave) {
              const c = await this.prisma.notaCompra.updateMany({ where: { chave, situacao: { in: ['sem_xml', 'pendente', 'ignorada'] } }, data: { situacao: 'cancelada' } });
              canceladas += c.count;
            }
          }
        } catch (e: any) { this.log.warn(`NSU ${doc.nsu}: ${e?.message ?? e}`); }
      }
      ultNsu = ret.ultNsu || ultNsu;
      await this.prisma.configuracaoFiscal.update({ where: { id: cfgId }, data: { nfeUltNsu: ultNsu } });
      if (!ret.maxNsu || BigInt(ultNsu || '0') >= BigInt(ret.maxNsu || '0')) {
        bloqueadoAte = new Date(Date.now() + ESPERA_MS);
        mensagem = 'Busca concluída.'; break;
      }
      restante = lotes >= MAX_LOTES;
    }
    if (restante) mensagem = 'Ainda há notas para buscar: clique em Importar da SEFAZ de novo.';

    await this.prisma.configuracaoFiscal.update({ where: { id: cfgId }, data: { nfeUltNsu: ultNsu, nfeSincronizadoEm: new Date(), ...(bloqueadoAte ? { nfeBloqueadoAte: bloqueadoAte } : {}) } });
    return { novas, atualizadas, canceladas, ignoradas, lotes, mensagem, bloqueadoAte };
  }

  /** Manifestação do destinatário. A SEFAZ só libera o XML completo depois da ciência (ou confirmação). */
  async manifestar(id: string, tipo: string, justificativa?: string) {
    if (!MANIFESTACOES.includes(tipo as TipoManifestacao)) throw new BadRequestException('Tipo de manifestação inválido');
    const nota = await this.prisma.notaCompra.findFirst({ where: { id }, select: { id: true, chave: true, situacao: true, manifestacao: true } });
    if (!nota) throw new BadRequestException('Nota não encontrada');
    if (nota.situacao === 'compra_gerada' && tipo !== 'confirmada') throw new BadRequestException('Esta nota já virou compra: só é possível confirmar a operação.');
    if (nota.situacao === 'cancelada') throw new BadRequestException('Esta nota foi cancelada pelo fornecedor.');
    const { cert, cnpj, ambiente } = await this.nfse.certificadoFiscal();
    let envEvento: string;
    try {
      envEvento = montarEventoManifestacao({ tipo: tipo as TipoManifestacao, chave: nota.chave, cnpj, ambiente, quando: new Date(), justificativa, chavePem: cert.chavePem, certB64: cert.certB64 });
    } catch (e: any) { throw new BadRequestException(e?.message ?? 'Dados da manifestação inválidos'); }
    const r = await this.sefaz.evento(ambiente, cert, envEvento);
    if (!r.alcancou) throw new BadRequestException(`Não foi possível falar com a SEFAZ agora (${r.erro}). Tente de novo em alguns minutos.`);
    let ret;
    try { ret = lerRetornoEvento(r.corpo); }
    catch { throw new BadRequestException(`A SEFAZ respondeu algo inesperado (HTTP ${r.status}). Tente novamente mais tarde.`); }
    if (!ret.ok) throw new BadRequestException(`SEFAZ: ${ret.motivo || 'evento recusado'} (código ${ret.cStat})`);
    await this.prisma.notaCompra.update({
      where: { id },
      data: { manifestacao: tipo, ...(tipo === 'desconhecida' || tipo === 'nao_realizada' ? { situacao: 'ignorada' } : {}) },
    });
    return { ok: true, cStat: ret.cStat, mensagem: tipo === 'ciencia' || tipo === 'confirmada' ? 'Registrado. O XML completo costuma chegar em alguns minutos: use “Importar da SEFAZ”.' : 'Registrado na SEFAZ.' };
  }
}
