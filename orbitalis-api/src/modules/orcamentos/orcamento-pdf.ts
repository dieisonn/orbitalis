import PDFDocument = require('pdfkit');
import { calcularTotais } from './orcamento-totais';

export interface EmpresaPdf {
  nome: string; fantasia?: string | null; cnpj?: string | null; telefone?: string | null; email?: string | null;
  site?: string | null; endereco?: string | null; cidade?: string | null; uf?: string | null;
}

type Num = number | string | { toString(): string };
export interface OrcamentoPdfDados {
  numero: number; titulo: string; status: string; criadoEm: Date; validadeDias: number; observacoes?: string | null; formaPagamento?: string | null;
  descontoTipo?: string; desconto?: Num; frete?: Num;
  cliente: { razaoSocial: string; nomeFantasia?: string | null; documento?: string | null; endereco?: string | null; telefone?: string | null };
  criadoPor?: { nome?: string | null; email?: string | null } | null;
  itens: { descricao: string; quantidade: Num; unidade: string; precoUnitario: Num }[];
  parcelas?: { numero: number; vencimento: Date; valor: Num }[];
}

const brl = (v: Num) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const qtd = (v: Num) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const dia = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const diaUtc = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const doc14 = (d?: string | null) => {
  const x = (d ?? '').replace(/\D/g, '');
  return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : x.length === 11 ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : (d ?? '');
};

const COR = '#1f2937';
const CINZA = '#6b7280';
const LINHA = '#d1d5db';

/** Proposta comercial em PDF (arquivo para enviar por e-mail/WhatsApp), com logo e dados da empresa. */
export function gerarOrcamentoPdf(o: OrcamentoPdfDados, emp: EmpresaPdf, logo: Buffer | null): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Proposta ORC-${String(o.numero).padStart(4, '0')}`, Author: emp.fantasia || emp.nome } });
    const partes: Buffer[] = [];
    pdf.on('data', (b: Buffer) => partes.push(b));
    pdf.on('end', () => resolve(Buffer.concat(partes)));
    pdf.on('error', reject);

    const L = 40, R = 555, W = R - L;
    const t = calcularTotais(o.itens, o.descontoTipo, o.desconto ?? 0, o.frete ?? 0);
    const validade = new Date(o.criadoEm.getTime() + o.validadeDias * 86_400_000);
    const garantir = (h: number) => { if (pdf.y + h > 780) pdf.addPage(); };
    const rotulo = (txt: string) => { pdf.font('Helvetica-Bold').fontSize(7.5).fillColor(CINZA).text(txt.toUpperCase(), L, pdf.y, { characterSpacing: 0.8 }); pdf.moveDown(0.3); };

    // Cabeçalho: logo + dados da empresa | número da proposta
    const topo = 40;
    let xTexto = L;
    if (logo) {
      try { pdf.image(logo, L, topo, { fit: [110, 56] }); xTexto = L + 125; } catch { /* logo inválido: segue só com o nome */ }
    }
    pdf.font('Helvetica-Bold').fontSize(12).fillColor(COR).text(emp.fantasia || emp.nome, xTexto, topo, { width: 250 });
    pdf.font('Helvetica').fontSize(8).fillColor(CINZA);
    const linhas = [emp.cnpj ? `CNPJ ${doc14(emp.cnpj)}` : '', emp.endereco ?? '', [emp.cidade, emp.uf].filter(Boolean).join('/'), [emp.telefone, emp.email].filter(Boolean).join('  ·  '), emp.site ?? ''].filter(Boolean);
    for (const l of linhas) pdf.text(l, xTexto, undefined, { width: 250 });
    pdf.font('Helvetica-Bold').fontSize(8).fillColor(CINZA).text('PROPOSTA COMERCIAL', 380, topo, { width: R - 380, align: 'right', characterSpacing: 0.8 });
    pdf.font('Helvetica-Bold').fontSize(20).fillColor(COR).text(`ORC-${String(o.numero).padStart(4, '0')}`, 380, topo + 12, { width: R - 380, align: 'right' });
    pdf.font('Helvetica').fontSize(8).fillColor(CINZA).text(`Emitida em ${dia(o.criadoEm)}`, 380, topo + 38, { width: R - 380, align: 'right' });
    pdf.y = Math.max(pdf.y, topo + 66) + 10;
    pdf.moveTo(L, pdf.y).lineTo(R, pdf.y).lineWidth(0.5).strokeColor(LINHA).stroke();
    pdf.moveDown(0.8);

    // Cliente e proposta
    const y0 = pdf.y;
    rotulo('Cliente');
    pdf.font('Helvetica-Bold').fontSize(10).fillColor(COR).text(o.cliente.razaoSocial, L, pdf.y, { width: 250 });
    pdf.font('Helvetica').fontSize(8.5).fillColor(CINZA);
    if (o.cliente.nomeFantasia && o.cliente.nomeFantasia !== o.cliente.razaoSocial) pdf.text(o.cliente.nomeFantasia, { width: 250 });
    if (o.cliente.documento) pdf.text(doc14(o.cliente.documento), { width: 250 });
    if (o.cliente.endereco) pdf.text(o.cliente.endereco, { width: 250 });
    if (o.cliente.telefone) pdf.text(o.cliente.telefone, { width: 250 });
    const yFimCliente = pdf.y;
    pdf.y = y0;
    pdf.font('Helvetica-Bold').fontSize(7.5).fillColor(CINZA).text('PROPOSTA', 320, y0, { characterSpacing: 0.8 });
    pdf.font('Helvetica-Bold').fontSize(10).fillColor(COR).text(o.titulo, 320, y0 + 12, { width: R - 320 });
    pdf.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(`Válida até ${dia(validade)}`, 320, undefined, { width: R - 320 });
    if (o.criadoPor?.nome) pdf.text(`Elaborado por ${o.criadoPor.nome}`, 320, undefined, { width: R - 320 });
    pdf.y = Math.max(yFimCliente, pdf.y) + 16;

    // Itens
    const colQtd = 330, colUn = 410, colTot = 485;
    const cabecalho = () => {
      const y = pdf.y;
      pdf.rect(L, y - 3, W, 18).fill('#f3f4f6');
      pdf.font('Helvetica-Bold').fontSize(7.5).fillColor(CINZA);
      pdf.text('#', L + 6, y + 2); pdf.text('DESCRIÇÃO', L + 24, y + 2);
      pdf.text('QTD', colQtd, y + 2, { width: 70, align: 'right' }); pdf.text('UNIT.', colUn, y + 2, { width: 70, align: 'right' }); pdf.text('TOTAL', colTot, y + 2, { width: R - colTot - 6, align: 'right' });
      pdf.y = y + 20;
    };
    cabecalho();
    o.itens.forEach((it, i) => {
      const altura = pdf.font('Helvetica').fontSize(9).heightOfString(it.descricao, { width: colQtd - L - 40 });
      garantir(altura + 12);
      if (pdf.y < 60) cabecalho();
      const y = pdf.y;
      pdf.font('Helvetica').fontSize(8).fillColor(CINZA).text(String(i + 1), L + 6, y);
      pdf.font('Helvetica').fontSize(9).fillColor(COR).text(it.descricao, L + 24, y, { width: colQtd - L - 40 });
      pdf.text(`${qtd(it.quantidade)} ${it.unidade}`, colQtd, y, { width: 70, align: 'right' });
      pdf.text(brl(it.precoUnitario), colUn, y, { width: 70, align: 'right' });
      const linhaTotal = Math.round((Number(it.quantidade) * Number(it.precoUnitario) + Number.EPSILON) * 100) / 100;
      pdf.font('Helvetica-Bold').text(brl(linhaTotal), colTot, y, { width: R - colTot - 6, align: 'right' });
      pdf.y = y + Math.max(altura, 11) + 7;
      pdf.moveTo(L, pdf.y - 3).lineTo(R, pdf.y - 3).lineWidth(0.3).strokeColor('#e5e7eb').stroke();
    });

    // Totais
    garantir(80);
    pdf.moveDown(0.4);
    const linhaTot = (nome: string, valor: string, forte = false, cor = COR) => {
      const y = pdf.y;
      pdf.font(forte ? 'Helvetica-Bold' : 'Helvetica').fontSize(forte ? 13 : 9).fillColor(forte ? COR : CINZA).text(nome, 330, y, { width: 100, align: 'right' });
      pdf.font(forte ? 'Helvetica-Bold' : 'Helvetica').fontSize(forte ? 13 : 9).fillColor(cor).text(valor, 435, y, { width: R - 435, align: 'right' });
      pdf.y = y + (forte ? 20 : 14);
    };
    if (t.descontoValor > 0 || t.frete > 0) linhaTot('Subtotal', brl(t.subtotal));
    if (t.descontoValor > 0) linhaTot(`Desconto${o.descontoTipo === 'percentual' ? ` (${Number(o.desconto)}%)` : ''}`, `− ${brl(t.descontoValor)}`, false, '#b91c1c');
    if (t.frete > 0) linhaTot('Frete / despesas', brl(t.frete));
    linhaTot('Total', brl(t.total), true);

    // Pagamento
    if (o.formaPagamento || o.parcelas?.length) {
      garantir(60 + (o.parcelas?.length ?? 0) * 13);
      pdf.moveDown(0.8);
      rotulo('Pagamento');
      if (o.formaPagamento) pdf.font('Helvetica').fontSize(9).fillColor(COR).text(o.formaPagamento, L, pdf.y);
      for (const p of o.parcelas ?? []) {
        pdf.font('Helvetica').fontSize(8.5).fillColor(CINZA).text(`${p.numero}ª parcela · ${diaUtc(p.vencimento)} · ${brl(p.valor)}`, L, pdf.y);
      }
    }

    // Observações
    if (o.observacoes?.trim()) {
      garantir(60);
      pdf.moveDown(0.8);
      rotulo('Observações');
      pdf.font('Helvetica').fontSize(9).fillColor(COR).text(o.observacoes.trim(), L, pdf.y, { width: W });
    }

    // Assinaturas
    garantir(90);
    pdf.moveDown(2.5);
    const ys = pdf.y + 24;
    pdf.moveTo(L, ys).lineTo(L + 220, ys).lineWidth(0.5).strokeColor(COR).stroke();
    pdf.moveTo(R - 220, ys).lineTo(R, ys).stroke();
    pdf.font('Helvetica').fontSize(8).fillColor(CINZA);
    pdf.text(emp.fantasia || emp.nome, L, ys + 4, { width: 220, align: 'center' });
    pdf.text(o.cliente.razaoSocial, R - 220, ys + 4, { width: 220, align: 'center' });

    pdf.end();
  });
}
