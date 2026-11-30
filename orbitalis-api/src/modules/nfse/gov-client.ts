import { Injectable } from '@nestjs/common';
import * as https from 'node:https';
import { gunzipSync, gzipSync } from 'node:zlib';
import { assinarXml } from './assinatura';
import type { CertificadoLido } from './certificado';

/** Resposta do governo; `alcancou: false` quando não houve resposta (a nota fica "desconhecida" até conferir). */
export type RespostaGov =
  | { alcancou: true; status: number; json: Record<string, any>; pdf?: Buffer }
  | { alcancou: false; erro: string };

export abstract class GovClient {
  /** Assina a DPS e pede a NFS-e (POST /SefinNacional/nfse). */
  abstract enviarDps(host: string, xml: string, cert: CertificadoLido): Promise<RespostaGov>;
  /** Assina e registra um evento (cancelamento) na NFS-e. */
  abstract enviarEvento(host: string, chave: string, xml: string, cert: CertificadoLido): Promise<RespostaGov>;
  /** Consulta (GET); PDFs voltam em `pdf`. */
  abstract consultar(host: string, caminho: string, cert: CertificadoLido): Promise<RespostaGov>;
}

const TIMEOUT_MS = 30_000;

function decodificar(corpo: Buffer): Record<string, any> {
  const texto = corpo.toString('utf8');
  try {
    const json = JSON.parse(texto);
    for (const [k, v] of Object.entries(json)) {
      if (k.endsWith('XmlGZipB64') && typeof v === 'string') json[k.replace('GZipB64', '')] = gunzipSync(Buffer.from(v, 'base64')).toString('utf8');
    }
    return json;
  } catch {
    return { raw: texto.slice(0, 4000) };
  }
}

/** mTLS com o A1 da empresa. O governo pede o certificado por renegociação TLS, por isso usamos https nativo. */
@Injectable()
export class GovHttpClient extends GovClient {
  private chamar(host: string, metodo: string, caminho: string, cert: CertificadoLido, corpo?: unknown): Promise<RespostaGov> {
    return new Promise((resolve) => {
      const payload = corpo === undefined ? undefined : JSON.stringify(corpo);
      const req = https.request(
        {
          host, path: caminho, method: metodo, key: cert.chavePem, cert: cert.certPem, timeout: TIMEOUT_MS,
          headers: { accept: 'application/json, application/pdf', ...(payload ? { 'content-type': 'application/json' } : {}) },
        },
        (res) => {
          const partes: Buffer[] = [];
          res.on('data', (c) => partes.push(c));
          res.on('end', () => {
            const buf = Buffer.concat(partes);
            const tipo = String(res.headers['content-type'] ?? '');
            if (tipo.includes('pdf')) resolve({ alcancou: true, status: res.statusCode ?? 0, json: {}, pdf: buf });
            else resolve({ alcancou: true, status: res.statusCode ?? 0, json: decodificar(buf) });
          });
        },
      );
      req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
      req.on('error', (e) => resolve({ alcancou: false, erro: String(e.message ?? e) }));
      if (payload) req.write(payload);
      req.end();
    });
  }

  async enviarDps(host: string, xml: string, cert: CertificadoLido) {
    const assinado = assinarXml(xml, cert.chavePem, cert.certB64);
    const r = await this.chamar(host, 'POST', '/SefinNacional/nfse', cert, { dpsXmlGZipB64: gzipSync(assinado).toString('base64') });
    if (r.alcancou) r.json.xmlAssinado = assinado;
    return r;
  }

  async enviarEvento(host: string, chave: string, xml: string, cert: CertificadoLido) {
    const assinado = assinarXml(xml, cert.chavePem, cert.certB64);
    return this.chamar(host, 'POST', `/SefinNacional/nfse/${chave}/eventos`, cert, { pedidoRegistroEventoXmlGZipB64: gzipSync(assinado).toString('base64') });
  }

  consultar(host: string, caminho: string, cert: CertificadoLido) {
    return this.chamar(host, 'GET', caminho, cert);
  }
}
