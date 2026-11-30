import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { ArmazenamentoService, chaveAnexo, chaveFoto } from './armazenamento.service';

/**
 * Rotinas em segundo plano do armazenamento (cada uma com trava no banco: só uma réplica roda):
 *  - migrar: leva para o bucket os arquivos antigos que ainda estão dentro do banco;
 *  - limpar: apaga do bucket os objetos cujas linhas foram excluídas (gatilho `arquivos_orfaos`).
 */
@Injectable()
export class ArquivosManutencaoService {
  private readonly logger = new Logger(ArquivosManutencaoService.name);

  constructor(private readonly prisma: PrismaService, private readonly armazenamento: ArmazenamentoService) {}

  private async travar(nome: string, ttlSeg: number): Promise<boolean> {
    try {
      const r = await this.prisma.$queryRaw<{ nome: string }[]>`
        INSERT INTO cron_locks (nome, ate) VALUES (${nome}, now() + (${ttlSeg} * interval '1 second'))
        ON CONFLICT (nome) DO UPDATE SET ate = EXCLUDED.ate WHERE cron_locks.ate < now()
        RETURNING nome`;
      return r.length > 0;
    } catch { return false; }
  }

  @Cron('0 */5 * * * *')
  async cronMigrar() {
    if (!this.armazenamento.ativo() || !(await this.travar('arquivos-migrar', 240))) return;
    try { await this.migrarLote(); } catch (e) { this.logger.error(`Migração de arquivos: ${(e as Error).message}`); }
  }

  @Cron('30 */10 * * * *')
  async cronLimpar() {
    if (!this.armazenamento.ativo() || !(await this.travar('arquivos-limpar', 540))) return;
    try { await this.limparOrfaos(); } catch (e) { this.logger.error(`Limpeza de arquivos órfãos: ${(e as Error).message}`); }
  }

  /** Move até `limite` arquivos do banco para o bucket. Só apaga do banco depois de gravar no bucket. Devolve quantos moveu. */
  async migrarLote(limite = 25): Promise<number> {
    let movidos = 0;
    const fotos = await this.prisma.$queryRaw<{ id: string; empresaId: string; mime: string; dados: Buffer }[]>`
      SELECT id, empresa_id AS "empresaId", mime, dados FROM ordem_servico_fotos
      WHERE storage_key IS NULL AND dados IS NOT NULL AND empresa_id IS NOT NULL LIMIT ${limite}`;
    for (const f of fotos) {
      const chave = chaveFoto(f.empresaId, f.id);
      await this.armazenamento.guardar(chave, Buffer.from(f.dados), f.mime);
      const n = await this.prisma.$executeRaw`UPDATE ordem_servico_fotos SET storage_key = ${chave}, dados = NULL WHERE id = ${f.id}::uuid AND storage_key IS NULL`;
      if (n === 1) movidos++;
    }
    const anexos = await this.prisma.$queryRaw<{ id: string; empresaId: string; tipo: string; conteudo: Buffer }[]>`
      SELECT a.id, o.empresa_id AS "empresaId", a.tipo, a.conteudo FROM orcamento_anexos a JOIN orcamentos o ON o.id = a.orcamento_id
      WHERE a.storage_key IS NULL AND a.conteudo IS NOT NULL AND o.empresa_id IS NOT NULL LIMIT ${limite}`;
    for (const a of anexos) {
      const chave = chaveAnexo(a.empresaId, a.id);
      await this.armazenamento.guardar(chave, Buffer.from(a.conteudo), a.tipo);
      const n = await this.prisma.$executeRaw`UPDATE orcamento_anexos SET storage_key = ${chave}, conteudo = NULL WHERE id = ${a.id}::uuid AND storage_key IS NULL`;
      if (n === 1) movidos++;
    }
    if (movidos) this.logger.log(`${movidos} arquivo(s) movido(s) do banco para o armazenamento`);
    return movidos;
  }

  /** Apaga do bucket os objetos de linhas já excluídas. Só remove o registro depois de apagar o objeto. */
  async limparOrfaos(limite = 100): Promise<number> {
    const lista = await this.prisma.$queryRaw<{ id: string; chave: string }[]>`SELECT id, chave FROM arquivos_orfaos ORDER BY criado_em LIMIT ${limite}`;
    let feitos = 0;
    for (const o of lista) {
      try {
        await this.armazenamento.apagar(o.chave);
        await this.prisma.$executeRaw`DELETE FROM arquivos_orfaos WHERE id = ${o.id}::uuid`;
        feitos++;
      } catch (e) {
        this.logger.warn(`Não consegui apagar ${o.chave}: ${(e as Error).message}`);
      }
    }
    return feitos;
  }
}
