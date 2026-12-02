// Leitura de extratos OFX (SGML 1.x e XML 2.x). Só o que a conciliação precisa: data, valor, id e descrição.
export type TransacaoOfx = { fitid: string; data: string; valor: number; descricao: string; /** Só retorno de cobrança: valor original do título, usado também para sugerir a conta quando houve juros/multa. */ valorTitulo?: number };

const tag = (bloco: string, nome: string): string | null => {
  const m = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco);
  return m ? m[1].trim() : null;
};

/** Aceita "1234.56", "-1.234,56", "1234,56". */
export function valorOfx(txt: string): number {
  let s = txt.trim().replace(/\s/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

export function lerOfx(conteudo: string): { transacoes: TransacaoOfx[]; banco: string | null } {
  const texto = conteudo.replace(/^﻿/, '');
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const transacoes: TransacaoOfx[] = [];
  for (const b of blocos) {
    const dt = tag(b, 'DTPOSTED');
    const amt = tag(b, 'TRNAMT');
    if (!dt || !amt || !/^\d{8}/.test(dt)) continue;
    const valor = valorOfx(amt);
    if (!Number.isFinite(valor) || valor === 0) continue;
    transacoes.push({
      fitid: tag(b, 'FITID') ?? `${dt.slice(0, 8)}-${amt}`,
      data: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`,
      valor,
      descricao: (tag(b, 'MEMO') ?? tag(b, 'NAME') ?? '').slice(0, 200),
    });
  }
  return { transacoes, banco: tag(texto, 'ORG') };
}
