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
const num2 = (v: string) => (v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const brl = (v: string) => (v ? `R$ ${num2(v)}` : '');
const cnpjCpf = (d: string) =>
  d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
  : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d;
const cep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, '$1-$2');
const dataHora = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const dataBr = (iso: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const endereco = (b: string) => [campo(b, 'xLgr'), campo(b, 'nro'), campo(b, 'xCpl'), campo(b, 'xBairro')].filter(Boolean).join(', ');
const codTrib = (c: string) => (c.length === 6 ? `${c.slice(0, 2)}.${c.slice(2, 4)}.${c.slice(4)}` : c);
const nbsFmt = (c: string) => (c.length === 9 ? `${c[0]}.${c.slice(1, 5)}.${c.slice(5, 7)}.${c.slice(7)}` : c);
const SIMPLES: Record<string, string> = { '1': 'Não optante', '2': 'Optante - Microempreendedor Individual (MEI)', '3': 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' };
const APURACAO: Record<string, string> = {
  '1': 'Regime de apuração dos tributos federais e municipal pelo SN',
  '2': 'Tributos federais pelo SN e ISSQN pela NFS-e conforme legislação municipal',
  '3': 'Regime de apuração dos tributos federais e municipal pela NFS-e conforme legislação',
};

/** Gera o DANFSE a partir do XML da NFS-e autorizada, no desenho do documento oficial (grade de campos). */
/**
 * Nota de homologação = tpAmb 2 (na DPS ou na NFS-e). Atenção: `ambGer` NÃO indica homologação — é o ambiente GERADOR
 * (1 = prefeitura, 2 = Sefin Nacional), e vale 2 em toda nota emitida pelo Sefin Nacional, inclusive em produção.
 */
export function ehHomologacao(xml: string): boolean {
  const dps = bloco(xml, 'infDPS');
  const tp = campo(dps, 'tpAmb') || campo(xml.replace(/<DPS[\s\S]*<\/DPS>/, ''), 'tpAmb');
  return tp === '2';
}

export async function gerarDanfse(xml: string, opts: { chave: string; cancelada?: boolean; logo?: Buffer | null; nomeEmpresa?: string | null }): Promise<Buffer> {
  const dps = bloco(xml, 'infDPS');
  const emit = bloco(xml, 'emit');
  const enderEmit = bloco(emit, 'enderNac');
  const prest = bloco(dps, 'prest');
  const toma = bloco(dps, 'toma');
  const enderToma = bloco(toma, 'end');
  const serv = bloco(dps, 'serv');
  const valoresDps = bloco(dps, 'valores');
  const valoresNota = bloco(xml.replace(/<DPS[\s\S]*<\/DPS>/, ''), 'valores');
  const tribMun = bloco(valoresDps, 'tribMun');
  const homolog = ehHomologacao(xml);
  const vServ = campo(valoresDps, 'vServ');
  const vLiq = campo(valoresNota, 'vLiq') || vServ;
  // O governo informa vTotalRet na NFS-e; se faltar, soma o que a DPS declarou como retido
  const tribFed = bloco(valoresDps, 'tribFed');
  const nNum = (t: string) => Number((t || '0').replace(',', '.')) || 0;
  const retPc = ['1', '3', '4', '5', '6', '7'].includes(campo(tribFed, 'tpRetPisCofins'));
  const somaRet = nNum(campo(tribFed, 'vRetCP')) + nNum(campo(tribFed, 'vRetIRRF')) + nNum(campo(tribFed, 'vRetCSLL'))
    + (retPc ? nNum(campo(tribFed, 'vPis')) + nNum(campo(tribFed, 'vCofins')) : 0)
    + (campo(tribMun, 'tpRetISSQN') === '2' ? nNum(campo(valoresNota, 'vISSQN')) : 0);
  const totalRet = campo(valoresNota, 'vTotalRet') || (somaRet > 0 ? somaRet.toFixed(2) : '');
  const pTot = campo(valoresDps, 'pTotTribSN');
  const infoCompl = [campo(serv, 'xInfComp'), pTot ? `Alíquota aproximada dos tributos (Simples Nacional): ${num2(pTot)}%` : ''].filter(Boolean).join(' | ');
  const chave = opts.chave;

  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, info: { Title: `NFS-e ${campo(xml, 'nNFSe')}` } });
  const partes: Buffer[] = [];
  doc.on('data', (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(partes))));

  const L = 28, W = doc.page.width - 56;
  let y = 28;
  const LINE = '#9aa3b2';

  /** Uma linha de células com borda; cada célula = [rótulo, valor, peso]. */
  const linha = (cels: [string, string, number?][], o: { minH?: number; fundo?: string } = {}) => {
    const total = cels.reduce((s, c) => s + (c[2] ?? 1), 0);
    const ws = cels.map((c) => (W * (c[2] ?? 1)) / total);
    doc.font('Helvetica-Bold').fontSize(8.5);
    const h = Math.max(o.minH ?? 26, ...cels.map((c, i) => 12 + doc.heightOfString(c[1] || '-', { width: ws[i] - 8 }) + 4));
    let x = L;
    cels.forEach((c, i) => {
      if (o.fundo) doc.rect(x, y, ws[i], h).fill(o.fundo);
      doc.rect(x, y, ws[i], h).lineWidth(0.5).strokeColor(LINE).stroke();
      if (o.fundo && i === 0) { doc.font('Helvetica-Bold').fontSize(8).fillColor('#1f2a44').text(c[0], x + 4, y + 4, { width: ws[i] - 8 }); x += ws[i]; return; }
      doc.font('Helvetica').fontSize(6.5).fillColor('#555').text(c[0], x + 4, y + 3, { width: ws[i] - 8, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#000').text(c[1] || '-', x + 4, y + 12, { width: ws[i] - 8 });
      x += ws[i];
    });
    y += h;
  };
  const faixa = (t: string, v = '') => {
    doc.rect(L, y, W, 17).lineWidth(0.5).strokeColor(LINE).fillAndStroke('#eef1f6', LINE);
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1f2a44').text(t, L + 4, y + 5, { continued: !!v });
    if (v) doc.font('Helvetica').text(`  —  ${v}`);
    y += 17;
  };

  // ── Cabeçalho: logo da empresa | título | município/ambiente | QR
  const hh = 78;
  const wLogo = 170, wQr = 118, wMeio = W - wLogo - wQr;
  doc.rect(L, y, wLogo, hh).lineWidth(0.5).strokeColor(LINE).stroke();
  let logoOk = false;
  if (opts.logo) {
    try { doc.image(opts.logo, L + 8, y + 8, { fit: [wLogo - 16, hh - 16], align: 'center', valign: 'center' }); logoOk = true; } catch { logoOk = false; }
  }
  if (!logoOk) doc.font('Helvetica-Bold').fontSize(11).fillColor('#1f2a44').text(opts.nomeEmpresa || campo(emit, 'xNome'), L + 8, y + 8, { width: wLogo - 16, height: hh - 16, align: 'center' });
  doc.rect(L + wLogo, y, wMeio, hh).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#000').text('DANFSe', L + wLogo, y + 12, { width: wMeio, align: 'center' });
  doc.font('Helvetica').fontSize(9).text('Documento Auxiliar da NFS-e', L + wLogo, y + 31, { width: wMeio, align: 'center' });
  doc.font('Helvetica').fontSize(7).fillColor('#444')
    .text(`Município: ${campo(xml, 'xLocEmi')} / ${campo(enderEmit, 'UF')}`, L + wLogo + 8, y + 50, { width: wMeio - 16, align: 'center' })
    .text(`Ambiente: ${homolog ? 'Produção restrita (testes)' : 'Produção'}  ·  Gerador: Sefin Nacional NFS-e`, L + wLogo + 8, y + 61, { width: wMeio - 16, align: 'center' });
  doc.rect(L + wLogo + wMeio, y, wQr, hh).lineWidth(0.5).strokeColor(LINE).stroke();
  const qr = await QRCode.toBuffer(URL_CONSULTA_PUBLICA + chave, { margin: 0, width: 240 });
  doc.image(qr, L + wLogo + wMeio + 8, y + 6, { width: 52 });
  doc.font('Helvetica').fontSize(5.5).fillColor('#444').text('A autenticidade desta NFS-e pode ser verificada pela leitura do QR ou pela chave de acesso no portal nacional da NFS-e (nfse.gov.br)', L + wLogo + wMeio + 62, y + 8, { width: wQr - 66 });
  y += hh;

  linha([['Chave de acesso da NFS-e', chave]], { minH: 24 });
  linha([['Número da NFS-e', campo(xml, 'nNFSe')], ['Competência da NFS-e', dataBr(campo(dps, 'dCompet'))], ['Data e hora da emissão da NFS-e', dataHora(campo(xml, 'dhProc'))]]);
  linha([['Número da DPS', campo(dps, 'nDPS')], ['Série da DPS', campo(dps, 'serie')], ['Data e hora da emissão da DPS', dataHora(campo(dps, 'dhEmi'))]]);
  linha([['Emitente da NFS-e', 'Prestador'], ['Situação da NFS-e', opts.cancelada ? 'NFS-e Cancelada' : 'NFS-e Gerada']]);

  // ── Prestador
  const simples = campo(prest, 'opSimpNac');
  linha([['PRESTADOR / FORNECEDOR', 'Prestador', 1.2], ['CNPJ / CPF / NIF', cnpjCpf(campo(emit, 'CNPJ') || campo(prest, 'CNPJ')), 1.2], ['Inscrição municipal', campo(emit, 'IM') || campo(prest, 'IM')], ['Telefone', campo(emit, 'fone')]], { fundo: '#f6f8fb' });
  linha([['Nome / Nome empresarial', campo(emit, 'xNome'), 2], ['Município / UF', `${campo(xml, 'xLocEmi')} / ${campo(enderEmit, 'UF')}`], ['Código IBGE / CEP', `${campo(enderEmit, 'cMun')} / ${cep(campo(enderEmit, 'CEP'))}`]]);
  linha([['Endereço', endereco(enderEmit), 2], ['E-mail', campo(emit, 'email')]]);
  linha([['Simples Nacional na data de competência', SIMPLES[simples] ?? '', 1.3], ['Regime de apuração tributária pelo SN', simples === '3' ? APURACAO[campo(prest, 'regApTribSN') || '1'] ?? '' : '-', 1.3]]);

  // ── Tomador
  linha([['TOMADOR / ADQUIRENTE', 'Tomador', 1.2], ['CNPJ / CPF / NIF', cnpjCpf(campo(toma, 'CNPJ') || campo(toma, 'CPF')), 1.2], ['Inscrição municipal', campo(toma, 'IM')], ['Telefone', campo(toma, 'fone')]], { fundo: '#f6f8fb' });
  linha([['Nome / Nome empresarial', campo(toma, 'xNome'), 2], ['Código IBGE do município', campo(enderToma, 'cMun')], ['CEP', cep(campo(enderToma, 'CEP'))]]);
  linha([['Endereço', endereco(enderToma), 2], ['E-mail', campo(toma, 'email')]]);
  faixa('DESTINATÁRIO DA OPERAÇÃO', campo(dps, 'indDest') === '1' ? 'O DESTINATÁRIO NÃO É O PRÓPRIO TOMADOR/ADQUIRENTE' : 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO');
  faixa('INTERMEDIÁRIO DA OPERAÇÃO', 'INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e');

  // ── Serviço
  linha([['SERVIÇO PRESTADO', 'Serviço', 1], ['Código de tributação nacional', codTrib(campo(serv, 'cTribNac')), 1.3], ['Código da NBS', nbsFmt(campo(serv, 'cNBS')), 1], ['Local da prestação / UF', `${campo(xml, 'xLocPrestacao')} / ${campo(enderEmit, 'UF')}`, 1.3]], { fundo: '#f6f8fb' });
  if (campo(xml, 'xTribNac')) linha([['Atividade (código de tributação nacional)', campo(xml, 'xTribNac')]]);
  // A nota cabe em uma página: a descrição usa o espaço que sobra (mínimo 40, máximo 120).
  doc.font('Helvetica-Bold').fontSize(8.5);
  const hInfo = infoCompl ? 12 + doc.heightOfString(infoCompl, { width: W - 8 }) + 4 : 26;
  const reservado = 28 + 26 * 2 + 30 + 28 + 17 + Math.max(hInfo, 40) + 44 + 18;
  linha([['Descrição do serviço', campo(serv, 'xDescServ')]], { minH: Math.max(40, Math.min(120, doc.page.height - 28 - y - reservado)) });

  // ── Tributação municipal
  linha([['TRIBUTAÇÃO MUNICIPAL (ISSQN)', 'ISSQN', 1], ['Tipo de tributação do ISSQN', campo(tribMun, 'tribISSQN') === '1' ? 'Operação tributável' : '-', 1], ['Município de incidência', `${campo(xml, 'xLocIncid') || campo(xml, 'xLocPrestacao')} / ${campo(enderEmit, 'UF')}`, 1.3]], { fundo: '#f6f8fb' });
  linha([['BC ISSQN', num2(campo(valoresNota, 'vBC') || vServ)], ['Alíquota aplicada', campo(valoresNota, 'pAliqAplic') ? `${num2(campo(valoresNota, 'pAliqAplic'))}%` : '-'], ['Retenção do ISSQN', campo(tribMun, 'tpRetISSQN') === '1' ? 'Não retido' : campo(tribMun, 'tpRetISSQN') ? 'Retido' : '-'], ['ISSQN apurado', num2(campo(valoresNota, 'vISSQN')) || '-']]);

  // ── Valores
  linha([['VALOR TOTAL DA NFS-E', 'Valores', 1], ['Valor da operação / serviço', brl(vServ), 1], ['Total das retenções', totalRet ? brl(totalRet) : '-', 1], ['Valor líquido da NFS-e', brl(vLiq), 1]], { fundo: '#f6f8fb' });

  // ── Informações complementares
  faixa('INFORMAÇÕES COMPLEMENTARES');
  linha([['', infoCompl]], { minH: 40 });

  // ── Rodapé
  linha([['Data da cientificação', '', 1], ['Identificação e assinatura', '', 1.4], ['Nº NFS-e / chave', `${campo(xml, 'nNFSe')}\n${chave}`, 1.6]], { minH: 44 });
  doc.font('Helvetica-Oblique').fontSize(6.5).fillColor('#666').text('Documento gerado pelo Orbitalis a partir do XML da NFS-e autorizada.', L, y + 4, { width: W, align: 'right' });

  if (homolog || opts.cancelada) {
    const { start, count } = doc.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      doc.switchToPage(i);
      doc.save().rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] }).fillColor('#b91c1c').opacity(0.12).font('Helvetica-Bold').fontSize(54);
      doc.text(opts.cancelada ? 'CANCELADA' : 'SEM VALIDADE JURÍDICA', 0, doc.page.height / 2 - 30, { width: doc.page.width, align: 'center', lineBreak: false });
      doc.restore();
    }
  }
  doc.end();
  return fim;
}
