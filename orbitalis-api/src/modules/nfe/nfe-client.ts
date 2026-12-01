import { Injectable } from '@nestjs/common';
import * as https from 'node:https';
import type { CertificadoLido } from '../nfse/certificado';

export type RespostaWs = { alcancou: true; status: number; corpo: string } | { alcancou: false; erro: string };

/** Web services de cada UF (autorização, consulta e evento). Abstrato para trocar nos testes. */
export abstract class NfeClient {
  abstract enviar(url: string, servico: 'autorizacao' | 'consulta' | 'evento' | 'inutilizacao', cert: CertificadoLido, mensagem: string): Promise<RespostaWs>;
}

const NS = { autorizacao: 'NFeAutorizacao4', consulta: 'NFeConsultaProtocolo4', evento: 'NFeRecepcaoEvento4', inutilizacao: 'NFeInutilizacao4' } as const;
const ACAO = { autorizacao: 'nfeAutorizacaoLote', consulta: 'nfeConsultaNF', evento: 'nfeRecepcaoEvento', inutilizacao: 'nfeInutilizacaoNF' } as const;
export const envelope = (servico: keyof typeof NS, mensagem: string) =>
  `<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/${NS[servico]}">${mensagem}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;

@Injectable()
export class NfeHttpClient extends NfeClient {
  enviar(url: string, servico: 'autorizacao' | 'consulta' | 'evento' | 'inutilizacao', cert: CertificadoLido, mensagem: string): Promise<RespostaWs> {
    const corpo = envelope(servico, mensagem);
    const u = new URL(url);
    return new Promise((resolve) => {
      const req = https.request(
        {
          host: u.host, path: u.pathname + u.search, method: 'POST', key: cert.chavePem, cert: cert.certPem, timeout: 45_000,
          headers: { 'content-type': `application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/${NS[servico]}/${ACAO[servico]}"`, 'content-length': Buffer.byteLength(corpo) },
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
}
