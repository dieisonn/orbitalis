import PDFDocument = require('pdfkit');
import { calcularTotais } from './orcamento-totais';
import { IMPRESSAO_PADRAO, OpcoesImpressao } from './orcamento-impressao';

export interface EmpresaPdf {
  nome: string; fantasia?: string | null; cnpj?: string | null; telefone?: string | null; email?: string | null;
  site?: string | null; endereco?: string | null; cidade?: string | null; uf?: string | null;
}

type Num = number | string | { toString(): string };
export interface OrcamentoPdfDados {
  numero: number; titulo: string; introducao?: string | null; status: string; criadoEm: Date; validadeDias: number; observacoes?: string | null; formaPagamento?: string | null;
  descontoTipo?: string; desconto?: Num; frete?: Num;
  cliente: { razaoSocial: string; nomeFantasia?: string | null; documento?: string | null; endereco?: string | null; telefone?: string | null; celular?: string | null; email?: string | null; cidade?: string | null; uf?: string | null };
  criadoPor?: { nome?: string | null; email?: string | null } | null;
  itens: { descricao: string; quantidade: Num; unidade: string; precoUnitario: Num; categoria?: string | null; codigo?: string | null; detalhe?: string | null; ncm?: string | null; observacao?: string | null }[];
  anexos?: { nome: string; imagem: Buffer | null }[];
  parcelas?: { numero: number; vencimento: Date | null; valor: Num }[];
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
export function gerarOrcamentoPdf(o: OrcamentoPdfDados, emp: EmpresaPdf, logo: Buffer | null, op: OpcoesImpressao = IMPRESSAO_PADRAO): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const numeroTxt = String(o.numero).padStart(4, '0');
    const nomeEmpresa = emp.fantasia || emp.nome;
    const pdf = new PDFDocument({ size: 'A4', margin: 30, bufferPages: true, info: { Title: `Proposta ORC-${numeroTxt}`, Author: nomeEmpresa } });
    const partes: Buffer[] = [];
    pdf.on('data', (b: Buffer) => partes.push(b));
    pdf.on('end', () => resolve(Buffer.concat(partes)));
    pdf.on('error', reject);

    const L = 30, R = 565, W = R - L, FIM = 785
    const FS = op.fonte === 'pequena' ? 7.5 : op.fonte === 'grande' ? 9.5 : 8.5;   // tamanho do texto corrente;
    const t = calcularTotais(o.itens, o.descontoTipo, o.desconto ?? 0, o.frete ?? 0);
    const validade = new Date(o.criadoEm.getTime() + o.validadeDias * 86_400_000);
    const garantir = (h: number) => { if (pdf.y + h > FIM) { pdf.addPage(); pdf.y = 30; return true; } return false; };
    const medir = (txt: string, w: number, fonte = 'Helvetica', tam = FS) => pdf.font(fonte).fontSize(tam).heightOfString(txt || ' ', { width: w });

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
    if (op.vendedor && o.criadoPor?.nome) {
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

    // Introdução do orçamento (texto padrão da empresa, editável em cada proposta); sem texto salvo, usa uma frase neutra
    const intro = o.introducao == null ? `Segue proposta da ${nomeEmpresa}, elaborada com base em sua solicitação. Ficamos à disposição para dúvidas ou ajustes.` : o.introducao.trim();
    if (intro) { pdf.font('Helvetica').fontSize(FS).fillColor(COR).text(intro, L + 2, pdf.y, { width: W - 4 }); pdf.moveDown(0.6); }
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
    // Colunas conforme o que a empresa escolheu mostrar; o NOME ocupa o espaço que sobrar
    type Col = { id: string; titulo: string; w: number; alinha: 'left' | 'right'; x: number };
    const defs: Omit<Col, 'x'>[] = ([
      op.itemNumero && { id: 'item', titulo: 'ITEM', w: 30, alinha: 'left' },
      op.codigo && { id: 'codigo', titulo: 'CÓDIGO', w: 80, alinha: 'left' },
      { id: 'nome', titulo: 'NOME', w: 0, alinha: 'left' },
      op.ncm && { id: 'ncm', titulo: 'NCM', w: 58, alinha: 'left' },
      op.unidade && { id: 'un', titulo: 'UN.', w: 32, alinha: 'left' },
      { id: 'qtd', titulo: 'QTD.', w: 52, alinha: 'right' },
      op.valorUnitario && { id: 'unit', titulo: 'VR. UNIT.', w: 62, alinha: 'right' },
      op.subtotal && { id: 'sub', titulo: 'SUBTOTAL', w: 72, alinha: 'right' },
    ] as (Omit<Col, 'x'> | false)[]).filter((c): c is Omit<Col, 'x'> => !!c);
    const sobra = W - defs.reduce((s2, c) => s2 + c.w, 0);
    defs.find((c) => c.id === 'nome')!.w = sobra;
    let xAcc = L;
    const cols: Col[] = defs.map((c) => { const col = { ...c, x: xAcc }; xAcc += c.w; return col; });
    const col = (id: string) => cols.find((c) => c.id === id);
    const tabela = (titulo: string, itens: OrcamentoPdfDados['itens']) => {
      if (!itens.length) return;
      faixa(titulo);
      const cabecalho = () => {
        const y = pdf.y;
        pdf.rect(L, y, W, 17).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.font('Helvetica-Bold').fontSize(8).fillColor(COR);
        for (const c of cols) pdf.text(c.titulo, c.x + 4, y + 5, { width: c.w - 8, align: c.alinha, lineBreak: false });
        pdf.y = y + 17;
      };
      cabecalho();
      let somaQtd = 0, somaTotal = 0;
      const mostraDetalhe = (it: OrcamentoPdfDados['itens'][number]) => (it.categoria === 'peca' ? op.descricaoProduto : op.descricaoServico) && !!it.detalhe?.trim();
      itens.forEach((it, i) => {
        const wNome = col('nome')!.w - 8;
        const detalhe = mostraDetalhe(it) ? it.detalhe!.trim().slice(0, 600) : '';
        const obs = it.observacao?.trim() ? `Obs.: ${it.observacao.trim().slice(0, 500)}` : '';
        const hNome = medir(it.descricao, wNome) + (detalhe ? medir(detalhe, wNome, 'Helvetica', FS - 1) + 2 : 0) + (obs ? medir(obs, wNome, 'Helvetica-Oblique', FS - 1) + 2 : 0);
        const h = Math.max(20, hNome + 10, col('codigo') ? medir(it.codigo ?? '', col('codigo')!.w - 8) + 10 : 0);
        if (garantir(h + 2)) cabecalho();
        const y = pdf.y;
        pdf.rect(L, y, W, h).lineWidth(0.7).strokeColor(BORDA).stroke();
        pdf.font('Helvetica').fontSize(FS).fillColor(COR);
        const cel = (id: string, txt: string, quebra = false) => { const c = col(id); if (c) pdf.text(txt, c.x + 4, y + 6, { width: c.w - 8, align: c.alinha, lineBreak: quebra }); };
        cel('item', String(i + 1)); cel('codigo', it.codigo ?? '', true); cel('ncm', it.ncm ?? ''); cel('un', it.unidade);
        cel('qtd', qtd(it.quantidade)); cel('unit', num2(it.precoUnitario)); cel('sub', num2(linhaTotal(it)));
        const cn = col('nome')!;
        pdf.font('Helvetica').fontSize(FS).fillColor(COR).text(it.descricao, cn.x + 4, y + 6, { width: wNome });
        if (detalhe) pdf.font('Helvetica').fontSize(FS - 1).fillColor(CINZA).text(detalhe, cn.x + 4, pdf.y + 2, { width: wNome });
        if (obs) pdf.font('Helvetica-Oblique').fontSize(FS - 1).fillColor(CINZA).text(obs, cn.x + 4, pdf.y + 2, { width: wNome });
        pdf.y = y + h;
        somaQtd += Number(it.quantidade); somaTotal += linhaTotal(it);
      });
      garantir(22);
      const y = pdf.y;
      pdf.rect(L, y, W, 18).fillAndStroke(FUNDO, BORDA);
      pdf.font('Helvetica-Bold').fontSize(FS).fillColor(COR);
      pdf.text('TOTAL', L + 4, y + 5.5, { width: 60, lineBreak: false });
      const cq = col('qtd')!; pdf.text(qtd(somaQtd), cq.x + 4, y + 5.5, { width: cq.w - 8, align: 'right', lineBreak: false });
      const cs = col('sub'); if (cs) pdf.text(num2(somaTotal), cs.x + 4, y + 5.5, { width: cs.w - 8, align: 'right', lineBreak: false });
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
        ? o.parcelas.map((p) => [p.vencimento ? diaUtc(p.vencimento) : 'A definir', num2(p.valor), o.formaPagamento ?? '', o.parcelas!.length > 1 ? `Parcela ${p.numero}/${o.parcelas!.length}` : ''])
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

    // ── Observações (texto da proposta; o padrão da empresa entra sozinho ao criar) ──
    const obs = o.observacoes?.trim();
    if (obs) {
      garantir(60);
      faixa('OBSERVAÇÕES');
      pdf.y += 4;
      // quebra por linha para permitir quebra de página no meio de textos longos
      for (const linha of obs.split('\n')) {
        const h = medir(linha, W - 8) + 1;
        garantir(h);
        pdf.font('Helvetica').fontSize(FS).fillColor(COR).text(linha || ' ', L + 4, pdf.y, { width: W - 8 });
      }
      pdf.y += 10;
    }

    // ── Anexos: nomes e, se a empresa quiser, as imagens ─────────────────
    if (op.anexos && o.anexos?.length) {
      garantir(60);
      faixa('ANEXOS');
      pdf.y += 4;
      for (const a of o.anexos) {
        garantir(14);
        pdf.font('Helvetica').fontSize(FS).fillColor(COR).text(`• ${a.nome}`, L + 4, pdf.y, { width: W - 8 });
        if (a.imagem) {
          try {
            const img = (pdf as any).openImage(a.imagem) as { width: number; height: number };
            const escala = Math.min(1, W / img.width, 230 / img.height);
            const hImg = img.height * escala;
            garantir(hImg + 8);
            pdf.image(a.imagem, L + 4, pdf.y + 3, { fit: [W - 8, 230] });
            pdf.y += hImg + 8;
          } catch { /* imagem inválida: fica só o nome */ }
        }
      }
      pdf.y += 8;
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
