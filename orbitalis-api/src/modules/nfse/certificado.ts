import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import * as forge from 'node-forge';

export interface CertificadoLido {
  chavePem: string;
  /** Certificado do titular + cadeia, em PEM (usado no mTLS). */
  certPem: string;
  /** Certificado do titular em base64 DER (vai na assinatura XML). */
  certB64: string;
  validade: Date;
  titular: string;
  /** CNPJ encontrado no certificado (e-CNPJ: ICP-Brasil OID 2.16.76.1.3.3), se houver. */
  cnpj: string | null;
}

/** Abre um .pfx/.p12 (aceita os formatos antigos RC2/3DES). Lança BadRequest se a senha estiver errada. */
export function lerPfx(pfx: Buffer, senha: string): CertificadoLido {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfx.toString('binary'))), false, senha);
  } catch {
    throw new BadRequestException('Não foi possível abrir o certificado: confira o arquivo e a senha.');
  }
  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert!).filter(Boolean);
  const chave = chaves[0]?.key;
  if (!chave || !certs.length) throw new BadRequestException('O arquivo não contém chave privada e certificado.');
  const pubChave = forge.pki.rsa.setPublicKey((chave as forge.pki.rsa.PrivateKey).n, (chave as forge.pki.rsa.PrivateKey).e);
  const pubFp = forge.pki.getPublicKeyFingerprint(pubChave, { encoding: 'hex' });
  const titular = certs.find((c) => forge.pki.getPublicKeyFingerprint(c.publicKey as forge.pki.rsa.PublicKey, { encoding: 'hex' }) === pubFp) ?? certs[0];
  const cadeia = [titular, ...certs.filter((c) => c !== titular)];
  const cn = titular.subject.getField('CN')?.value ?? '';
  const exts = titular.extensions ?? [];
  const san = exts.find((e: any) => e.name === 'subjectAltName') as any;
  const texto = `${cn} ${JSON.stringify(san?.altNames ?? [])}`;
  const cnpj = (texto.match(/\b(\d{14})\b/) ?? [])[1] ?? null;
  return {
    chavePem: forge.pki.privateKeyToPem(chave as forge.pki.PrivateKey),
    certPem: cadeia.map((c) => forge.pki.certificateToPem(c)).join('\n'),
    certB64: forge.util.encode64(forge.asn1.toDer(forge.pki.certificateToAsn1(titular)).getBytes()),
    validade: titular.validity.notAfter,
    titular: cn,
    cnpj,
  };
}

/**
 * Chaves de criptografia dos certificados, da mais nova para a mais antiga.
 * Grava sempre com FISCAL_CHAVE_CRIPTO (chave própria, independente do login). Se ela não existir, cai no JWT_SECRET.
 * Na leitura tenta todas, então ligar a chave própria não invalida certificados já guardados com o JWT_SECRET.
 */
function chavesCripto(): Buffer[] {
  const bases = [process.env.FISCAL_CHAVE_CRIPTO, process.env.JWT_SECRET].filter((b): b is string => !!b);
  if (!bases.length) throw new Error('Defina FISCAL_CHAVE_CRIPTO (ou JWT_SECRET) para guardar certificados.');
  return bases.map((b) => scryptSync(b, 'orbitalis-fiscal-v1', 32));
}

/** AES-256-GCM: [12 bytes IV][16 bytes tag][dados]. */
export function cifrar(dados: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chavesCripto()[0], iv);
  const enc = Buffer.concat([c.update(dados), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}

/** true se o blob ainda está na chave antiga (ex.: JWT_SECRET) e a chave própria já existe. */
export function usaChaveAntiga(blob: Buffer): boolean {
  const chaves = chavesCripto();
  if (chaves.length < 2) return false;
  try {
    const d = createDecipheriv('aes-256-gcm', chaves[0], blob.subarray(0, 12));
    d.setAuthTag(blob.subarray(12, 28));
    d.update(blob.subarray(28));
    d.final();
    return false;
  } catch {
    return true;
  }
}

export function decifrar(blob: Buffer): Buffer {
  let ultimo: unknown;
  for (const chave of chavesCripto()) {
    try {
      const d = createDecipheriv('aes-256-gcm', chave, blob.subarray(0, 12));
      d.setAuthTag(blob.subarray(12, 28));
      return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
    } catch (e) {
      ultimo = e;
    }
  }
  throw ultimo;
}
