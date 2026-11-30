import PDFDocument = require('pdfkit');
import { calcularTotais } from './orcamento-totais';

export interface EmpresaPdf {
  nome: string; fantasia?: string | null; cnpj?: string | null; telefone?: string | null; email?: string | null;
  site?: string | null; endereco?: string | null; cidade?: string | null; uf?: string | null;
  /** Texto padrão de observações da empresa (diferenciais, avisos), impresso em toda proposta */
  observacoesPadrao?: string | null;
}

type Num = number | string | { toString(): string };
export interface OrcamentoPdfDados {
  numero: number; titulo: string; status: string; criadoEm: Date; validadeDias: number; observacoes?: string | null; formaPagamento?: string | null;
  descontoTipo?: string; desconto?: Num; frete?: Num;
  cliente: { razaoSocial: string; nomeFantasia?: string | null; documento?: string | null; endereco?: string | null; telefone?: string | null; celular?: string | null; email?: string | null; cidade?: string | null; uf?: string | null };
  criadoPor?: { nome?: string | null; email?: string | null } | null;
  itens: { descricao: string; quantidade: Num; unidade: string; precoUnitario: Num; categoria?: string | null; codigo?: string | null }[];
  parcelas?: { numero: number; vencimento: Date; valor: Num }[];
}

const num2 = (v: Num) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brl = (v: Num) => `R$ ${num2(v)}`;
const qtd = (v: Num) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const dia = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const diaUtc = (d: Date) => d.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
const doc14 = (d?: string | null) => {
  const x = (d ?? '').replace(/\D/g, '');
  return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : x.length === 11 ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : (d ?? '');
};
const fone = (t?: string | null) => {
  const x = (t ?? '').replace(/\D/g, '');
  return x.length === 11 ? x.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1)$2-$3') : x.length === 10 ? x.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1)$2-$3') : (t ?? '');
};
const linhaTotal = (it: { quantidade: Num; precoUnitario: Num }) => Math.round((Number(it.quantidade) * Number(it.precoUnitario) + Number.EPSILON) * 100) / 100;

const COR = '#111827';
const CINZA = '#4b5563';
const BORDA = '#cfd2d7';
const FUNDO = '#e9eaec';

/**
 * Proposta comercial em PDF (para enviar por e-mail/WhatsApp): cabeçalho com logo e dados da empresa,
 * dados do cliente, serviços e produtos em tabelas separadas, pagamento, observações e assinatura.
 */
export function gerarOrcamentoPdf(o: OrcamentoPdfDados, emp: EmpresaPdf, logo: Buffer | null): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const numeroTxt = String(o.numero).padStart(4, '0');
    const nomeEmpresa = emp.fantasia || emp.nome;
    const pdf = new PDFDocument({ size: 'A4', margin: 30, bufferPages: true, info: { Title: `Proposta ORC-${numeroTxt}`, Author: nomeEmpresa } });
    const partes: Buffer[] = [];
    pdf.on('data', (b: Buffer) => partes.push(b));
    pdf.on('end', () => resolve(Buffer.concat(partes)));
    pdf.on('error', reject);

    const L = 30, R = 565, W = R - L, FIM = 785;
    const t = calcularTotais(o.itens, o.descontoTipo, o.desconto ?? 0, o.frete ?? 0);
    const validade = new Date(o.criadoEm.getTime() + o.validadeDias * 86_400_000);
    const garantir = (h: number) => { if (pdf.y + h > FIM) { pdf.addPage(); pdf.y = 30; return true; } return false; };
    const medir = (txt: string, w: number, fonte = 'Helvetica', tam = 8.5) => pdf.font(fonte).fontSize(tam).heightOfString(txt || ' ', { width: w });

    /** Faixa cinza de título de seção */
    const faixa = (titulo: string, direita?: string) => {
      garantir(40);
      const y = pdf.y;
      pdf.rect(L, y, W, 17).fillAndStroke(FUNDO, BORDA);
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(COR).text(titulo, L + 5, y + 4.5, { width: W - 10, lineBreak: false });
      if (direita) pdf.text(direita, L + 5, y + 4.5, { width: W - 10, align: 'right', lineBreak: false });
      pdf.y = y + 17;
    };

    // ── Cabeçalho: logo + empresa | contato ───────────────────────────────
    const topo = 30;
    pdf.rect(L, topo, W, 76).lineWidth(0.7).strokeColor(BORDA).stroke();
    let xTexto = L + 10;
    if (logo) {
      try { pdf.image(logo, L + 8, topo + 8, { fit: [90, 60], align: 'center', valign: 'center' }); xTexto = L + 108; } catch { /* logo inválido: segue só com o nome */ }
    }
    pdf.font('Helvetica-Bold').fontSize(11.5).fillColor(COR).text(emp.nome.toUpperCase(), xTexto, topo + 9, { width: 255 });
    pdf.font('Helvetica').fontSize(8).fillColor(CINZA);
    const cidadeUf = [emp.cidade, emp.uf].filter(Boolean).join('/');
    for (const l of [emp.cnpj ? `CNPJ: ${doc14(emp.cnpj)}` : '', emp.endereco ?? '', cidadeUf].filter(Boolean)) pdf.text(l, xTexto, undefined, { width: 255 });
    const xDir = 380, wDir = R - 8 - xDir;
    pdf.font('Helvetica-Bold').fontSize(8).fillColor(COR);
    let yDir = topo + 9;
    for (const l of [emp.telefone, emp.email, emp.site].filter(Boolean) as string[]) { pdf.text(l, xDir, yDir, { width: wDir, align: 'right' }); yDir += 11; }
    if (o.criadoPor?.nome) {
      pdf.font('Helvetica').fillColor(CINZA).text(`Vendedor: ${o.criadoPor.nome}`, xDir, yDir + 2, { width: wDir, align: 'right' });
    }
    pdf.y = topo + 76 + 8;

    // ── Título da proposta ────────────────────────────────────────────────
    const yT = pdf.y;
    pdf.rect(L, yT, W, 20).fillAndStroke(FUNDO, BORDA);
    pdf.font('Helvetica-Bold').fontSize(11).fillColor(COR);
    pdf.text(`ORÇAMENTO Nº ${o.numero}`, L, yT + 5.5, { width: W, align: 'center', lineBreak: false });
    pdf.fontSize(10).text(dia(o.criadoEm), L + 5, yT + 5.5, { width: W - 10, align: 'right', lineBreak: false });
    pdf.y = yT + 20 + 8;

    pdf.font('Helvetica').fontSize(8.5).fillColor(COR).text(
      `Segue proposta da ${nomeEmpresa}, elaborada com base em sua solicitação. Ficamos à disposição para dúvidas ou ajustes.`, L + 2, pdf.y, { width: W - 4 });
    pdf.moveDown(0.6);
    if (o.titulo?.trim()) { pdf.font('Helvetica-Bold').fontSize(9).text(o.titulo.trim(), L + 2, pdf.y, { width: W - 4 }); pdf.moveDown(0.5); }

    // ── Validade ─────────────────────────────────────────────────────────
    {
      const y = pdf.y;
      pdf.rect(L, y, W, 17).fillAndStroke(FUNDO, BORDA);
      pdf.font('Helvetica-Bold').fontSize(9).fillColor(COR).text(`VALIDADE DA PROPOSTA: ${o.validadeDias} ${o.validadeDias === 1 ? 'DIA' : 'DIAS'}`, L + 5, y + 4.5, { width: W / 2 - 10, lineBreak: false });
      pdf.text(`VÁLIDA ATÉ: ${dia(validade)}`, L + W / 2 + 5, y + 4.5, { width: W / 2 - 10, lineBreak: false });
      pdf.y = y + 17 + 8;
    }

    // ── Dados do cliente ─────────────────────────────────────────────────
    faixa('DADOS DO CLIENTE');
    {
      const c = o.cliente;
      const meio = L + W * 0.62;
      const campos: [string, string, string, string][] = [
        ['Cliente:', c.razaoSocial, 'CNPJ/CPF:', doc14(c.documento)],
        ['Endereço:', c.endereco ?? '', 'Cidade/UF:', [c.cidade, c.uf].filter(Boolean).join('/')],
        ['Telefone:', fone(c.celular || c.telefone), 'E-mail:', c.email ?? ''],
      ];
      for (const [r1, v1, r2, v2] of campos) {
        const h = Math.max(20, medir(v1, meio - L - 70) + 10, medir(v2, R - meio - 75) + 10);
        garantir(h);
        const y = pdf.y;
        pdf.rect(L, y, W, h).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.moveTo(meio, y).lineTo(meio, y + h).stroke();
        pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COR).text(r1, L + 5, y + 6, { width: 60, lineBreak: false });
        pdf.font('Helvetica').text(v1, L + 66, y + 6, { width: meio - L - 70 });
        pdf.font('Helvetica-Bold').text(r2, meio + 5, y + 6, { width: 65, lineBreak: false });
        pdf.font('Helvetica').text(v2, meio + 72, y + 6, { width: R - meio - 76 });
        pdf.y = y + h;
      }
    }
    pdf.y += 8;

    // ── Tabelas de serviços e produtos ───────────────────────────────────
    const colCod = L + 34, colNome = L + 124, colQtd = L + 345, colUn = L + 405, colSub = L + 470;
    const tabela = (titulo: string, itens: OrcamentoPdfDados['itens']) => {
      if (!itens.length) return;
      faixa(titulo);
      const cabecalho = () => {
        const y = pdf.y;
        pdf.rect(L, y, W, 17).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.font('Helvetica-Bold').fontSize(8).fillColor(COR);
        pdf.text('ITEM', L + 4, y + 5, { width: 30, lineBreak: false });
        pdf.text('CÓDIGO', colCod + 4, y + 5, { width: 85, lineBreak: false });
        pdf.text('NOME', colNome + 4, y + 5, { width: 200, lineBreak: false });
        pdf.text('QTD.', colQtd, y + 5, { width: 55, align: 'right', lineBreak: false });
        pdf.text('VR. UNIT.', colUn, y + 5, { width: 60, align: 'right', lineBreak: false });
        pdf.text('SUBTOTAL', colSub, y + 5, { width: R - colSub - 6, align: 'right', lineBreak: false });
        pdf.y = y + 17;
      };
      cabecalho();
      let somaQtd = 0, somaTotal = 0;
      itens.forEach((it, i) => {
        const wNome = colQtd - colNome - 10;
        const h = Math.max(20, medir(it.descricao, wNome) + 10, medir(it.codigo ?? '', 84) + 10);
        if (garantir(h + 2)) cabecalho();
        const y = pdf.y;
        pdf.rect(L, y, W, h).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.font('Helvetica').fontSize(8.5).fillColor(COR);
        pdf.text(String(i + 1), L + 4, y + 6, { width: 28, lineBreak: false });
        pdf.text(it.codigo ?? '', colCod + 4, y + 6, { width: 84 });
        pdf.text(it.descricao, colNome + 4, y + 6, { width: wNome });
        pdf.text(qtd(it.quantidade), colQtd, y + 6, { width: 55, align: 'right', lineBreak: false });
        pdf.text(num2(it.precoUnitario), colUn, y + 6, { width: 60, align: 'right', lineBreak: false });
        pdf.text(num2(linhaTotal(it)), colSub, y + 6, { width: R - colSub - 6, align: 'right', lineBreak: false });
        pdf.y = y + h;
        somaQtd += Number(it.quantidade); somaTotal += linhaTotal(it);
      });
      garantir(22);
      const y = pdf.y;
      pdf.rect(L, y, W, 18).fillAndStroke(FUNDO, BORDA);
      pdf.font('Helvetica-Bold').fontSize(8.5).fillColor(COR);
      pdf.text('TOTAL', L + 4, y + 5.5, { width: 60, lineBreak: false });
      pdf.text(qtd(somaQtd), colQtd, y + 5.5, { width: 55, align: 'right', lineBreak: false });
      pdf.text(num2(somaTotal), colSub, y + 5.5, { width: R - colSub - 6, align: 'right', lineBreak: false });
      pdf.y = y + 18 + 8;
    };
    tabela('SERVIÇOS', o.itens.filter((i) => i.categoria !== 'peca'));
    tabela('PRODUTOS', o.itens.filter((i) => i.categoria === 'peca'));

    // ── Totais ───────────────────────────────────────────────────────────
    {
      const servicos = o.itens.filter((i) => i.categoria !== 'peca').reduce((s, i) => s + linhaTotal(i), 0);
      const produtos = o.itens.filter((i) => i.categoria === 'peca').reduce((s, i) => s + linhaTotal(i), 0);
      const linhas: [string, string, boolean][] = [];
      if (servicos > 0 && produtos > 0) { linhas.push(['SERVIÇOS:', num2(servicos), false]); linhas.push(['PRODUTOS:', num2(produtos), false]); }
      else if (produtos > 0) linhas.push(['PRODUTOS:', num2(produtos), false]);
      else if (servicos > 0) linhas.push(['SERVIÇOS:', num2(servicos), false]);
      if (t.descontoValor > 0) linhas.push([`DESCONTO${o.descontoTipo === 'percentual' ? ` (${Number(o.desconto)}%)` : ''}:`, `- ${num2(t.descontoValor)}`, false]);
      if (t.frete > 0) linhas.push(['FRETE / DESPESAS:', num2(t.frete), false]);
      linhas.push(['TOTAL:', brl(t.total), true]);
      garantir(linhas.length * 17 + 6);
      for (const [nome, valor, forte] of linhas) {
        const y = pdf.y;
        pdf.rect(L, y, W, 17).fillAndStroke(FUNDO, BORDA);
        pdf.font('Helvetica-Bold').fontSize(forte ? 10 : 8.5).fillColor(COR).text(`${nome} ${valor}`, L, y + (forte ? 4 : 4.5), { width: W - 6, align: 'right', lineBreak: false });
        pdf.y = y + 17;
      }
      pdf.y += 10;
    }

    // ── Dados do pagamento ───────────────────────────────────────────────
    if (o.formaPagamento || o.parcelas?.length) {
      garantir(70 + (o.parcelas?.length ?? 0) * 18);
      faixa('DADOS DO PAGAMENTO');
      const cols = [L + 5, L + 130, L + 215, L + 395];
      const y0 = pdf.y;
      pdf.rect(L, y0, W, 18).lineWidth(0.7).strokeColor(BORDA).stroke();
      pdf.font('Helvetica-Bold').fontSize(8).fillColor(COR);
      ['VENCIMENTO', 'VALOR', 'FORMA DE PAGAMENTO', 'OBSERVAÇÃO'].forEach((h, i) => pdf.text(h, cols[i], y0 + 5.5, { lineBreak: false }));
      pdf.y = y0 + 18;
      const linhas = o.parcelas?.length
        ? o.parcelas.map((p) => [diaUtc(p.vencimento), num2(p.valor), o.formaPagamento ?? '', o.parcelas!.length > 1 ? `Parcela ${p.numero}/${o.parcelas!.length}` : ''])
        : [['', num2(t.total), o.formaPagamento ?? '', '']];
      for (const l of linhas) {
        const y = pdf.y;
        pdf.rect(L, y, W, 18).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.font('Helvetica').fontSize(8.5).fillColor(COR);
        l.forEach((v, i) => pdf.text(v, cols[i], y + 5.5, { width: (cols[i + 1] ?? R) - cols[i] - 6, lineBreak: false }));
        pdf.y = y + 18;
      }
      pdf.y += 10;
    }

    // ── Observações (da proposta + padrão da empresa) ────────────────────
    const obs = [o.observacoes?.trim(), emp.observacoesPadrao?.trim()].filter(Boolean).join('\n\n');
    if (obs) {
      garantir(60);
      faixa('OBSERVAÇÕES');
      pdf.y += 4;
      // quebra por parágrafo para permitir quebra de página no meio de textos longos
      for (const linha of obs.split('\n')) {
        const h = medir(linha, W - 8) + 1;
        garantir(h);
        pdf.font('Helvetica').fontSize(8.5).fillColor(COR).text(linha || ' ', L + 4, pdf.y, { width: W - 8 });
      }
      pdf.y += 10;
    }

    // ── Assinatura do cliente ────────────────────────────────────────────
    garantir(80);
    pdf.y += 6;
    const ya = pdf.y;
    pdf.rect(L, ya, W, 64).lineWidth(0.9).strokeColor(COR).stroke();
    pdf.moveTo(L + 120, ya + 38).lineTo(R - 120, ya + 38).lineWidth(0.6).stroke();
    pdf.font('Helvetica').fontSize(8.5).fillColor(COR).text('Assinatura do cliente', L, ya + 42, { width: W, align: 'center' });
    pdf.y = ya + 64;

    // Rodapé em todas as páginas
    const { start, count } = pdf.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      pdf.switchToPage(i);
      pdf.font('Helvetica-Oblique').fontSize(7.5).fillColor(CINZA).text(
        `Orçamento emitido no Orbitalis – www.orbitalis.com.br${count > 1 ? `  ·  Página ${i + 1}/${count}` : ''}`, L, 800, { width: W, align: 'right', lineBreak: false });
    }
    pdf.end();
  });
}
