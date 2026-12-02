// Boleto de cobrança registrada: nosso número, código de barras (44) e linha digitável (47) por banco.
// Regras conferidas nos manuais oficiais: Bradesco (Layout Cobrança), Itaú (Cobrança 400 bytes, jan/2017),
// Santander (Código de Barras v36, abr/2025) e Banco do Brasil (Bloqueto, convênio 7 posições).

export type BancoCobranca = '237' | '341' | '033' | '001';
export const BANCOS_COBRANCA: Record<BancoCobranca, string> = { '237': 'Bradesco', '341': 'Itaú', '033': 'Santander', '001': 'Banco do Brasil' };

/** Dados da conta de cobrança da empresa (já validados pelo cadastro). */
export type ContaBoleto = {
  banco: BancoCobranca;
  agencia: string; // sem DV
  agenciaDv?: string;
  conta: string; // sem DV
  contaDv?: string;
  carteira: string; // Bradesco 2 díg. (ex. 09), Itaú 3 (ex. 109), Santander modalidade 101/104, BB 2 (ex. 17)
  convenio?: string; // Bradesco: código da empresa; Santander: código de transmissão; BB: convênio de 7 dígitos
  codigoBeneficiario?: string; // Santander: código do beneficiário (7 dígitos) usado no código de barras
};

const zeros = (s: string | number, n: number) => String(s).replace(/\D/g, '').padStart(n, '0').slice(-n);

// ---------- dígitos verificadores ----------
/** Módulo 10: pesos 2,1,2,1… da direita para a esquerda; soma os algarismos de cada produto. */
export function mod10(d: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = d.length - 1; i >= 0; i--) {
    const p = Number(d[i]) * peso;
    soma += p > 9 ? Math.floor(p / 10) + (p % 10) : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

/** DAC do código de barras: módulo 11, pesos 2 a 9 da direita para a esquerda; 0, 10 e 11 viram 1. */
export function dacBarras(d43: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = d43.length - 1; i >= 0; i--) {
    soma += Number(d43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = 11 - (soma % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

/** Bradesco: módulo 11 base 7 sobre carteira(2)+nosso número(11); resto 1 => "P", resto 0 => "0". */
export function dvNossoNumeroBradesco(carteira2: string, nosso11: string): string {
  const base = carteira2 + nosso11;
  const pesos = [2, 7, 6, 5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const resto = base.split('').reduce((s, c, i) => s + Number(c) * pesos[i], 0) % 11;
  return resto === 0 ? '0' : resto === 1 ? 'P' : String(11 - resto);
}

/** Itaú: DAC módulo 10. Carteiras 126, 131, 145, 146, 150 e 168 usam só carteira+nosso número; as demais, agência+conta+carteira+nosso número. */
export function dacNossoNumeroItau(agencia4: string, conta5: string, carteira3: string, nosso8: string): number {
  const sem = ['126', '131', '145', '146', '150', '168'].includes(carteira3);
  return mod10(sem ? carteira3 + nosso8 : agencia4 + conta5 + carteira3 + nosso8);
}

// ---------- fator de vencimento ----------
const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
/** Dias desde 07/10/1997 até 21/02/2025 (fator 9999); a partir de 22/02/2025 a contagem recomeça em 1000. */
export function fatorVencimento(vencimentoIso: string): number {
  const d = dia(vencimentoIso);
  const recomeco = dia('2025-02-22');
  if (d >= recomeco) return 1000 + Math.round((d - recomeco) / 86_400_000);
  return Math.round((d - dia('1997-10-07')) / 86_400_000);
}

// ---------- boleto ----------
export type BoletoCalculado = {
  /** Texto exato que o banco devolve no retorno (campo "nosso número"), sem espaços; usado para casar o pagamento. */
  chaveRetorno: string;
  /** Como é impresso no boleto (com carteira e DV quando o banco exige). */
  nossoNumeroImpresso: string;
  codigoBarras: string;
  linhaDigitavel: string;
};

/** Próximo número sequencial -> campos do nosso número específicos de cada banco. */
export function nossoNumero(c: ContaBoleto, seq: number) {
  switch (c.banco) {
    case '237': {
      const n = zeros(seq, 11);
      const cart = zeros(c.carteira, 2);
      const dv = dvNossoNumeroBradesco(cart, n);
      return { campo: n, dv, chaveRetorno: n + dv, impresso: `${cart}/${n}-${dv}` };
    }
    case '341': {
      const n = zeros(seq, 8);
      const dac = dacNossoNumeroItau(zeros(c.agencia, 4), zeros(c.conta, 5), zeros(c.carteira, 3), n);
      return { campo: n, dv: String(dac), chaveRetorno: n, impresso: `${zeros(c.carteira, 3)}/${n}-${dac}` };
    }
    case '033': {
      const n = zeros(seq, 8); // CNAB 400 do Santander usa 8 posições; no código de barras entra com 5 zeros à esquerda
      return { campo: n, dv: '', chaveRetorno: n, impresso: n };
    }
    case '001': {
      const n = zeros(c.convenio ?? '', 7) + zeros(seq, 10); // convênio de 7 posições + sequencial de 10; sem DV
      return { campo: n, dv: '', chaveRetorno: n, impresso: n };
    }
  }
}

/** Recupera o sequencial a partir do nosso número guardado (para reimprimir o mesmo boleto). */
export function seqDeChave(banco: BancoCobranca, chave: string): number {
  if (banco === '237') return Number(chave.slice(0, 11));
  if (banco === '001') return Number(chave.slice(7));
  return Number(chave);
}

function campoLivre(c: ContaBoleto, n: ReturnType<typeof nossoNumero>): string {
  switch (c.banco) {
    case '237': return zeros(c.agencia, 4) + zeros(c.carteira, 2) + n.campo + zeros(c.conta, 7) + '0';
    case '341': {
      const ag = zeros(c.agencia, 4);
      const cc = zeros(c.conta, 5);
      const dacConta = mod10(ag + cc);
      return zeros(c.carteira, 3) + n.campo + n.dv + ag + cc + dacConta + '000';
    }
    case '033': return '9' + zeros(c.codigoBeneficiario ?? '', 7) + '00000' + n.campo + '0' + zeros(c.carteira, 3);
    case '001': return '000000' + n.campo + zeros(c.carteira, 2);
  }
}

const fmt = (campo: string, ponto: number) => `${campo.slice(0, ponto)}.${campo.slice(ponto)}`;
/** Linha digitável a partir do código de barras de 44 posições (padrão FEBRABAN). */
export function linhaDigitavelDe(cb: string): string {
  const c1 = cb.slice(0, 4) + cb.slice(19, 24);
  const c2 = cb.slice(24, 34);
  const c3 = cb.slice(34, 44);
  return `${fmt(c1 + mod10(c1), 5)} ${fmt(c2 + mod10(c2), 5)} ${fmt(c3 + mod10(c3), 5)} ${cb[4]} ${cb.slice(5, 19)}`;
}

export function montarBoleto(c: ContaBoleto, seq: number, valor: number, vencimentoIso: string): BoletoCalculado {
  const n = nossoNumero(c, seq);
  const cent = Math.round(valor * 100);
  if (!(cent > 0) || cent > 9_999_999_999) throw new Error('Valor do boleto fora do limite (R$ 99.999.999,99)');
  const sem = c.banco + '9' + zeros(fatorVencimento(vencimentoIso), 4) + zeros(cent, 10) + campoLivre(c, n);
  const codigoBarras = sem.slice(0, 4) + dacBarras(sem) + sem.slice(4);
  return { chaveRetorno: n.chaveRetorno, nossoNumeroImpresso: n.impresso, codigoBarras, linhaDigitavel: linhaDigitavelDe(codigoBarras) };
}

/** Código de barras ITF-25 (2 de 5 intercalado) em pares de [largura barra, largura espaço] — usado para desenhar no PDF. */
export function itf25(digitos: string): { barras: number[] } {
  const P = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];
  const larg: number[] = [1, 1, 1, 1]; // início: barra, espaço, barra, espaço (estreitos)
  for (let i = 0; i < digitos.length; i += 2) {
    const a = P[Number(digitos[i])];
    const b = P[Number(digitos[i + 1])];
    for (let k = 0; k < 5; k++) larg.push(a[k] === '1' ? 3 : 1, b[k] === '1' ? 3 : 1);
  }
  larg.push(3, 1, 1); // fim: barra larga, espaço, barra estreita
  return { barras: larg };
}
