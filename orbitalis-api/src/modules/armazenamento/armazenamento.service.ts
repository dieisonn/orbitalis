import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';

/**
 * Armazenamento de arquivos (fotos, anexos) em bucket compatível com S3 — Cloudflare R2, AWS S3, MinIO, Backblaze.
 * Sem as variáveis STORAGE_*, `ativo()` é falso e os arquivos continuam no banco (modo antigo).
 * Os arquivos nunca são públicos: a API lê o objeto e entrega ao usuário já autorizado pelo banco (tenant).
 */
@Injectable()
export class ArmazenamentoService {
  private readonly logger = new Logger(ArmazenamentoService.name);
  private cliente?: S3Client;

  ativo(): boolean {
    return !!(process.env.STORAGE_ENDPOINT && process.env.STORAGE_BUCKET && process.env.STORAGE_ACCESS_KEY && process.env.STORAGE_SECRET_KEY);
  }

  private get s3(): S3Client {
    this.cliente ??= new S3Client({
      region: process.env.STORAGE_REGION || 'auto',
      endpoint: process.env.STORAGE_ENDPOINT,
      forcePathStyle: process.env.STORAGE_PATH_STYLE === 'true', // MinIO/s3rver; R2 usa estilo virtual-host
      credentials: { accessKeyId: process.env.STORAGE_ACCESS_KEY as string, secretAccessKey: process.env.STORAGE_SECRET_KEY as string },
    });
    return this.cliente;
  }

  private get bucket() { return process.env.STORAGE_BUCKET as string; }

  async guardar(chave: string, conteudo: Buffer, tipo: string): Promise<void> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: chave, Body: conteudo, ContentType: tipo, ContentLength: conteudo.length }));
  }

  async ler(chave: string): Promise<Buffer> {
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: chave }));
    if (!r.Body) throw new Error(`Arquivo ${chave} vazio no armazenamento`);
    return Buffer.from(await r.Body.transformToByteArray());
  }

  /** Idempotente: apagar o que não existe não é erro. */
  async apagar(chave: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: chave }));
  }

  /** Best-effort (usado para desfazer upload quando a gravação no banco falha). */
  async apagarSilencioso(chave: string): Promise<void> {
    try { await this.apagar(chave); } catch (e) { this.logger.warn(`Não consegui apagar ${chave}: ${(e as Error).message}`); }
  }
}

export const chaveFoto = (empresaId: string, id: string) => `empresas/${empresaId}/os-fotos/${id}`;
export const chaveAnexo = (empresaId: string, id: string) => `empresas/${empresaId}/orcamento-anexos/${id}`;
