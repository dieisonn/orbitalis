import { Injectable } from '@nestjs/common';
import * as https from 'node:https';
import type { CertificadoLido } from '../nfse/certificado';

export type Ambiente = 'restrita' | 'producao';

export type RespostaSefaz = { alcancou: true; status: number; corpo: string } | { alcancou: false; erro: string };

/** Fala com os web services nacionais da NF-e (Ambiente Nacional). Abstrato para poder ser trocado nos testes. */
export abstract class SefazClient {
  /** NFeDistribuicaoDFe: envia o envelope SOAP e devolve o XML bruto da resposta. */
  abstract distribuir(ambiente: Ambiente, cert: CertificadoLido, distDFeInt: string): Promise<RespostaSefaz>;
  /** NFeRecepcaoEvento4: envia o envEvento já assinado. */
  abstract evento(ambiente: Ambiente, cert: CertificadoLido, envEvento: string): Promise<RespostaSefaz>;
}

const HOSTS = {
  distribuicao: { producao: 'www1.nfe.fazenda.gov.br', restrita: 'hom1.nfe.fazenda.gov.br' },
  evento: { producao: 'www.nfe.fazenda.gov.br', restrita: 'hom.nfe.fazenda.gov.br' },
} as const;
const NS_DIST = 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe';
const NS_EVENTO = 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4';
const TIMEOUT_MS = 40_000;

export const envelopeDistribuicao = (distDFeInt: string) =>
  `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDistDFeInteresse xmlns="${NS_DIST}"><nfeDadosMsg>${distDFeInt}</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>`;
export const envelopeEvento = (envEvento: string) =>
  `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="${NS_EVENTO}">${envEvento}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;

/** mTLS com o A1 da empresa, SOAP 1.2. */
@Injectable()
export class SefazHttpClient extends SefazClient {
  private soap(host: string, caminho: string, acao: string, corpo: string, cert: CertificadoLido): Promise<RespostaSefaz> {
    return new Promise((resolve) => {
      const req = https.request(
        {
          host, path: caminho, method: 'POST', key: cert.chavePem, cert: cert.certPem, timeout: TIMEOUT_MS,
          headers: { 'content-type': `application/soap+xml; charset=utf-8; action="${acao}"`, 'content-length': Buffer.byteLength(corpo) },
        },
        (res) => {
          const partes: Buffer[] = [];
          res.on('data', (c) => partes.push(c));
          res.on('end', () => resolve({ alcancou: true, status: res.statusCode ?? 0, corpo: Buffer.concat(partes).toString('utf8') }));
        },
      );
      req.on('timeout', () => req.destroy(new Error('tempo esgotado')));
      req.on('error', (e) => resolve({ alcancou: false, erro: String(e.message ?? e) }));
      req.write(corpo);
      req.end();
    });
  }

  distribuir(ambiente: Ambiente, cert: CertificadoLido, distDFeInt: string) {
    return this.soap(HOSTS.distribuicao[ambiente], '/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx', `${NS_DIST}/nfeDistDFeInteresse`, envelopeDistribuicao(distDFeInt), cert);
  }

  evento(ambiente: Ambiente, cert: CertificadoLido, envEvento: string) {
    return this.soap(HOSTS.evento[ambiente], '/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx', `${NS_EVENTO}/nfeRecepcaoEvento`, envelopeEvento(envEvento), cert);
  }
}
