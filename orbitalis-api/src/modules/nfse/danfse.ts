import PDFDocument = require('pdfkit');
import QRCode = require('qrcode');
import { desescapar, valorXml } from './dps';

/** Consulta pública oficial: o QR code leva a ela. */
export const URL_CONSULTA_PUBLICA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';

const bloco = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
const campo = (xml: string, tag: string) => {
  const v = valorXml(xml, tag);
  return v === undefined ? '' : desescapar(v);
};
const brl = (v: string) => (v ? Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '-');
const cnpjCpf = (d: string) =>
  d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d || '-';
const dataHora = (iso: string) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const dataBr = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '-');

/** Gera um PDF de consulta (DANFSE simplificado) a partir do XML da NFS-e autorizada. */
export async function gerarDanfse(xml: string, opts: { chave: string; cancelada?: boolean }): Promise<Buffer> {
  const dps = bloco(xml, 'infDPS');
  const emit = bloco(xml, 'emit');
  const prest = bloco(dps, 'prest');
  const toma = bloco(dps, 'toma');
  const serv = bloco(dps, 'serv');
  const valores = bloco(dps, 'valores');
  const homolog = campo(xml, 'tpAmb') === '2' || campo(dps, 'tpAmb') === '2';
  const infoCompl = campo(serv, 'xInfComp');

  const doc = new PDFDocument({ size: 'A4', margin: 36, info: { Title: `NFS-e ${campo(xml, 'nNFSe')}` } });
  const partes: Buffer[] = [];
  doc.on('data', (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(partes))));

  const L = 36, W = doc.page.width - 72;
  let y = 36;
  const titulo = (t: string) => {
    doc.rect(L, y, W, 16).fill('#e8ecf3'); doc.fillColor('#1f2a44').font('Helvetica-Bold').fontSize(8).text(t.toUpperCase(), L + 6, y + 4);
    y += 20; doc.fillColor('#000');
  };
  const linha = (pares: [string, string][]) => {
    const w = W / pares.length; let alt = 0;
    pares.forEach(([r, v], i) => {
      doc.font('Helvetica').fontSize(7).fillColor('#555').text(r, L + i * w, y, { width: w - 6 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#000');
      const h = doc.heightOfString(v || '-', { width: w - 6 });
      doc.text(v || '-', L + i * w, y + 9, { width: w - 6 });
      alt = Math.max(alt, h + 9);
    });
    y += alt + 6;
  };

  doc.font('Helvetica-Bold').fontSize(14).fillColor('#1f2a44').text('DANFSe', L, y, { continued: true }).font('Helvetica').fontSize(9).text('  Documento Auxiliar da NFS-e (Padrão Nacional)');
  y += 24;
  if (homolog) { doc.font('Helvetica-Bold').fontSize(9).fillColor('#b91c1c').text('AMBIENTE DE TESTES — NFS-e SEM VALIDADE JURÍDICA', L, y); y += 14; }
  if (opts.cancelada) { doc.font('Helvetica-Bold').fontSize(9).fillColor('#b91c1c').text('NFS-e CANCELADA', L, y); y += 14; }
  doc.fillColor('#000');

  const qr = await QRCode.toBuffer(URL_CONSULTA_PUBLICA + opts.chave, { margin: 0, width: 220 });
  titulo('Dados da NFS-e');
  doc.image(qr, L + W - 80, y, { width: 80 });
  const wTxt = W - 90;
  doc.font('Helvetica').fontSize(7).fillColor('#555').text('Chave de acesso', L, y); doc.font('Helvetica-Bold').fontSize(8).fillColor('#000').text(opts.chave, L, y + 9, { width: wTxt }); y += 28;
  doc.page.width; // (mantém QR à direita)
  const larg = W; void larg;
  linha([['Número da NFS-e', campo(xml, 'nNFSe')], ['Competência', dataBr(campo(dps, 'dCompet'))]]);
  linha([['Emissão da NFS-e', dataHora(campo(xml, 'dhProc'))], ['Nº da DPS / Série', `${campo(dps, 'nDPS')} / ${campo(dps, 'serie')}`]]);
  y = Math.max(y, doc.y, y);
  y += 4;

  titulo('Prestador do serviço');
  linha([['Nome / Razão social', campo(emit, 'xNome')], ['CNPJ', cnpjCpf(campo(emit, 'CNPJ') || campo(prest, 'CNPJ'))]]);
  linha([['Inscrição municipal', campo(emit, 'IM') || campo(prest, 'IM')], ['Município de emissão', campo(xml, 'xLocEmi')], ['Simples Nacional', campo(prest, 'opSimpNac') === '3' ? 'ME/EPP' : campo(prest, 'opSimpNac') === '2' ? 'MEI' : '-']]);

  titulo('Tomador do serviço');
  linha([['Nome / Razão social', campo(toma, 'xNome')], ['CNPJ / CPF', cnpjCpf(campo(toma, 'CNPJ') || campo(toma, 'CPF'))]]);
  const contato = [campo(toma, 'email'), campo(toma, 'fone')].filter(Boolean).join('  ·  ');
  if (contato) linha([['Contato', contato]]);

  titulo('Serviço prestado');
  linha([['Código de tributação nacional', campo(serv, 'cTribNac')], ['NBS', campo(serv, 'cNBS')], ['Local da prestação', campo(xml, 'xLocPrestacao')]]);
  linha([['Descrição do serviço', campo(serv, 'xDescServ')]]);

  titulo('Tributação e valores');
  linha([['Valor do serviço', brl(campo(valores, 'vServ'))], ['ISSQN', campo(bloco(valores, 'tribMun'), 'tribISSQN') === '1' ? 'Tributável' : '-'], ['Retenção do ISSQN', campo(bloco(valores, 'tribMun'), 'tpRetISSQN') === '1' ? 'Não retido' : '-']]);
  const vLiq = campo(bloco(xml, 'valores'), 'vLiq') || campo(valores, 'vServ');
  linha([['Valor líquido', brl(vLiq)]]);

  if (infoCompl) { titulo('Informações complementares'); linha([['', infoCompl]]); }

  doc.font('Helvetica').fontSize(7).fillColor('#555').text(`Consulte a autenticidade em nfse.gov.br/ConsultaPublica com a chave de acesso. Gerado pelo Orbitalis a partir do XML autorizado.`, L, doc.page.height - 56, { width: W });
  doc.end();
  return fim;
}
