import PDFDocument = require('pdfkit');
import QRCode = require('qrcode');

// DANFE simplificado, gerado do próprio XML autorizado (nfeProc). Vale como visualização; o documento fiscal é o XML.
const bloco = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
const blocos = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const desesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const campo = (xml: string, tag: string) => desesc((bloco(xml, tag) || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim());
const n2 = (v: string) => (v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00');
const n4 = (v: string) => (v ? Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 4 }) : '');
const doc = (d: string) => (d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d);
const chaveFmt = (c: string) => c.replace(/(\d{4})(?=\d)/g, '$1 ');
const dataHora = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }); };
const ender = (b: string) => [campo(b, 'xLgr'), campo(b, 'nro'), campo(b, 'xCpl'), campo(b, 'xBairro'), `${campo(b, 'xMun')}/${campo(b, 'UF')}`, campo(b, 'CEP')].filter((x) => x && x !== '/').join(', ');
const FORMA: Record<string, string> = { '01': 'Dinheiro', '02': 'Cheque', '03': 'Cartão de crédito', '04': 'Cartão de débito', '05': 'Crédito loja', '15': 'Boleto', '17': 'PIX', '90': 'Sem pagamento', '99': 'Outros' };

export async function gerarDanfe(xml: string, opc: { cancelada?: boolean; ambiente?: string } = {}): Promise<Buffer> {
  const inf = bloco(xml, 'infNFe');
  const ide = bloco(inf, 'ide'), emit = bloco(inf, 'emit'), dest = bloco(inf, 'dest'), total = bloco(bloco(inf, 'total'), 'ICMSTot');
  const chave = (xml.match(/<infNFe[^>]*Id="NFe(\d{44})"/)?.[1]) ?? campo(xml, 'chNFe');
  const prot = bloco(xml, 'infProt');
  const modelo = campo(ide, 'mod');
  const nfce = modelo === '65';
  const qr = campo(xml, 'qrCode');
  const homolog = campo(ide, 'tpAmb') === '2' || opc.ambiente === 'restrita';

  const pdf = new PDFDocument({ size: 'A4', margin: 28, info: { Title: `${nfce ? 'DANFCE' : 'DANFE'} ${chave}` } });
  const partes: Buffer[] = [];
  pdf.on('data', (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((res) => pdf.on('end', () => res(Buffer.concat(partes))));

  const L = 28, W = 595.28 - 56;
  const caixa = (x: number, y: number, w: number, h: number, rotulo: string, valor: string, o: { bold?: boolean; size?: number } = {}) => {
    pdf.rect(x, y, w, h).lineWidth(0.5).stroke('#666');
    pdf.fillColor('#555').font('Helvetica').fontSize(6).text(rotulo.toUpperCase(), x + 3, y + 2, { width: w - 6, lineBreak: false });
    pdf.fillColor('#000').font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size ?? 8).text(valor, x + 3, y + 11, { width: w - 6, height: h - 12, ellipsis: true });
  };

  let y = 28;
  pdf.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(nfce ? 'DANFE NFC-e — Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica' : 'DANFE — Documento Auxiliar da Nota Fiscal Eletrônica', L, y, { width: W });
  y += nfce ? 32 : 20;
  caixa(L, y, W * 0.62, 52, 'Emitente', `${campo(emit, 'xNome')}\n${ender(bloco(emit, 'enderEmit'))}\nCNPJ ${doc(campo(emit, 'CNPJ'))}  ·  IE ${campo(emit, 'IE')}`, { bold: false });
  caixa(L + W * 0.62, y, W * 0.38, 52, `${nfce ? 'NFC-e' : 'NF-e'} nº / série`, `Nº ${campo(ide, 'nNF')}   Série ${campo(ide, 'serie')}\nEmissão: ${dataHora(campo(ide, 'dhEmi'))}\n${campo(ide, 'tpNF') === '0' ? 'Entrada' : 'Saída'}`, { bold: true });
  y += 52;
  caixa(L, y, W, 24, 'Chave de acesso', chaveFmt(chave), { bold: true, size: 9 });
  y += 24;
  caixa(L, y, W * 0.6, 24, 'Protocolo de autorização', prot ? `${campo(prot, 'nProt')} — ${dataHora(campo(prot, 'dhRecbto'))}` : 'sem protocolo');
  caixa(L + W * 0.6, y, W * 0.4, 24, 'Natureza da operação', campo(ide, 'natOp'));
  y += 24;
  if (dest) {
    y += 6;
    caixa(L, y, W * 0.6, 36, 'Destinatário', `${campo(dest, 'xNome')}\n${ender(bloco(dest, 'enderDest'))}`);
    caixa(L + W * 0.6, y, W * 0.4, 36, 'CNPJ / CPF', doc(campo(dest, 'CNPJ') || campo(dest, 'CPF')));
    y += 36;
  }

  // Itens
  y += 8;
  const cols: [string, number, 'left' | 'right'][] = [['Cód.', 0.12, 'left'], ['Descrição', 0.34, 'left'], ['NCM', 0.1, 'left'], ['CFOP', 0.06, 'left'], ['Un', 0.05, 'left'], ['Qtd', 0.1, 'right'], ['V. unit.', 0.11, 'right'], ['V. total', 0.12, 'right']];
  const linha = (vals: string[], bold: boolean) => {
    let x = L;
    const alt = bold ? 14 : 13;
    cols.forEach(([, f, al], i) => { pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7).fillColor('#000').text(vals[i], x + 2, y + 3, { width: W * f - 4, align: al, lineBreak: false, ellipsis: true }); x += W * f; });
    pdf.moveTo(L, y + alt).lineTo(L + W, y + alt).lineWidth(bold ? 0.8 : 0.3).stroke('#888');
    y += alt;
  };
  linha(cols.map((c) => c[0]), true);
  for (const det of blocos(inf, 'det')) {
    const p = bloco(det, 'prod');
    if (y > 760) { pdf.addPage(); y = 28; linha(cols.map((c) => c[0]), true); }
    linha([campo(p, 'cProd'), campo(p, 'xProd'), campo(p, 'NCM'), campo(p, 'CFOP'), campo(p, 'uCom'), n4(campo(p, 'qCom')), n2(campo(p, 'vUnCom')), n2(campo(p, 'vProd'))], false);
  }

  // Totais
  if (y > 700) { pdf.addPage(); y = 28; }
  y += 10;
  const tot: [string, string][] = [['Produtos', campo(total, 'vProd')], ['Desconto', campo(total, 'vDesc')], ['Frete', campo(total, 'vFrete')], ['Outras despesas', campo(total, 'vOutro')], ['Valor total da nota', campo(total, 'vNF')]];
  tot.forEach(([r, v], i) => caixa(L + (W / 5) * i, y, W / 5, 24, r, `R$ ${n2(v)}`, { bold: i === 4 }));
  y += 24;
  const pags = blocos(inf, 'detPag').map((p) => `${FORMA[campo(p, 'tPag')] ?? campo(p, 'tPag')}: R$ ${n2(campo(p, 'vPag'))}`).join('  ·  ');
  if (pags) { y += 6; caixa(L, y, W, 24, 'Pagamento', pags); y += 24; }
  const compl = campo(bloco(inf, 'infAdic'), 'infCpl');
  if (compl) { y += 6; caixa(L, y, W, 60, 'Informações complementares', compl, { size: 7 }); y += 60; }
  if (qr) {
    y += 8;
    const png = await QRCode.toBuffer(qr, { margin: 1, width: 110 });
    pdf.image(png, L, y, { width: 90 });
    pdf.font('Helvetica').fontSize(7).fillColor('#444').text('Consulte pela chave de acesso ou pelo QR Code no portal da SEFAZ.', L + 100, y + 4, { width: 300 });
  }
  if (homolog || opc.cancelada) {
    pdf.save().rotate(-35, { origin: [300, 420] }).font('Helvetica-Bold').fontSize(opc.cancelada ? 70 : 38).fillColor('#cc0000').opacity(0.18)
      .text(opc.cancelada ? 'CANCELADA' : 'SEM VALOR FISCAL — HOMOLOGAÇÃO', 40, 400, { width: 520, align: 'center' }).restore();
  }
  pdf.end();
  return fim;
}
