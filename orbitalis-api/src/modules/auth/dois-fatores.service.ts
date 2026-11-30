import { BadRequestException, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { cifrar, decifrar } from '../nfse/certificado';
import { novoSegredo, otpauthUri, verificarTotp } from './totp';

const MAX_TENTATIVAS = 5;
const BLOQUEIO_MIN = 15;

interface Linha {
  id: string; email: string; senhaHash: string; totpSegredo: string | null; totpAtivo: boolean;
  totpUltimoPasso: bigint | null; totpTentativas: number; totpBloqueadoAte: Date | null; totpRecuperacao: string[];
}

const hashCodigo = (c: string) => createHash('sha256').update(c.replace(/[\s-]/g, '').toLowerCase()).digest('hex');

/** Verificação em duas etapas (TOTP + códigos de recuperação). Usa SQL cru porque `usuarios` é consultado sem tenant. */
@Injectable()
export class DoisFatoresService {
  constructor(private readonly prisma: PrismaService) {}

  private async carregar(id: string): Promise<Linha> {
    const r = await this.prisma.$queryRaw<Linha[]>`
      SELECT id, email, senha_hash AS "senhaHash", totp_segredo AS "totpSegredo", totp_ativo AS "totpAtivo",
             totp_ultimo_passo AS "totpUltimoPasso", totp_tentativas AS "totpTentativas",
             totp_bloqueado_ate AS "totpBloqueadoAte", COALESCE(totp_recuperacao, ARRAY[]::text[]) AS "totpRecuperacao"
      FROM usuarios WHERE id = ${id}::uuid`;
    if (!r[0]) throw new UnauthorizedException();
    return r[0];
  }

  private segredo(u: Linha): string {
    if (!u.totpSegredo) throw new BadRequestException('A verificação em duas etapas não foi iniciada.');
    return decifrar(Buffer.from(u.totpSegredo, 'base64')).toString('utf8');
  }

  async status(usuarioId: string) {
    const u = await this.carregar(usuarioId);
    return { ativo: u.totpAtivo, codigosRestantes: u.totpAtivo ? u.totpRecuperacao.length : 0 };
  }

  /** Gera o segredo (ainda inativo) para o usuário cadastrar no aplicativo autenticador. */
  async iniciar(usuarioId: string) {
    const u = await this.carregar(usuarioId);
    if (u.totpAtivo) throw new BadRequestException('A verificação em duas etapas já está ativa.');
    const seg = novoSegredo();
    const cif = cifrar(Buffer.from(seg, 'utf8')).toString('base64');
    await this.prisma.$executeRaw`UPDATE usuarios SET totp_segredo = ${cif}, totp_ativo = false, totp_ultimo_passo = NULL WHERE id = ${usuarioId}::uuid`;
    return { segredo: seg, uri: otpauthUri('Orbitalis', u.email, seg) };
  }

  /** Confirma com o primeiro código do aplicativo e liga a proteção. Devolve os códigos de recuperação (uma única vez). */
  async ativar(usuarioId: string, codigo: string) {
    const u = await this.carregar(usuarioId);
    if (u.totpAtivo) throw new BadRequestException('A verificação em duas etapas já está ativa.');
    const passo = verificarTotp(this.segredo(u), codigo);
    if (passo === null) throw new BadRequestException('Código incorreto. Confira o aplicativo e tente de novo.');
    const codigos = Array.from({ length: 8 }, () => {
      const h = randomBytes(5).toString('hex');
      return `${h.slice(0, 5)}-${h.slice(5)}`;
    });
    const hashes = codigos.map(hashCodigo);
    await this.prisma.$executeRaw`
      UPDATE usuarios SET totp_ativo = true, totp_ultimo_passo = ${passo}, totp_tentativas = 0, totp_bloqueado_ate = NULL, totp_recuperacao = ${hashes}::text[]
      WHERE id = ${usuarioId}::uuid`;
    return { codigosRecuperacao: codigos };
  }

  /** Desliga: exige a senha e um código válido (do aplicativo ou de recuperação). */
  async desativar(usuarioId: string, senha: string, codigo: string) {
    const u = await this.carregar(usuarioId);
    if (!(await bcrypt.compare(senha, u.senhaHash))) throw new BadRequestException('A senha não confere.');
    if (!u.totpAtivo) return { ativo: false };
    await this.conferirCodigo(u, codigo);
    await this.limpar(usuarioId);
    return { ativo: false };
  }

  /** Reset por um administrador da empresa (colega que perdeu o celular e os códigos). */
  async limpar(usuarioId: string) {
    await this.prisma.$executeRaw`
      UPDATE usuarios SET totp_ativo = false, totp_segredo = NULL, totp_ultimo_passo = NULL, totp_tentativas = 0,
        totp_bloqueado_ate = NULL, totp_recuperacao = ARRAY[]::text[] WHERE id = ${usuarioId}::uuid`;
  }

  /** Usado no login: valida o código com bloqueio por tentativas e proteção contra reuso. */
  async validarNoLogin(usuarioId: string, codigo: string) {
    await this.conferirCodigo(await this.carregar(usuarioId), codigo);
  }

  private async conferirCodigo(u: Linha, codigo: string) {
    if (u.totpBloqueadoAte && u.totpBloqueadoAte.getTime() > Date.now()) {
      const min = Math.ceil((u.totpBloqueadoAte.getTime() - Date.now()) / 60_000);
      throw new HttpException(`Muitas tentativas. Tente de novo em ${min} minuto(s).`, 429);
    }
    const limpo = (codigo ?? '').trim();
    let ok = false;

    const passo = /^\d{3}\s?\d{3}$/.test(limpo) ? verificarTotp(this.segredo(u), limpo) : null;
    if (passo !== null) {
      // Atômico: o mesmo código não vale duas vezes (reuso/replay)
      const n = await this.prisma.$executeRaw`
        UPDATE usuarios SET totp_ultimo_passo = ${passo}
        WHERE id = ${u.id}::uuid AND (totp_ultimo_passo IS NULL OR totp_ultimo_passo < ${passo})`;
      ok = n === 1;
    } else if (/^[0-9a-f]{5}-?[0-9a-f]{5}$/i.test(limpo)) {
      const h = hashCodigo(limpo);
      // Atômico: consome o código de recuperação
      const n = await this.prisma.$executeRaw`
        UPDATE usuarios SET totp_recuperacao = array_remove(totp_recuperacao, ${h}) WHERE id = ${u.id}::uuid AND ${h} = ANY(totp_recuperacao)`;
      ok = n === 1;
    }

    if (!ok) {
      const rs = await this.prisma.$queryRaw<{ t: number }[]>`
        UPDATE usuarios SET totp_tentativas = totp_tentativas + 1 WHERE id = ${u.id}::uuid RETURNING totp_tentativas AS t`;
      if ((rs[0]?.t ?? 0) >= MAX_TENTATIVAS) {
        // Data calculada aqui (UTC): `now()` do banco gravaria no fuso da sessão em coluna sem fuso
        const ate = new Date(Date.now() + BLOQUEIO_MIN * 60_000);
        await this.prisma.$executeRaw`UPDATE usuarios SET totp_tentativas = 0, totp_bloqueado_ate = ${ate} WHERE id = ${u.id}::uuid`;
      }
      throw new UnauthorizedException('Código inválido.');
    }
    await this.prisma.$executeRaw`UPDATE usuarios SET totp_tentativas = 0, totp_bloqueado_ate = NULL WHERE id = ${u.id}::uuid`;
  }
}
